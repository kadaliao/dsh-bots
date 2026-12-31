import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createHash, generateKeyPairSync, randomBytes, verify, createPublicKey } from 'node:crypto';
import { createServer } from 'node:http';
import http2 from 'node:http2';
import { mkdtempSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelay, checkVapid, XIAOMI_NOTICE } from '../relay/relay.mjs';
import { createPush, decrypt, encrypt, loadVapid, vapidAuthorization, b64u, topicOf } from '../lib/push.mjs';

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const quiet = { warn() {}, error() {}, info() {} };

/** A phone: its Web Push keys. */
function phone() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { priv: ecdh.getPrivateKey(), keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } };
}

async function world({ withGetui = true, xiaomi } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'relay-'));
  // Apple: a fake APNs over cleartext HTTP/2 that answers as `apnsAnswer` says.
  const apnsKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  writeFileSync(join(tmp, 'AuthKey.p8'), apnsKey.privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const apnsSeen = [];
  const apnsAnswer = { production: [200, ''], sandbox: [200, ''] };
  const fakeApns = (env) => {
    const s = http2.createServer();
    s.on('stream', (stream, headers) => {
      const chunks = [];
      stream.on('data', (c) => chunks.push(c));
      stream.on('end', () => {
        apnsSeen.push({ env, headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        const [status, reason] = apnsAnswer[env];
        stream.respond({ ':status': status });
        stream.end(reason ? JSON.stringify({ reason }) : '');
      });
    });
    return s;
  };
  const prod = fakeApns('production');
  const sand = fakeApns('sandbox');
  const [pp, sp] = [await listen(prod), await listen(sand)];
  // Google: a fake OAuth token endpoint and FCM send endpoint.
  const fcmKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const fcmSeen = [];
  const fcmAnswer = { status: 200, body: { name: 'projects/p/messages/1' } };
  const google = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (req.url === '/token') {
        const assertion = new URLSearchParams(text).get('assertion');
        const [h, c, sig] = assertion.split('.');
        const good = verify('sha256', Buffer.from(`${h}.${c}`), fcmKey.publicKey, Buffer.from(sig, 'base64url'));
        res.writeHead(good ? 200 : 400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(good ? { access_token: 'ya29.test', expires_in: 3599 } : { error: 'invalid_grant' }));
      }
      fcmSeen.push({ auth: req.headers.authorization, body: JSON.parse(text) });
      res.writeHead(fcmAnswer.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(fcmAnswer.body));
    });
  });
  const gp = await listen(google);
  writeFileSync(join(tmp, 'sa.json'), JSON.stringify({ client_email: 'relay@p.iam.gserviceaccount.com', private_key: fcmKey.privateKey.export({ type: 'pkcs8', format: 'pem' }), project_id: 'p', token_uri: `http://127.0.0.1:${gp}/token` }));
  // Getui: a fake of its REST API V2 (`/v2/<appId>/auth` and `/push/single/cid`).
  const getui = { seen: [], logins: 0, answer: null };
  const fakeGetui = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const reply = (status, json) => (res.writeHead(status, { 'content-type': 'application/json' }), res.end(JSON.stringify(json)));
      if (req.url === '/v2/gt-app/auth') {
        const good = body.appkey === 'gt-key' && body.sign === createHash('sha256').update(`gt-key${body.timestamp}gt-master`).digest('hex');
        if (!good) return reply(400, { code: 20001, msg: 'sign is invalid' });
        getui.logins += 1;
        return reply(200, { code: 0, msg: 'success', data: { token: `gt-token-${getui.logins}`, expire_time: String(Date.now() + 86400_000) } });
      }
      getui.seen.push({ url: req.url, token: req.headers.token, body });
      const cid = body.audience.cid[0];
      const [status, json] = getui.answer?.(req, cid) ?? [200, { code: 0, msg: 'success', data: { task1: { [cid]: 'successed_online' } } }];
      reply(status, json);
    });
  });
  const tp = await listen(fakeGetui);
  // The relay.
  let relay;
  const server = createServer((req, res) => relay.handler(req, res));
  const rp = await listen(server);
  const origin = `http://127.0.0.1:${rp}`;
  relay = createRelay({
    origin,
    db: join(tmp, 'data', 'relay.db'),
    apns: { keyFile: join(tmp, 'AuthKey.p8'), keyId: 'KEY1234567', teamId: 'TEAM123456', topic: 'com.kadaliao.dshbots', hosts: { production: `http://127.0.0.1:${pp}`, sandbox: `http://127.0.0.1:${sp}` } },
    fcm: { serviceAccountFile: join(tmp, 'sa.json'), sendUrl: `http://127.0.0.1:${gp}/send` },
    getui: withGetui ? { appId: 'gt-app', appKey: 'gt-key', masterSecret: 'gt-master', xiaomi, baseUrl: `http://127.0.0.1:${tp}/v2` } : {},
    logger: quiet,
  });
  const call = (method, path, body, headers = {}) =>
    fetch(`${origin}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  const close = () => {
    relay.close();
    for (const s of [server, google, fakeGetui, prod, sand]) s.close();
  };
  return { tmp, origin, call, apnsSeen, apnsAnswer, apnsKey, fcmSeen, fcmAnswer, getui, close };
}

test('the relay passes a push from Bots on to APNs, encrypted, and the phone reads it', async () => {
  const w = await world();
  try {
    assert.deepEqual(await (await w.call('GET', '/healthz')).json(), { ok: true, apns: true, fcm: true, getui: true });
    const privacy = await w.call('GET', '/privacy');
    assert.match(privacy.headers.get('content-type'), /^text\/html/);
    const privacyHtml = await privacy.text();
    assert.match(privacyHtml, /隐私政策[\s\S]*Privacy Policy/);
    assert.match(privacyHtml, /个推（仅 Android，由你选择）[\s\S]*docs\.getui\.com\/privacy[\s\S]*Getui \(Android only, if you choose it\)/);
    assert.match(privacyHtml, /小米推送（仅小米手机，由你选择）[\s\S]*Xiaomi push \(Xiaomi phones only, if you choose it\)/);
    assert.match(privacyHtml, /检查更新（仅 Android）[\s\S]*api\.github\.com[\s\S]*Update checks \(Android only\)/);
    // The computer: its key; the phone registers with the relay for it.
    const push = createPush({ dir: join(w.tmp, 'bots'), allowHttp: true, logger: quiet });
    const { vapid } = push.info();
    const reg = await w.call('POST', '/v1/endpoints', { platform: 'ios', token: 'ab'.repeat(32), env: 'sandbox', vapid });
    assert.equal(reg.status, 201);
    const { id, secret, endpoint } = await reg.json();
    assert.equal(endpoint, `${w.origin}/w/${id}`);
    assert.ok(secret.length >= 40);
    const p = phone();
    assert.equal(push.subscribe({ endpoint, keys: p.keys, name: 'iPhone', lang: 'zh' }).ok, true);
    const n = await push.send({ kind: 'asks', tag: 'ask-1', urgency: 'high', payload: (lang) => ({ title: lang === 'zh' ? 'Atlas 在问你' : 'Atlas asks', body: '部署到哪台机器？', kind: 'ask', ask: 'ask-1' }) });
    assert.equal(n, 1);
    const seen = w.apnsSeen.at(-1);
    assert.equal(seen.env, 'sandbox');
    assert.equal(seen.headers[':path'], `/3/device/${'ab'.repeat(32)}`);
    assert.equal(seen.headers['apns-topic'], 'com.kadaliao.dshbots');
    assert.equal(seen.headers['apns-push-type'], 'alert');
    assert.equal(seen.headers['apns-priority'], '10');
    assert.equal(seen.headers['apns-collapse-id'], topicOf('ask-1'));
    // The provider token is signed with the team's key.
    const [h, c, sig] = seen.headers.authorization.replace(/^bearer /, '').split('.');
    assert.ok(verify('sha256', Buffer.from(`${h}.${c}`), { key: w.apnsKey.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
    assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'ES256', kid: 'KEY1234567' });
    assert.equal(JSON.parse(Buffer.from(c, 'base64url')).iss, 'TEAM123456');
    // Apple sees only ciphertext; the phone's key opens it.
    assert.equal(seen.body.aps['mutable-content'], 1);
    assert.equal(seen.body.s, id);
    assert.doesNotMatch(JSON.stringify(seen.body), /Atlas|部署/);
    const plain = JSON.parse(decrypt(Buffer.from(seen.body.e, 'base64'), p.priv, p.keys.auth).toString('utf8'));
    assert.deepEqual(plain, { title: 'Atlas 在问你', body: '部署到哪台机器？', kind: 'ask', ask: 'ask-1' });

    // A development build's token sent to production first: the relay tries the other one and remembers it.
    const reg2 = await (await w.call('POST', '/v1/endpoints', { token: 'cd'.repeat(32), env: 'production', vapid })).json();
    w.apnsAnswer.production = [400, 'BadDeviceToken'];
    const p2 = phone();
    push.subscribe({ endpoint: reg2.endpoint, keys: p2.keys, name: 'iPad', kinds: ['tasks'] });
    push.subscribe({ endpoint, keys: p.keys, kinds: ['asks'] });
    assert.equal(await push.send({ kind: 'tasks', payload: () => ({ title: 't', body: 'b' }) }), 1, 'only the iPad hears about tasks');
    assert.deepEqual(w.apnsSeen.slice(-2).map((s) => s.env), ['production', 'sandbox']);
    w.apnsAnswer.production = [200, ''];

    // Apple says the device is gone: the relay forgets it, and so does the computer.
    w.apnsAnswer.sandbox = [410, 'Unregistered'];
    assert.equal(push.count, 2);
    await push.send({ kind: 'asks', payload: () => ({ title: 't', body: 'b' }) });
    assert.equal(push.count, 1, 'the iPhone is gone; the iPad stays');
    assert.equal((await w.call('POST', `/w/${id}`, encrypt(Buffer.from('x'), p.keys.p256dh, p.keys.auth), { authorization: vapidAuthorization(endpoint, loadVapid(join(w.tmp, 'bots', 'push-key.pem'))), 'content-encoding': 'aes128gcm', ttl: '60' })).status, 404);
    // Kept for the account only.
    assert.equal(statSync(join(w.tmp, 'bots', 'push.json')).mode & 0o777, 0o600);
    assert.equal(statSync(join(w.tmp, 'bots', 'push-key.pem')).mode & 0o777, 0o600);
  } finally {
    w.close();
  }
});

test('the relay passes a push on to FCM for an Android phone', async () => {
  const w = await world();
  try {
    const push = createPush({ dir: join(w.tmp, 'bots'), allowHttp: true, logger: quiet });
    const token = 'fcm-token_123:APA91bH' + 'x'.repeat(100);
    const r = await (await w.call('POST', '/v1/endpoints', { platform: 'android', token, vapid: push.info().vapid })).json();
    const p = phone();
    push.subscribe({ endpoint: r.endpoint, keys: p.keys, lang: 'en' });
    assert.equal(await push.send({ kind: 'messages', tag: 'chat-atlas', payload: () => ({ title: 'Atlas', body: 'Done: the build is green.' }) }), 1);
    const seen = w.fcmSeen.at(-1);
    assert.equal(seen.auth, 'Bearer ya29.test');
    assert.equal(seen.body.message.token, token);
    assert.equal(seen.body.message.android.priority, 'HIGH');
    assert.equal(seen.body.message.android.collapse_key, topicOf('chat-atlas'));
    assert.equal(seen.body.message.data.s, r.id);
    assert.deepEqual(JSON.parse(decrypt(Buffer.from(seen.body.message.data.e, 'base64'), p.priv, p.keys.auth)), { title: 'Atlas', body: 'Done: the build is green.' });
    // Google says the token is gone.
    w.fcmAnswer.status = 404;
    w.fcmAnswer.body = { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } };
    await push.send({ kind: 'messages', payload: () => ({ title: 't', body: 'b' }) });
    assert.equal(push.count, 0);
  } finally {
    w.close();
  }
});

test('the relay passes a push on to Getui for an Android phone that chose it', async () => {
  const w = await world();
  try {
    const push = createPush({ dir: join(w.tmp, 'bots'), allowHttp: true, logger: quiet });
    const vapid = push.info().vapid;
    const cid = 'e3f004e873f9a5d9e2e006c4a9ca2f5f';
    const r = await (await w.call('POST', '/v1/endpoints', { platform: 'getui', token: cid, vapid })).json();
    const p = phone();
    push.subscribe({ endpoint: r.endpoint, keys: p.keys, lang: 'zh' });
    const note = { title: 'Atlas 在问你', body: '部署到哪台机器？', kind: 'ask' };
    assert.equal(await push.send({ kind: 'asks', ttl: 7 * 86400, payload: () => note }), 1);
    const seen = w.getui.seen.at(-1);
    assert.equal(seen.url, '/v2/gt-app/push/single/cid');
    assert.equal(seen.token, 'gt-token-1');
    assert.deepEqual(seen.body.audience, { cid: [cid] });
    assert.match(seen.body.request_id, /^[0-9a-f]{32}$/);
    assert.equal(seen.body.settings.ttl, 3 * 86400_000, 'in milliseconds, at most the three days Getui keeps one');
    // Only a pass-through message (Getui shows nothing itself), and only ciphertext in it.
    assert.deepEqual(Object.keys(seen.body.push_message), ['transmission']);
    assert.equal('push_channel' in seen.body, false, 'no phone maker’s channel unless the relay has one');
    assert.doesNotMatch(JSON.stringify(seen.body), /Atlas|部署/);
    const { e, s } = JSON.parse(seen.body.push_message.transmission);
    assert.equal(s, r.id);
    assert.deepEqual(JSON.parse(decrypt(Buffer.from(e, 'base64'), p.priv, p.keys.auth)), note);

    // One login serves many pushes; a token Getui no longer takes is replaced once, also when pushes come together.
    await push.send({ kind: 'asks', payload: () => note });
    assert.equal(w.getui.logins, 1);
    w.getui.answer = (req) => (req.headers.token === 'gt-token-1' ? [401, { code: 10001, msg: 'token is invalid' }] : null);
    assert.deepEqual(await Promise.all([1, 2, 3].map(() => push.send({ kind: 'asks', payload: () => note }))), [1, 1, 1]);
    assert.equal(w.getui.logins, 2);

    // The longest notification Bots makes fits; one over Getui's limit is refused here, not by Getui.
    w.getui.answer = null;
    const long = { title: '标'.repeat(120), body: '内'.repeat(200), kind: 'message', bot: 'b'.repeat(80), msg: 'm'.repeat(80), topic: 't'.repeat(80), badge: 99 };
    assert.equal(await push.send({ kind: 'messages', payload: () => long }), 1);
    const before = w.getui.seen.length;
    const headers = { authorization: vapidAuthorization(r.endpoint, loadVapid(join(w.tmp, 'bots', 'push-key.pem'))), 'content-encoding': 'aes128gcm', ttl: '60' };
    assert.equal((await w.call('POST', `/w/${r.id}`, encrypt(Buffer.alloc(2400), p.keys.p256dh, p.keys.auth), headers)).status, 413);
    assert.equal(w.getui.seen.length, before);
    // No waiting for a phone that is offline.
    await w.call('POST', `/w/${r.id}`, encrypt(Buffer.from('{}'), p.keys.p256dh, p.keys.auth), { ...headers, ttl: '0' });
    assert.equal(w.getui.seen.at(-1).body.settings.ttl, -1);

    // Away for 90 days, a bad parameter, out of quota: failures, and the phone stays registered.
    for (const [answer, status] of [
      [() => [200, { code: 0, data: { t: { [cid]: 'successed_ignore' } } }], 502],
      [() => [400, { code: 20001, msg: 'transmission is invalid' }], 502],
      [() => [403, { code: 30009, msg: 'over the daily limit' }], 429],
    ]) {
      w.getui.answer = answer;
      assert.equal((await w.call('POST', `/w/${r.id}`, encrypt(Buffer.from('{}'), p.keys.p256dh, p.keys.auth), headers)).status, status);
    }
    // Getui no longer knows the id: the relay forgets the phone, and so does the computer.
    w.getui.answer = () => [400, { code: 20001, msg: 'target user is invalid' }];
    await push.send({ kind: 'asks', payload: () => note });
    assert.equal(push.count, 0);
  } finally {
    w.close();
  }
});

test('with a Xiaomi channel, a phone Getui cannot reach is reminded in fixed words, and nothing is lost when it is refused', async () => {
  const w = await world({ xiaomi: { channelId: '130', templateId: '1002' } });
  try {
    const push = createPush({ dir: join(w.tmp, 'bots'), allowHttp: true, logger: quiet });
    const vapid = push.info().vapid;
    const cid = 'e3f004e873f9a5d9e2e006c4a9ca2f5f';
    const add = async () => {
      const r = await (await w.call('POST', '/v1/endpoints', { platform: 'getui', token: cid, vapid })).json();
      const p = phone();
      push.subscribe({ endpoint: r.endpoint, keys: p.keys, lang: 'zh' });
      return { ...r, ...p };
    };
    const a = await add();
    const note = { title: 'Atlas 在问你', body: '部署到哪台机器？', kind: 'ask', bot: 'atlas' };
    assert.equal(await push.send({ kind: 'asks', ttl: 7 * 86400, payload: () => note }), 1);
    const { body } = w.getui.seen.at(-1);
    // The app, when Getui reaches it, still gets the notification itself.
    assert.deepEqual(JSON.parse(decrypt(Buffer.from(JSON.parse(body.push_message.transmission).e, 'base64'), a.priv, a.keys.auth)), note);
    assert.equal('strategy' in body.settings, false, 'Getui first, Xiaomi only for a phone that is offline: its default');
    // Xiaomi gets the same words every time and which registration it is; neither what it says nor its ciphertext.
    const { notification, options } = body.push_channel.android.ups;
    const { notify_id: notifyId, ...shown } = notification;
    assert.deepEqual(shown, {
      ...XIAOMI_NOTICE,
      click_type: 'intent',
      intent: `intent://push/notice?#Intent;scheme=dshbots-push;launchFlags=0x4000000;package=com.kadaliao.dshbots;component=com.kadaliao.dshbots/com.kadaliao.dshbots.PushNoticeActivity;S.s=${a.id};end`,
    });
    assert.deepEqual(options, { XM: { '/extra.channel_id': '130', '/extra.template_id': '1002', '/extra.template_param': '{}', '/time_to_live': 3 * 86400_000 } });
    // A newer one replaces the last from the same computer, not another computer's.
    assert.ok(Number.isInteger(notifyId) && notifyId >= 0 && notifyId <= 2147483647);
    await push.send({ kind: 'asks', payload: () => note });
    assert.equal(w.getui.seen.at(-1).body.push_channel.android.ups.notification.notify_id, notifyId);
    const b = await add();
    await push.send({ kind: 'asks', payload: () => note });
    const ids = w.getui.seen.slice(-2).map((x) => x.body.push_channel.android.ups.notification.notify_id);
    assert.equal(new Set(ids).size, 2);
    assert.ok(ids.includes(notifyId));

    // One that must not wait gets no notice either.
    const headers = { authorization: vapidAuthorization(b.endpoint, loadVapid(join(w.tmp, 'bots', 'push-key.pem'))), 'content-encoding': 'aes128gcm' };
    const post = (ttl) => w.call('POST', `/w/${b.id}`, encrypt(Buffer.from('{}'), b.keys.p256dh, b.keys.auth), { ...headers, ttl });
    await post('0');
    assert.equal('push_channel' in w.getui.seen.at(-1).body, false);

    // Refused for the notice (no permission, a wrong template), and with a token that ran out: sent again without it.
    const before = w.getui.seen.length;
    const old = w.getui.seen.at(-1).token;
    w.getui.answer = (req) =>
      req.headers.token === old ? [401, { code: 10001, msg: 'token is invalid' }] : w.getui.seen.at(-1).body.push_channel ? [400, { code: 20001, msg: 'no permission to push with third classification' }] : null;
    assert.equal((await post('60')).status, 201);
    const tried = w.getui.seen.slice(before).map((x) => x.body);
    assert.deepEqual(tried.map((x) => 'push_channel' in x), [true, true, false]);
    assert.notEqual(tried[2].request_id, tried[1].request_id);
    assert.equal(tried[2].push_message.transmission, tried[1].push_message.transmission);
    // Out of quota: a failure, and the phone stays registered. An id Getui does not know: gone, as without a notice.
    w.getui.answer = () => [403, { code: 30009, msg: 'over the daily limit' }];
    assert.equal((await post('60')).status, 429);
    w.getui.answer = null;
    assert.equal((await post('60')).status, 201);
    w.getui.answer = () => [400, { code: 20001, msg: 'target user is invalid' }];
    assert.equal((await post('60')).status, 410);
  } finally {
    w.close();
  }
});

