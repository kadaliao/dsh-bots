import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  CLAIM_TRIES,
  PAIR_TTL_MS,
  createMobileGateway,
  createRegistry,
  hostOf,
  isValidHostname,
  lanAddresses,
  parseEndpointOverride,
  tailscaleAddresses,
} from '../lib/mobile.mjs';
import { ensureTlsCert, fingerprintOfCert, generateSelfSignedCert } from '../lib/mobile-tls.mjs';
import { qrMatrix, qrSvg } from '../lib/qr.mjs';

const R = '/__dsh_bots';

/** One HTTP or HTTPS request: `host` is what the Host header says (the address dialled is `address`). */
function call({ address = '127.0.0.1', port, path, method = 'GET', headers = {}, body, tls = false }) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const requester = tls ? httpsRequest : httpRequest;
    const req = requester(
      {
        host: address,
        port,
        path,
        method,
        ...(tls ? { rejectUnauthorized: false } : {}),
        headers: { ...(data ? { 'content-type': 'application/json' } : {}), ...headers },
      },
      (res) => {
        const peerCert = tls ? res.socket.getPeerCertificate?.(true) : null;
        const peerFingerprint = peerCert?.raw ? fingerprintOfCert(peerCert.raw) : '';
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {}
          resolve({ status: res.statusCode, json, text, headers: res.headers, peerFingerprint });
        });
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function gateway(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bots-mobile-'));
  const logs = [];
  const logger = { info: (t) => logs.push(t), warn: (t) => logs.push(t) };
  const g = createMobileGateway({
    dir,
    version: '9.9.9',
    logger,
    qr: qrSvg,
    defaultPort: 0,
    tailnetAddresses: () => [],
    lanAddresses: () => [],
    allInterfaceAddresses: () => new Set(),
    wait: async () => {},
    ...extra,
  });
  return { g, dir, logs };
}

const discovery = (dir) => JSON.parse(readFileSync(join(dir, 'mobile.json'), 'utf8'));

test('the registry finds an exact path first, then the longest prefix', () => {
  const r = createRegistry();
  const seen = [];
  r.register({ kind: 'prefix', path: `${R}/needs`, handler: () => seen.push('needs*') });
  r.register({ kind: 'exact', path: `${R}/needs/create`, handler: () => seen.push('create') });
  const off = r.register({ kind: 'prefix', path: `${R}/needs/x`, handler: () => seen.push('x*') });
  r.find(`${R}/needs/create`)();
  r.find(`${R}/needs/OPC-1`)();
  r.find(`${R}/needs/x/y`)();
  r.find(`${R}/needs`)();
  assert.equal(r.find(`${R}/needsy`), undefined);
  off();
  r.find(`${R}/needs/x/y`)();
  assert.deepEqual(seen, ['create', 'needs*', 'x*', 'needs*', 'needs*']);
});

test('Tailscale addresses: its ranges on its interface only, never a carrier CGNAT address', () => {
  const ifaces = {
    en0: [{ family: 'IPv4', address: '100.70.1.2', internal: false }],
    utun4: [
      { family: 'IPv4', address: '100.101.102.103', internal: false },
      { family: 'IPv6', address: 'fd7a:115c:a1e0::1234', internal: false },
      { family: 'IPv6', address: 'fe80::1', internal: false },
    ],
    utun5: [{ family: 'IPv4', address: '10.8.0.2', internal: false }],
    tailscale0: [{ family: 4, address: '100.64.0.9', internal: false }],
    'Tailscale': [{ family: 'IPv4', address: '100.127.255.1', internal: false }],
    lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    utun6: [{ family: 'IPv4', address: '100.128.0.1', internal: false }],
  };
  assert.deepEqual(tailscaleAddresses(ifaces), ['100.101.102.103', 'fd7a:115c:a1e0::1234', '100.64.0.9', '100.127.255.1']);
});

test('the Host header is read without its port', () => {
  assert.equal(hostOf('127.0.0.1:7878'), '127.0.0.1');
  assert.equal(hostOf('LocalHost'), 'localhost');
  assert.equal(hostOf('[::1]:9'), '[::1]');
  assert.equal(hostOf('[FD7A:115C:A1E0::1]:7878'), '[fd7a:115c:a1e0::1]');
  assert.equal(hostOf(undefined), '');
});

