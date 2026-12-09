import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { unfurl, youtubeOf, xOf, isPrivateAddress, isFakeIp, parseMeta, createUnfurler, checkedLookup, createPageFetch } from '../lib/unfurl.mjs';

const json = (body, status = 200) => ({ ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body });
const html = (body, headers = {}) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html; charset=utf-8', ...headers }), arrayBuffer: async () => new TextEncoder().encode(body).buffer });
const publicDns = async () => [{ address: '93.184.216.34' }];

test('YouTube and X URLs are recognised', () => {
  assert.deepEqual(youtubeOf(new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s')), { id: 'dQw4w9WgXcQ', start: 65, short: false });
  assert.equal(youtubeOf(new URL('https://youtu.be/dQw4w9WgXcQ')).id, 'dQw4w9WgXcQ');
  assert.equal(youtubeOf(new URL('https://youtube.com/shorts/aqz-KE-bpKQ')).short, true);
  assert.equal(youtubeOf(new URL('https://www.youtube.com/@channel')), null);
  assert.deepEqual(xOf(new URL('https://x.com/jack/status/20?s=20')), { user: 'jack', id: '20' });
  assert.deepEqual(xOf(new URL('https://twitter.com/jack')), { user: 'jack' });
  assert.equal(xOf(new URL('https://x.com/home')), null);
  assert.equal(xOf(new URL('https://example.com/jack/status/20')), null);
});

test('private addresses are refused; fake-IP proxy space is not', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0']) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['93.184.216.34', '198.18.0.4', '2606:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
});

test('an address hidden in another IPv6 spelling is refused too; only global unicast IPv6 is public', () => {
  const blocked = [
    // IPv4-mapped, in the hex form URL parsing gives every IPv6 literal (`[::ffff:127.0.0.1]` → `[::ffff:7f00:1]`)
    '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::ffff:6464:64c8', '::ffff:0a00:0001', '0:0:0:0:0:ffff:c0a8:101', '::FFFF:7F00:1',
    // NAT64 and local-use NAT64, IPv4-compatible, IPv4-translated
    '64:ff9b::a9fe:a9fe', '64:ff9b::7f00:1', '64:ff9b::127.0.0.1', '64:ff9b:1::a9fe:a9fe', '::7f00:1', '::127.0.0.1', '::ffff:0:7f00:1',
    // outside 2000::/3, and the non-public blocks inside it
    '::', '0::0', '100::1', 'fe80::1', 'fe80::1%en0', 'fec0::1', 'ff02::1', 'fc00::1', '2001:db8::1', '3fff::1', '2001:20::1', '2001::1', '2001:2::1', '2002:7f00:1::1', '2002:c0a8:101::1',
    // IPv4 metadata services and reserved blocks
    '192.0.0.192', '100.100.100.200', '192.0.2.1', '198.51.100.7', '203.0.113.9', '192.88.99.1', '240.0.0.1', '255.255.255.255',
    // not an address
    'example.com', '',
  ];
  for (const ip of blocked) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['::ffff:5db8:d822', '::ffff:93.184.216.34', '64:ff9b::5db8:d822', '2001:4860:4860::8888', '2a00:1450:4001::200e', '2400:cb00::1', '3fff:1000::1', '192.0.1.1', '100.128.0.1']) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test('a page whose link spells a private address another way is never fetched', async () => {
  let calls = 0;
  const fetchPage = async () => (calls++, html('<title>x</title>'));
  const lookup = async () => {
    throw new Error('IP literals are not looked up');
  };
  for (const raw of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/', 'http://[::ffff:a9fe:a9fe]/latest/meta-data/', 'http://[64:ff9b::169.254.169.254]/', 'http://[::127.0.0.1]/', 'http://[2001:db8::1]/', 'http://0x7f.1/', 'http://2130706433/', 'http://192.0.0.192/']) {
    const r = await unfurl(raw, { fetchPage, lookup });
    assert.equal(r.ok, false, raw);
    assert.match(r.reason, /public/, raw);
  }
  assert.equal(calls, 0);
});

/** A server on 127.0.0.1 that counts the requests it gets. */
async function localServer(handler) {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    handler(req, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { hits, port: server.address().port, close: () => new Promise((r) => (server.closeAllConnections(), server.close(r))) };
}

test('the connection checks the address it is given, not only the first lookup', async () => {
  const ask = (lookup, options) => new Promise((resolve) => checkedLookup(lookup)('a.example', options, (error, ...rest) => resolve({ error, rest })));
  assert.deepEqual((await ask(publicDns, {})).rest, ['93.184.216.34', 4]);
  assert.deepEqual((await ask(async () => [{ address: '2606:4700::1111', family: 6 }, { address: '93.184.216.34', family: 4 }], { all: true })).rest, [[{ address: '2606:4700::1111', family: 6 }, { address: '93.184.216.34', family: 4 }]]);
  for (const answer of [[{ address: '127.0.0.1' }], [{ address: '93.184.216.34' }, { address: '::ffff:7f00:1' }], []]) {
    const { error } = await ask(async () => answer, { all: true });
    assert.ok(error, JSON.stringify(answer));
  }
});

test('a name that answers public to the check and private to the connection is never fetched (DNS rebinding)', async () => {
  const server = await localServer((req, res) => res.end('<title>secret</title>'));
  try {
    // Straight to the page fetcher, on the server's port: the connection itself refuses 127.0.0.1.
    const fetchPage = createPageFetch({ lookup: async () => [{ address: '127.0.0.1', family: 4 }] });
    await assert.rejects(fetchPage(`http://rebind.example:${server.port}/`), /not a public address/);
    await assert.rejects(fetchPage(`http://127.0.0.1:${server.port}/`), /not a public address/);
    // Through unfurl: the first answer passes the check, the second is the one the socket would use.
    let n = 0;
    const lookup = async () => [{ address: n++ === 0 ? '93.184.216.34' : '127.0.0.1', family: 4 }];
    const r = await unfurl('http://rebind.example/', { lookup });
    assert.equal(r.ok, false);
    assert.match(r.reason, /not a public address/);
    assert.ok(n >= 2, 'the connection looked the name up again');
    assert.deepEqual(server.hits, []);
  } finally {
    await server.close();
  }
});

test('the page fetcher decodes compressed pages and leaves redirects to the caller', async () => {
  const server = await localServer((req, res) => {
    if (req.url === '/go') {
      res.writeHead(302, { location: '/there' });
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' });
    res.end(gzipSync('<title>压缩的页面</title>'));
  });
  try {
    const fetchPage = createPageFetch({ lookup: async () => [{ address: '127.0.0.1', family: 4 }], allow: () => true });
    const moved = await fetchPage(`http://local.example:${server.port}/go`);
    assert.equal(moved.status, 302);
    assert.equal(moved.headers.get('location'), '/there');
    await moved.body?.cancel();
    const page = await fetchPage(`http://local.example:${server.port}/page`, { signal: AbortSignal.timeout(5000), headers: { 'user-agent': 'test' } });
    assert.equal(page.ok, true);
    assert.equal(page.headers.get('content-encoding'), null);
    assert.equal(await page.text(), '<title>压缩的页面</title>');
    assert.deepEqual(server.hits, ['/go', '/page']);
  } finally {
    await server.close();
  }
});

test('a page body cancelled part way, or cut off by the time limit, ends quietly', async () => {
  const server = await localServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    if (req.url === '/big') {
      const chunk = Buffer.alloc(64 * 1024, 'a');
      let left = 40;
      const more = () => {
        while (left > 0) {
          left -= 1;
          if (!res.write(chunk)) return res.once('drain', more);
        }
        res.end();
      };
      res.on('error', () => {});
      more();
    } else res.write('<title>slow'); // never ends
  });
  try {
    const fetchPage = createPageFetch({ lookup: async () => [{ address: '127.0.0.1', family: 4 }], allow: () => true });
    const big = await fetchPage(`http://local.example:${server.port}/big`);
    const reader = big.body.getReader();
    assert.ok((await reader.read()).value.length > 0);
    await reader.cancel();
    const slow = await fetchPage(`http://local.example:${server.port}/slow`, { signal: AbortSignal.timeout(150) });
    await assert.rejects(slow.text());
    // Let the sockets close: an exception thrown on close would fail this test as uncaught.
    await new Promise((r) => setTimeout(r, 100));
  } finally {
    await server.close();
  }
});

test('behind a fake-IP proxy a page is fetched over HTTPS only', async () => {
  for (const ip of ['198.18.0.4', '198.19.255.255', '::ffff:c612:4', '::ffff:198.18.0.4']) assert.equal(isFakeIp(ip), true, ip);
  for (const ip of ['198.17.255.255', '198.20.0.1', '93.184.216.34', '2606:4700::1111', 'example.com']) assert.equal(isFakeIp(ip), false, ip);
  const fakeDns = async () => [{ address: '198.18.0.7', family: 4 }];
  const seen = [];
  const fetchPage = async (href) => (seen.push(href), html('<title>ok</title>'));
  // A plain-HTTP link goes out over HTTPS; the card keeps the link it was given.
  const card = await unfurl('http://site.example/post?a=1', { fetchPage, lookup: fakeDns });
  assert.equal(card.ok, true);
  assert.equal(card.url, 'http://site.example/post?a=1');
  assert.deepEqual(seen, ['https://site.example/post?a=1']);
  // Plain HTTP on another port has no HTTPS to go to.
  const other = await unfurl('http://site.example:8080/', { fetchPage, lookup: fakeDns });
  assert.equal(other.ok, false);
  assert.match(other.reason, /only https/);
  // A redirect to plain HTTP is upgraded too.
  seen.length = 0;
  const hops = [{ ok: false, status: 301, headers: new Headers({ location: 'http://site.example/next' }), body: null }, html('<title>next</title>')];
  const moved = await unfurl('https://site.example/', { fetchPage: async (href) => (seen.push(href), hops.shift()), lookup: fakeDns });
  assert.equal(moved.title, 'next');
  assert.deepEqual(seen, ['https://site.example/', 'https://site.example/next']);
  // Without a fake-IP proxy, plain HTTP stays plain HTTP.
  seen.length = 0;
  await unfurl('http://site.example/', { fetchPage, lookup: publicDns });
  assert.deepEqual(seen, ['http://site.example/']);
});

test('the page fetcher never sends plain HTTP to a fake-IP address, and HTTPS has to pass the handshake', async () => {
  const server = await localServer((req, res) => res.end('<title>internal</title>'));
  try {
    const fetchPage = createPageFetch({ lookup: async () => [{ address: '198.18.0.7', family: 4 }] });
    await assert.rejects(fetchPage('http://site.example/'), /not a public address/);
    await assert.rejects(fetchPage('http://198.18.0.7/'), /not a public address/);
    // What a proxy does with a name whose real address is private: it connects there. The service there
    // cannot prove it is site.example, so the handshake fails and no request reaches it.
    const proxied = createPageFetch({ lookup: async () => [{ address: '127.0.0.1', family: 4 }], allow: () => true });
    await assert.rejects(proxied(`https://site.example:${server.port}/`, { signal: AbortSignal.timeout(5000) }));
    assert.deepEqual(server.hits, []);
  } finally {
    await server.close();
  }
});

test('a page card comes from OpenGraph meta, resolved against the page', async () => {
  const page = `<html><head><title>Fallback &amp; title</title>
    <meta property="og:title" content="Hello &quot;world&quot;"><meta name="description" content="A page.">
    <meta property="og:image" content="/img/card.png"><meta name="twitter:card" content="summary_large_image">
    <link rel="icon" href="/fav.svg"></head><body></body></html>`;
  const card = await unfurl('https://example.com/post', { fetchPage: async () => html(page), lookup: publicDns });
  assert.equal(card.ok, true);
  assert.equal(card.kind, 'page');
  assert.equal(card.title, 'Hello "world"');
  assert.equal(card.description, 'A page.');
  assert.equal(card.image, 'https://example.com/img/card.png');
  assert.equal(card.large, true);
  assert.equal(card.icon, 'https://example.com/fav.svg');
  assert.equal(parseMeta('<title>Only &#x4e2d;</title>', 'https://a.b/').title, 'Only 中');
});

test('pages on private hosts are never fetched, redirects included', async () => {
  let calls = 0;
  const fetchPage = async () => (calls++, html('<title>x</title>'));
  assert.equal((await unfurl('http://localhost/', { fetchPage, lookup: publicDns })).ok, false);
  assert.equal((await unfurl('https://intranet.example/', { fetchPage, lookup: async () => [{ address: '10.0.0.5' }] })).ok, false);
  assert.equal(calls, 0);
  const redirect = async () => ({ ok: false, status: 302, headers: new Headers({ location: 'http://169.254.169.254/latest' }), body: null });
  const r = await unfurl('https://example.com/go', { fetchPage: redirect, lookup: async (host) => [{ address: host === '169.254.169.254' ? host : '93.184.216.34' }] });
  assert.equal(r.ok, false);
  assert.match(r.reason, /public/);
});

test('YouTube cards carry the id and oEmbed title; X posts carry text, author and media', async () => {
  const yt = await unfurl('https://youtu.be/dQw4w9WgXcQ', { fetchImpl: async (u) => (assert.match(u, /youtube\.com\/oembed/), json({ title: 'Never Gonna', author_name: 'Rick' })) });
  assert.deepEqual([yt.kind, yt.videoId, yt.title, yt.author], ['youtube', 'dQw4w9WgXcQ', 'Never Gonna', 'Rick']);
  assert.match(yt.image, /i\.ytimg\.com\/vi\/dQw4w9WgXcQ/);
  const tweet = {
    url: 'https://x.com/jack/status/20', text: 'just setting up my twttr', likes: 5, retweets: 2, replies: 1, created_timestamp: 1142974214,
    author: { name: 'jack', screen_name: 'jack', avatar_url: 'https://pbs.twimg.com/a_normal.jpg', verification: { verified: true } },
    media: { all: [{ type: 'photo', url: 'https://pbs.twimg.com/p.jpg', width: 10, height: 10 }, { type: 'video', thumbnail_url: 'https://t.jpg', variants: [{ content_type: 'video/mp4', bitrate: 256000, url: 'lo.mp4' }, { content_type: 'video/mp4', bitrate: 832000, url: 'mid.mp4' }] }] },
  };
  const x = await unfurl('https://twitter.com/jack/status/20', { fetchImpl: async (u) => (assert.match(u, /api\.fxtwitter\.com\/jack\/status\/20/), json({ tweet })) });
  assert.equal(x.kind, 'x');
  assert.equal(x.text, 'just setting up my twttr');
  assert.equal(x.author.avatar, 'https://pbs.twimg.com/a_200x200.jpg');
  assert.deepEqual(x.media.map((m) => [m.type, m.url]), [['photo', 'https://pbs.twimg.com/p.jpg'], ['video', 'mid.mp4']]);
  const gone = await unfurl('https://x.com/a/status/1', { fetchImpl: async () => json({ code: 404 }, 404) });
  assert.deepEqual([gone.ok, gone.kind], [false, 'x']);
});

test('the unfurler caches and merges requests', async () => {
  let calls = 0;
  const get = createUnfurler({ fetchImpl: async () => (calls++, json({ title: 'T' })) });
  const [a, b] = await Promise.all([get('https://youtu.be/dQw4w9WgXcQ'), get('https://youtu.be/dQw4w9WgXcQ')]);
  await get('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(calls, 1);
  assert.equal(a, b);
});