test('a relay without Getui says so when a phone asks for it, and serves the others', async () => {
  const w = await world({ withGetui: false });
  try {
    const { vapid } = createPush({ dir: join(w.tmp, 'bots'), allowHttp: true, logger: quiet }).info();
    assert.equal((await (await w.call('GET', '/healthz')).json()).getui, false);
    const r = await w.call('POST', '/v1/endpoints', { platform: 'getui', token: 'e3f004e873f9a5d9e2e006c4a9ca2f5f', vapid });
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { detail: 'this relay has no getui' });
    assert.equal((await w.call('POST', '/v1/endpoints', { platform: 'ios', token: 'ab'.repeat(32), env: 'sandbox', vapid })).status, 201);
  } finally {
    w.close();
  }
});

test('the relay checks who posts, what, and how much', async () => {
  const w = await world();
  try {
    const vapid = loadVapid(join(w.tmp, 'k1.pem'));
    const other = loadVapid(join(w.tmp, 'k2.pem'));
    for (const bad of [
      { token: 'zz', env: 'sandbox', vapid: vapid.publicKey },
      { token: 'ab'.repeat(32), env: 'staging', vapid: vapid.publicKey },
      { token: 'ab'.repeat(32), env: 'sandbox', vapid: 'nope' },
      { platform: 'windows', token: 'ab'.repeat(32), vapid: vapid.publicKey },
      { platform: 'android', token: 'has spaces in it and is long enough', vapid: vapid.publicKey },
      { platform: 'getui', token: 'not:a-client-id-of-getui', vapid: vapid.publicKey },
    ]) {
      assert.equal((await w.call('POST', '/v1/endpoints', bad)).status, 400, JSON.stringify(bad));
    }
    const { id, secret, endpoint } = await (await w.call('POST', '/v1/endpoints', { token: 'ef'.repeat(32), env: 'sandbox', vapid: vapid.publicKey })).json();
    const p = phone();
    const body = encrypt(Buffer.from('{}'), p.keys.p256dh, p.keys.auth);
    const post = (headers, b = body) => w.call('POST', `/w/${id}`, b, { 'content-encoding': 'aes128gcm', ttl: '60', ...headers });
    assert.equal((await post({})).status, 401, 'no VAPID');
    assert.equal((await post({ authorization: vapidAuthorization(endpoint, other) })).status, 403, 'another computer’s key');
    assert.equal((await post({ authorization: vapidAuthorization('https://elsewhere.example/w/x', vapid) })).status, 401, 'another audience');
    assert.equal((await post({ authorization: vapidAuthorization(endpoint, vapid, { now: Date.now() - 13 * 3600_000 }) })).status, 401, 'expired');
    const auth = vapidAuthorization(endpoint, vapid);
    assert.equal((await post({ authorization: auth, 'content-encoding': 'gzip' })).status, 400);
    assert.equal((await post({ authorization: auth, ttl: '' })).status, 400);
    assert.equal((await post({ authorization: auth }, Buffer.alloc(3000))).status, 413);
    assert.equal((await post({ authorization: auth }, Buffer.alloc(200))).status, 400, 'not aes128gcm');
    assert.equal((await post({ authorization: auth })).status, 201);
    assert.equal(checkVapid(auth, vapid.publicKey, { origin: w.origin }), null);
    // Changing or removing an endpoint takes its secret.
    assert.equal((await w.call('PUT', `/v1/endpoints/${id}`, { token: '12'.repeat(32) }, { authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await w.call('PUT', `/v1/endpoints/${id}`, { token: '12'.repeat(32) }, { authorization: `Bearer ${secret}` })).status, 200);
    await post({ authorization: auth });
    assert.equal(w.apnsSeen.at(-1).headers[':path'], `/3/device/${'12'.repeat(32)}`);
    assert.equal((await w.call('DELETE', `/v1/endpoints/${id}`, undefined, { authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await w.call('DELETE', `/v1/endpoints/${id}`, undefined, { authorization: `Bearer ${secret}` })).status, 204);
    assert.equal((await post({ authorization: auth })).status, 404);
    // Ten registrations a minute from one address.
    let last = 0;
    for (let i = 0; i < 12; i += 1) last = (await w.call('POST', '/v1/endpoints', { token: `${i}`.padStart(2, '0').repeat(32), env: 'sandbox', vapid: vapid.publicKey }, { 'x-forwarded-for': '203.0.113.9' })).status;
    assert.equal(last, 429);
  } finally {
    w.close();
  }
});

test('the computer’s side: phones subscribe, choose what they hear, and a bad subscription is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'push-'));
  const push = createPush({ dir, logger: quiet });
  const p = phone();
  assert.equal(push.subscribe({ endpoint: 'http://relay.example/w/1', keys: p.keys }).ok, false, 'https only');
  assert.equal(push.subscribe({ endpoint: 'https://relay.example/w/1', keys: { ...p.keys, p256dh: b64u(Buffer.alloc(65, 4)) } }).ok, false, 'not on the curve');
  assert.equal(push.subscribe({ endpoint: 'https://relay.example/w/1', keys: { ...p.keys, auth: 'abc' } }).ok, false);
  const a = push.subscribe({ endpoint: 'https://relay.example/w/1', keys: p.keys, name: 'iPhone', lang: 'zh', kinds: ['asks', 'bogus'] });
  assert.deepEqual(a.phone.kinds, ['asks']);
  const again = push.subscribe({ endpoint: 'https://relay.example/w/1', keys: p.keys });
  assert.equal(again.phone.id, a.phone.id, 'the same endpoint is the same phone');
  assert.equal(again.phone.lang, 'zh');
  assert.equal(push.info().phones.length, 1);
  assert.equal(JSON.stringify(push.info()).includes(p.keys.auth), false, 'the view leaves the keys out');
  // Read back by the next process.
  const next = createPush({ dir, logger: quiet });
  assert.equal(next.info().vapid, push.info().vapid);
  assert.equal(next.unsubscribe({ id: a.phone.id }).removed, 1);
  assert.equal(JSON.parse(readFileSync(join(dir, 'push.json'), 'utf8')).phones.length, 0);
  assert.equal(createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(Buffer.from(push.info().vapid, 'base64url').subarray(1, 33)), y: b64u(Buffer.from(push.info().vapid, 'base64url').subarray(33)) }, format: 'jwk' }).asymmetricKeyType, 'ec');
});