test('the local port: mobile.json for the SSH side, the token on every request, no browser', async () => {
  const { g, dir } = gateway();
  g.registry.register({ kind: 'exact', path: `${R}/state`, handler: (req, res) => res.end(JSON.stringify({ ok: true, bots: [] })) });
  await g.start();
  try {
    const found = discovery(dir);
    assert.equal(found.v, 1);
    assert.equal(found.apiVersion, 1);
    assert.equal(found.botsVersion, '9.9.9');
    assert.equal(found.pid, process.pid);
    assert.match(found.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(found.port, g.localPort);
    assert.equal(statSync(join(dir, 'mobile.json')).mode & 0o777, 0o600);
    const port = found.port;
    const auth = { authorization: `Bearer ${found.token}` };

    assert.equal((await call({ port, path: `${R}/mobile/hello` })).status, 401);
    assert.equal((await call({ port, path: `${R}/mobile/hello`, headers: { authorization: 'Bearer nope' } })).status, 401);
    const hello = await call({ port, path: `${R}/mobile/hello`, headers: auth });
    assert.equal(hello.status, 200);
    assert.deepEqual({ ...hello.json, host: undefined }, { ok: true, apiVersion: 1, botsVersion: '9.9.9', host: undefined, via: 'local' });
    assert.equal(typeof hello.json.host.name, 'string');
    assert.equal(hello.headers['access-control-allow-origin'], undefined);

    // Any loopback name and port will do (a phone's forward arrives as its own 127.0.0.1:<port>).
    assert.equal((await call({ port, path: `${R}/state`, headers: { ...auth, host: 'localhost:54321' } })).json.ok, true);
    // A browser, or a name that resolves here (DNS rebinding), is refused even with the token.
    assert.equal((await call({ port, path: `${R}/state`, headers: { ...auth, origin: 'http://127.0.0.1:1' } })).status, 403);
    assert.equal((await call({ port, path: `${R}/state`, headers: { ...auth, 'sec-fetch-site': 'same-origin' } })).status, 403);
    assert.equal((await call({ port, path: `${R}/state`, headers: { ...auth, host: 'evil.example:7878' } })).status, 403);
    assert.equal((await call({ port, path: `${R}/nothing`, headers: auth })).status, 404);
    assert.equal((await call({ port, path: '/api/x', headers: auth })).status, 404);
    // Pairing codes are for the Tailscale port only.
    assert.equal((await call({ port, path: `${R}/mobile/claim`, method: 'POST', body: { code: 'x' } })).status, 401);
  } finally {
    await g.stop();
  }
  assert.equal(existsSync(join(dir, 'mobile.json')), false);
});

test('a taken port: a free one meanwhile, and ours back once it is free', async () => {
  const blocker = createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busy = blocker.address().port;
  const { g, dir } = gateway();
  await g.configure({ port: busy });
  await g.start();
  try {
    assert.notEqual(g.localPort, busy);
    assert.equal(discovery(dir).port, g.localPort);
    assert.equal(g.view().local.fallback, 'in use');
    await new Promise((r) => blocker.close(r));
    // What happens once a minute.
    await g.rescan();
    assert.equal(g.localPort, busy);
    assert.equal(discovery(dir).port, busy);
    assert.equal(g.view().local.fallback, undefined);
  } finally {
    await g.stop();
    if (blocker.listening) blocker.close();
  }
});

test('switched off, mobile.json says so (not that Harness is closed); on again, a new token', async () => {
  const { g, dir } = gateway();
  await g.start();
  try {
    const first = discovery(dir).token;
    await g.configure({ local: false });
    assert.deepEqual(discovery(dir), { v: 1, off: true, apiVersion: 1, botsVersion: '9.9.9', pid: process.pid });
    assert.equal(statSync(join(dir, 'mobile.json')).mode & 0o777, 0o600);
    assert.equal(g.view().local.running, false);
    await g.configure({ local: true });
    assert.notEqual(discovery(dir).token, first);
    assert.equal(JSON.parse(readFileSync(join(dir, 'devices.json'), 'utf8')).local, true);
    assert.deepEqual(await g.configure({ port: 80 }), { ok: false, reason: 'the port must be a number from 1024 to 65535' });
  } finally {
    await g.stop();
  }
});

test('mobile.json of another Harness on the same folder is left alone when this one stops', async () => {
  const { g, dir } = gateway();
  await g.start();
  const { writeFileSync } = await import('node:fs');
  writeFileSync(join(dir, 'mobile.json'), JSON.stringify({ v: 1, port: 1, token: 'theirs', pid: process.pid + 1 }));
  await g.stop();
  assert.equal(discovery(dir).token, 'theirs');
});

test('Tailscale: pairing, claiming, revoking', async () => {
  const probe = createServer();
  await new Promise((r) => probe.listen(0, '::1', r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));

  let clock = 1_000_000;
  const { g, dir } = gateway({ tailnetAddresses: () => ['::1'], now: () => clock, hostname: () => 'mini' });
  await g.configure({ local: false, direct: true, port });
  await g.start();
  const at = { address: '::1', port };
  try {
    assert.deepEqual(g.view().direct.tailscale, ['::1']);
    assert.deepEqual(g.view().direct.lan, []);
    assert.equal(g.view().direct.error, undefined);
    assert.equal(g.view().direct.fingerprint, undefined);
    const p = g.pair();
    assert.equal(p.ok, true);
    const link = new URL(p.link);
    assert.equal(link.protocol, 'dshbots:');
    assert.equal(link.searchParams.get('h'), '::1');
    assert.equal(link.searchParams.get('p'), String(port));
    assert.equal(link.searchParams.get('n'), 'mini');
    const code = link.searchParams.get('c');
    assert.match(code, /^[A-Za-z0-9_-]{22}$/);
    assert.match(p.svg, /^<svg /);
    assert.equal(g.view().pairing.expiresAt, clock + PAIR_TTL_MS);

    const claim = (body, headers = {}) => call({ ...at, path: `${R}/mobile/claim`, method: 'POST', body, headers });
    assert.deepEqual((await claim({ code: 'wrong' })).json, { ok: false, reason: 'invalid' });
    // A browser may not claim either.
    assert.equal((await claim({ code }, { origin: 'http://evil.example' })).status, 403);
    const ok = (await claim({ code, name: '  Kada 的 iPhone  ' })).json;
    assert.equal(ok.ok, true);
    assert.match(ok.token, /^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual((await claim({ code })).json, { ok: false, reason: 'invalid' }, 'a code is good once');

    const saved = JSON.parse(readFileSync(join(dir, 'devices.json'), 'utf8'));
    assert.equal(statSync(join(dir, 'devices.json')).mode & 0o777, 0o600);
    assert.equal(saved.devices.length, 1);
    assert.equal(saved.devices[0].name, 'Kada 的 iPhone');
    assert.equal(JSON.stringify(saved).includes(ok.token), false, 'only a hash of the token is kept');
    assert.deepEqual(g.view().devices.map((d) => d.name), ['Kada 的 iPhone']);

    const auth = { authorization: `Bearer ${ok.token}` };
    const hello = await call({ ...at, path: `${R}/mobile/hello`, headers: auth });
    assert.equal(hello.json.via, 'tailscale');
    // Only the address it listens on may be named.
    assert.equal((await call({ ...at, path: `${R}/mobile/hello`, headers: { ...auth, host: 'localhost' } })).status, 403);

    // Codes run out.
    const late = new URL(g.pair().link).searchParams.get('c');
    clock += PAIR_TTL_MS + 1;
    assert.deepEqual((await claim({ code: late })).json, { ok: false, reason: 'expired' });

    await g.revoke({ id: ok.deviceId });
    assert.equal((await call({ ...at, path: `${R}/mobile/hello`, headers: auth })).status, 401);
    assert.deepEqual(g.revoke({ id: ok.deviceId }), { ok: false, reason: 'no such phone' });

    // Guessing is cut off for the rest of the minute.
    clock += 60_000;
    for (let i = 0; i < CLAIM_TRIES; i++) assert.equal((await claim({ code: `guess${i}` })).json.reason, 'invalid');
    const fresh = new URL(g.pair().link).searchParams.get('c');
    assert.equal((await claim({ code: fresh })).json.reason, 'too many tries');
    clock += 60_000;
    assert.equal((await claim({ code: fresh })).json.ok, true);
  } finally {
    await g.stop();
  }
});

test('the pairing QR code is a valid size and has its finder patterns', () => {
  const m = qrMatrix('dshbots://pair?h=100.101.102.103&p=7878&c=abcdefghijklmnopqrstuv&n=mini');
  assert.equal(m.length, 37); // version 5
  const finder = (x0, y0) => [0, 1, 2, 3, 4, 5, 6].map((y) => [0, 1, 2, 3, 4, 5, 6].map((x) => (m[y0 + y][x0 + x] ? 1 : 0)).join('')).join('/');
  const want = '1111111/1000001/1011101/1011101/1011101/1000001/1111111';
  assert.equal(finder(0, 0), want);
  assert.equal(finder(30, 0), want);
  assert.equal(finder(0, 30), want);
  assert.throws(() => qrMatrix('x'.repeat(3000)), /too long/);
});

test('LAN TLS certificate: valid self-signed X.509 v3, persisted at 0600, reused across restarts, renewed when corrupt or expiring', () => {
  const fresh = generateSelfSignedCert();
  const x = new X509Certificate(fresh.certPem);
  assert.equal(x.verify(x.publicKey), true);
  assert.equal(x.checkPrivateKey(createPrivateKey(fresh.keyPem)), true);
  assert.match(fresh.fingerprint, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(fingerprintOfCert(fresh.certPem), fresh.fingerprint);

  const dir = mkdtempSync(join(tmpdir(), 'bots-tls-'));
  let clock = Date.UTC(2026, 11, 23, 0, 0, 0);
  const first = ensureTlsCert(dir, { now: () => clock });
  assert.equal(statSync(join(dir, 'mobile-key.pem')).mode & 0o777, 0o600);
  assert.equal(statSync(join(dir, 'mobile-cert.pem')).mode & 0o777, 0o600);
  // Second call reuses the exact same cert.
  const second = ensureTlsCert(dir, { now: () => clock + 86_400_000 });
  assert.equal(second.fingerprint, first.fingerprint);
  // Near expiry (< 30 days left): regenerates.
  const renewed = ensureTlsCert(dir, { now: () => clock + 3630 * 86_400_000 });
  assert.notEqual(renewed.fingerprint, first.fingerprint);
  // Corrupt cert file: regenerates cleanly.
  writeFileSync(join(dir, 'mobile-cert.pem'), 'not a cert');
  const recovered = ensureTlsCert(dir, { now: () => clock });
  assert.notEqual(recovered.fingerprint, renewed.fingerprint);
});

test('LAN addresses: private RFC 1918 and non-Tailscale ULA only, physical adapters first, never public or virtual bridges', () => {
  const ifaces = {
    lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    bridge100: [
      { family: 'IPv4', address: '192.168.139.3', internal: false },
      { family: 'IPv6', address: 'fd07:b51a:cc66::1', internal: false },
    ],
    docker0: [{ family: 'IPv4', address: '172.17.0.1', internal: false }],
    'br-abc123': [{ family: 'IPv4', address: '172.18.0.1', internal: false }],
    utun7: [
      { family: 'IPv4', address: '100.89.86.18', internal: false },
      { family: 'IPv6', address: 'fd7a:115c:a1e0::1', internal: false },
    ],
    awdl0: [{ family: 'IPv6', address: 'fe80::1', internal: false }],
    'vEthernet (WSL)': [{ family: 'IPv4', address: '172.24.0.1', internal: false }],
    en0: [
      { family: 'IPv4', address: '1.2.3.4', internal: false }, // public: excluded
      { family: 'IPv4', address: '169.254.1.5', internal: false }, // link-local: excluded
      { family: 'IPv4', address: '100.70.1.2', internal: false }, // CGNAT: excluded
      { family: 'IPv4', address: '10.0.0.8', internal: false },
      { family: 'IPv6', address: 'fd12:3456:789a::5', internal: false },
    ],
    en1: [{ family: 'IPv4', address: '192.168.2.205', internal: false }],
    custom0: [{ family: 'IPv4', address: '172.16.0.9', internal: false }],
  };
  assert.deepEqual(lanAddresses(ifaces), ['192.168.2.205', '10.0.0.8', '172.16.0.9', 'fd12:3456:789a::5']);
});

test('endpoint override parsing accepts IPs, hostnames, and ports, and rejects malformed inputs', () => {
  assert.deepEqual(parseEndpointOverride(''), { ok: true, host: '', port: null });
  assert.deepEqual(parseEndpointOverride('192.168.1.10'), { ok: true, host: '192.168.1.10', port: null });
  assert.deepEqual(parseEndpointOverride('192.168.1.10:8443'), { ok: true, host: '192.168.1.10', port: 8443 });
  assert.deepEqual(parseEndpointOverride('Mac.Local'), { ok: true, host: 'mac.local', port: null });
  assert.deepEqual(parseEndpointOverride('bots.example.com:443'), { ok: true, host: 'bots.example.com', port: 443 });
  assert.deepEqual(parseEndpointOverride('fd00::1'), { ok: true, host: 'fd00::1', port: null });
  assert.deepEqual(parseEndpointOverride('[FD00::1]:9443'), { ok: true, host: 'fd00::1', port: 9443 });
  assert.deepEqual(parseEndpointOverride(':8443'), { ok: true, host: '', port: 8443 });
  assert.deepEqual(parseEndpointOverride('bots.home.arpa', 8443), { ok: true, host: 'bots.home.arpa', port: 8443 });

  for (const bad of [
    'https://bots.example.com',
    'http://192.168.1.10:7878',
    '192.168.1.10/path',
    'evil host',
    '300.1.2.3',
    '12345',
    'bots.example.com:0',
    'bots.example.com:70000',
    'bots.example.com:abc',
    '[not-v6]',
  ]) {
    assert.equal(parseEndpointOverride(bad).ok, false, bad);
  }
  assert.equal(isValidHostname('mac.local'), true);
  assert.equal(isValidHostname('300.1.2.3'), false);
});

test('LAN direct (HTTPS + pinned cert): pairs without local Tailscale, supports custom host/domain/port, survives restart, and isolates from Tailscale', async () => {
  const probe = createServer();
  await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));

  let clock = 2_000_000;
  const dir = mkdtempSync(join(tmpdir(), 'bots-mobile-lan-'));
  const make = () =>
    createMobileGateway({
      dir,
      version: '9.9.9',
      qr: qrSvg,
      defaultPort: 0,
      now: () => clock,
      hostname: () => 'studio',
      tailnetAddresses: () => [],
      lanAddresses: () => ['127.0.0.1'],
      allInterfaceAddresses: () => new Set(['127.0.0.1']),
      wait: async () => {},
    });

  const g = make();
  g.registry.register({ kind: 'exact', path: `${R}/state`, handler: (req, res) => res.end(JSON.stringify({ ok: true, bots: [] })) });
  await g.configure({ local: false, direct: true, port });
  await g.start();
  let deviceToken = '';
  let deviceId = '';
  let fingerprint = '';
  try {
    const v = g.view();
    assert.equal(v.direct.on, true);
    assert.deepEqual(v.direct.lan, ['127.0.0.1']);
    assert.deepEqual(v.direct.tailscale, []);
    assert.equal(v.direct.error, undefined);
    assert.match(v.direct.fingerprint, /^[A-Za-z0-9_-]{43}$/);
    fingerprint = v.direct.fingerprint;

    // Without Tailscale installed locally, `pair()` falls back to LAN automatically and embeds the cert fingerprint.
    const autoPair = g.pair();
    assert.equal(autoPair.ok, true);
    assert.equal(autoPair.via, 'lan');
    assert.equal(autoPair.fingerprint, fingerprint);
    const autoUrl = new URL(autoPair.link);
    assert.equal(autoUrl.searchParams.get('h'), '127.0.0.1');
    assert.equal(autoUrl.searchParams.get('p'), String(port));
    assert.equal(autoUrl.searchParams.get('fp'), fingerprint);

    // Custom hostname + external port override (e.g. Tailscale subnet router DNS or port forward) clears stale pairing.
    const configured = await g.configure({ directHost: 'bots.home.arpa:8443' });
    assert.equal(configured.ok, true);
    assert.equal(configured.direct.host, 'bots.home.arpa');
    assert.equal(configured.direct.port, 8443);
    assert.equal(configured.pairing, undefined);

    // Unified `pair()` (without explicit `via`) selects LAN HTTPS for the configured custom host.
    const p = g.pair();
    assert.equal(p.ok, true);
    assert.equal(p.via, 'lan');
    assert.equal(p.address, 'bots.home.arpa');
    assert.equal(p.port, 8443);
    const link = new URL(p.link);
    assert.equal(link.searchParams.get('h'), 'bots.home.arpa');
    assert.equal(link.searchParams.get('p'), '8443');
    assert.equal(link.searchParams.get('fp'), fingerprint);
    const code = link.searchParams.get('c');

    const at = { address: '127.0.0.1', port, tls: true };
    // Unconfigured Host is refused (DNS rebinding guard) and browser headers are refused.
    assert.equal((await call({ ...at, path: `${R}/mobile/claim`, method: 'POST', headers: { host: 'evil.example:8443' }, body: { code } })).status, 403);
    assert.equal((await call({ ...at, path: `${R}/mobile/claim`, method: 'POST', headers: { host: 'bots.home.arpa:8443', origin: 'https://evil.example' }, body: { code } })).status, 403);

    // Claim over HTTPS with the custom Host header; verify the server's real TLS cert matches the QR fingerprint.
    const claimed = await call({ ...at, path: `${R}/mobile/claim`, method: 'POST', headers: { host: 'bots.home.arpa:8443' }, body: { code, name: 'LAN iPhone' } });
    assert.equal(claimed.status, 200);
    assert.equal(claimed.peerFingerprint, fingerprint);
    assert.equal(claimed.json.ok, true);
    deviceToken = claimed.json.token;
    deviceId = claimed.json.deviceId;

    const auth = { authorization: `Bearer ${deviceToken}`, host: 'bots.home.arpa:8443' };
    const hello = await call({ ...at, path: `${R}/mobile/hello`, headers: auth });
    assert.equal(hello.status, 200);
    assert.equal(hello.json.via, 'lan');
    assert.equal((await call({ ...at, path: `${R}/state`, headers: auth })).json.ok, true);

    // Temporary one-off override in pair({ host }) works too and is persisted on the device.
    const tempPair = g.pair({ host: 'mac.local:9443' });
    assert.equal(tempPair.ok, true);
    assert.equal(tempPair.via, 'lan');
    assert.equal(tempPair.address, 'mac.local');
    assert.equal(tempPair.port, 9443);
    const tempCode = new URL(tempPair.link).searchParams.get('c');
    const tempClaim = await call({ ...at, path: `${R}/mobile/claim`, method: 'POST', headers: { host: 'mac.local:9443' }, body: { code: tempCode, name: 'iPad' } });
    assert.equal(tempClaim.json.ok, true);
    const tempDeviceId = tempClaim.json.deviceId;
    const tempAuth = { authorization: `Bearer ${tempClaim.json.token}`, host: 'mac.local:9443' };
    assert.equal((await call({ ...at, path: `${R}/mobile/hello`, headers: tempAuth })).status, 200);
    // Revoking the device stops both its token and its one-off Host allowlist entry.
    await g.revoke({ id: tempDeviceId });
    assert.equal((await call({ ...at, path: `${R}/mobile/hello`, headers: tempAuth })).status, 403);
  } finally {
    await g.stop();
  }

  // Restart on the same folder: TLS certificate fingerprint, custom host, and paired LAN device keep working.
  const g2 = make();
  await g2.start();
  try {
    assert.equal(g2.view().direct.fingerprint, fingerprint);
    assert.equal(g2.view().direct.host, 'bots.home.arpa');
    assert.equal(g2.view().direct.port, 8443);
    const res = await call({ address: '127.0.0.1', port, tls: true, path: `${R}/mobile/hello`, headers: { authorization: `Bearer ${deviceToken}`, host: 'bots.home.arpa:8443' } });
    assert.equal(res.status, 200);
    assert.equal(res.peerFingerprint, fingerprint);
    assert.equal(res.json.via, 'lan');

    // Revoking removes access immediately.
    assert.equal(g2.revoke({ id: deviceId }).ok, true);
    assert.equal((await call({ address: '127.0.0.1', port, tls: true, path: `${R}/mobile/hello`, headers: { authorization: `Bearer ${deviceToken}`, host: 'bots.home.arpa:8443' } })).status, 401);
  } finally {
    await g2.stop();
  }
});

test('unified direct switch serves both Tailscale and LAN, routes pair() by selected address, and isolates tokens', async () => {
  const p = createServer();
  await new Promise((r) => p.listen(0, '127.0.0.1', r));
  const port = p.address().port;
  await new Promise((r) => p.close(r));

  const { g } = gateway({
    tailnetAddresses: () => ['::1'],
    lanAddresses: () => ['127.0.0.1'],
  });
  await g.configure({ local: false, direct: true, port });
  await g.start();
  try {
    const v = g.view();
    assert.equal(v.direct.on, true);
    assert.deepEqual(v.direct.tailscale, ['::1']);
    assert.deepEqual(v.direct.lan, ['127.0.0.1']);
    assert.match(v.direct.fingerprint, /^[A-Za-z0-9_-]{43}$/);

    // With no override, pair() prefers Tailscale when present (backward compatible with automatic Tailscale detection).
    const defaultPair = g.pair();
    assert.equal(defaultPair.ok, true);
    assert.equal(defaultPair.via, 'tailscale');
    assert.equal(defaultPair.address, '::1');
    assert.equal(new URL(defaultPair.link).searchParams.get('fp'), null);

    // Selecting the LAN IP via directHost routes unified pair() to LAN HTTPS with pinned fingerprint.
    await g.configure({ directHost: '127.0.0.1' });
    const lanPair = g.pair();
    assert.equal(lanPair.ok, true);
    assert.equal(lanPair.via, 'lan');
    assert.equal(lanPair.address, '127.0.0.1');
    const lanCode = new URL(lanPair.link).searchParams.get('c');
    assert.equal(new URL(lanPair.link).searchParams.get('fp'), v.direct.fingerprint);

    // A LAN pairing code cannot be claimed on the Tailscale listener.
    const wrongClaim = await call({ address: '::1', port, path: `${R}/mobile/claim`, method: 'POST', body: { code: lanCode, name: 'x' } });
    assert.deepEqual(wrongClaim.json, { ok: false, reason: 'invalid' });

    // Claim on LAN, then verify that token is rejected on Tailscale.
    const okLan = await call({ address: '127.0.0.1', port, tls: true, path: `${R}/mobile/claim`, method: 'POST', body: { code: lanCode, name: 'LAN' } });
    assert.equal(okLan.json.ok, true);
    assert.equal((await call({ address: '::1', port, path: `${R}/mobile/hello`, headers: { authorization: `Bearer ${okLan.json.token}` } })).status, 401);
    assert.equal((await call({ address: '127.0.0.1', port, tls: true, path: `${R}/mobile/hello`, headers: { authorization: `Bearer ${okLan.json.token}` } })).status, 200);

    // Selecting the Tailscale IP explicitly via directHost routes unified pair() back to Tailscale HTTP.
    await g.configure({ directHost: '::1' });
    const tsPair = g.pair();
    assert.equal(tsPair.ok, true);
    assert.equal(tsPair.via, 'tailscale');
    assert.equal(tsPair.address, '::1');
    assert.equal(new URL(tsPair.link).searchParams.get('fp'), null);

    // Turning the single direct switch off closes both listeners at once.
    const off = await g.configure({ direct: false });
    assert.equal(off.direct.on, false);
    assert.deepEqual(off.direct.lan, []);
    assert.deepEqual(off.direct.tailscale, []);
    assert.equal(g.pair().ok, false);
  } finally {
    await g.stop();
  }
});

test('direct mode binds a manually specified local interface IP even when default discovery finds none, and migrates legacy devices.json', async () => {
  const p = createServer();
  await new Promise((r) => p.listen(0, '127.0.0.1', r));
  const port = p.address().port;
  await new Promise((r) => p.close(r));

  // Legacy Bots 0.32.5 devices.json with `tailscale: true` migrates to `direct: true`.
  const dir = mkdtempSync(join(tmpdir(), 'bots-mobile-migrate-'));
  writeFileSync(join(dir, 'devices.json'), JSON.stringify({ version: 1, local: false, tailscale: true, port, devices: [] }));
  const g = createMobileGateway({
    dir,
    version: '9.9.9',
    qr: qrSvg,
    defaultPort: 0,
    tailnetAddresses: () => [],
    lanAddresses: () => [],
    allInterfaceAddresses: () => new Set(['127.0.0.1']),
    wait: async () => {},
  });
  await g.start();
  try {
    assert.equal(g.view().direct.on, true);
    assert.deepEqual(g.view().direct.lan, []);
    assert.deepEqual(g.view().direct.tailscale, []);
    assert.equal(g.view().direct.error, 'no direct address');
    assert.equal(g.pair().ok, false);
    const updated = await g.configure({ directHost: '127.0.0.1' });
    assert.deepEqual(updated.direct.lan, ['127.0.0.1']);
    assert.equal(updated.direct.error, undefined);
    const pair = g.pair();
    assert.equal(pair.ok, true);
    assert.equal(pair.via, 'lan');
    assert.equal(pair.address, '127.0.0.1');
  } finally {
    await g.stop();
  }
});