test('encryption matches RFC 8291’s example', () => {
  const B = (s) => Buffer.from(s, 'base64url');
  const body = encrypt(Buffer.from('When I grow up, I want to be a watermelon'), 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', {
    salt: B('DGv6ra1nlYgDCS1FRnbzlw'),
    senderPrivate: B('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
  });
  assert.equal(body.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  assert.equal(decrypt(body, B('q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94'), 'BTBZMqHH6r4Tts7J_aSIgg').toString(), 'When I grow up, I want to be a watermelon');
});

test('what a notification says, in the phone’s language', async () => {
  const { askNote, taskNote, messageNote, notifiesOf } = await import('../lib/push.mjs');
  assert.deepEqual(askNote({ questions: [{ question: 'Which **database**?' }, { question: 'Region?' }] }, 'Atlas', 'zh'), { title: 'Atlas 在问你', body: 'Which database?（还有 1 个问题）' });
  assert.deepEqual(askNote({ questions: [{ question: 'Which database?' }] }, 'Atlas', 'en'), { title: 'Atlas has a question', body: 'Which database?' });
  assert.deepEqual(askNote({ approval: { tool: 'bash', display: { en: 'Run `rm -rf build`' } }, questions: [] }, 'Nova', 'zh'), { title: 'Nova 需要你批准', body: 'Run rm -rf build' });
  const t = { title: 'Ship the release', reports: [{ status: 'blocked', text: 'The signing key is missing.' }] };
  assert.deepEqual(taskNote(t, 'failed', 'Atlas', 'zh'), { title: '任务失败：Ship the release', body: 'Atlas：The signing key is missing.' });
  assert.deepEqual(taskNote({ title: 'Ship', reports: [] }, 'stalled', 'Atlas', 'en'), { title: 'Task stalled: Ship', body: 'Atlas' });
  assert.deepEqual(messageNote({ text: '', delivered: [{}, {}] }, 'Atlas', 'en'), { title: 'Atlas', body: 'sent 2 files' });
  assert.equal(messageNote({ text: 'x'.repeat(400) }, 'Atlas', 'en').body.length, 200);
  assert.equal(notifiesOf({ kind: 'reply', to: 'user', text: 'hi' }), true);
  for (const m of [{ kind: 'reply', to: 'user', via: 'slack' }, { kind: 'reply', to: 'user', notSent: true }, { kind: 'dm', to: 'user' }, { kind: 'reply', to: 'nova' }, { kind: 'reply', to: 'user', hidden: true }]) assert.equal(notifiesOf(m), false, JSON.stringify(m));
});
