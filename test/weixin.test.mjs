import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import test from 'node:test';

import { REPLY_LIMIT, TEXT_LIMIT, createConnector, createLogin, kind, parseIds, trustedBase } from '../lib/channels/weixin.mjs';

const TOKEN = 'weixin-secret-token-value-123';
const ME = 'person@im.wechat';
const API = 'https://ilinkai.weixin.qq.com';
const CDN = 'https://novac2c.cdn.weixin.qq.com/c2c';
const VALUES = { baseUrl: API, botId: 'bot@im.bot', userId: ME };
const flush = async (n = 60) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};
const answer = (body, { status = 200, headers = {} } = {}) => new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers });
const aborted = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));

/** A stand-in of the iLink API. `push` answers the poll that waits; `on[method]` answers a call (`undefined`: as usual). */
function fakeApi(on = {}) {
  const calls = [];
  const news = [];
  let wake = null;
  let id = 7300000000000000000n;
  const api = {
    calls,
    of: (method) => calls.filter((c) => c.method === method),
    texts: () => api.of('sendmessage').map((c) => c.body.msg.item_list[0].text_item?.text),
    push(a) {
      news.push(a);
      wake?.();
    },
    /** The person writes: `items`, or a text. */
    say(items, more = {}) {
      id += 1n;
      const list = typeof items === 'string' ? [{ type: 1, text_item: { text: items } }] : items;
      const m = { message_type: 1, from_user_id: ME, context_token: `ctx-${id}`, item_list: list, ...more };
      const raw = JSON.stringify({ ret: 0, get_updates_buf: `cursor-${id}`, msgs: [m] });
      // The id as the server writes it: a number too big for JavaScript.
      const sent = more.message_id ? raw : raw.replace('"message_type"', `"message_id":${id},"message_type"`);
      api.push(() => answer(sent));
      return String(more.message_id ?? id);
    },
    fetchImpl: async (url, init = {}) => {
      const u = new URL(url);
      const method = u.pathname.replace(/^\/(ilink\/bot|c2c)\//, '');
      const call = { url: String(url), host: u.hostname, method, query: u.searchParams, headers: new Headers(init.headers), body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body, init };
      calls.push(call);
      const own = await on[method]?.(call, api.of(method).length);
      if (own !== undefined) return own;
      if (method === 'getupdates') {
        while (!news.length) await Promise.race([new Promise((r) => (wake = r)), aborted(init.signal)]);
        const next = news.shift();
        return typeof next === 'function' ? next() : answer(next);
      }
      if (method === 'sendmessage') {
        id += 1n;
        return answer(`{"ret":0,"message_id":${id}}`);
      }
      return answer({ ret: 0 });
    },
  };
  return api;
}

function connector(api, extra = {}) {
  const seen = { messages: [], statuses: [], logs: [], sleeps: [], memo: {} };
  const c = createConnector({
    token: TOKEN,
    values: VALUES,
    version: '9.9.9',
    fetchImpl: api.fetchImpl,
    memo: { read: () => structuredClone(seen.memo), write: (m) => (seen.memo = structuredClone(m)) },
    onMessage: (m) => seen.messages.push(m),
    onStatus: (s) => seen.statuses.push(s),
    log: (line) => seen.logs.push(line),
    sleep: async (ms) => void seen.sleeps.push(ms),
    ...extra,
  });
  return { c, seen };
}
/** A started connector whose person wrote "hi". */
async function talking(on, extra) {
  const api = fakeApi(on);
  const x = connector(api, extra);
  await x.c.start();
  api.say('hi');
  await flush();
  return { api, ...x };
}

test('module contract: kind and limits', () => {
  assert.equal(kind, 'weixin');
  assert.ok(TEXT_LIMIT <= 3900 && TEXT_LIMIT >= 3000);
  assert.equal(REPLY_LIMIT, 10);
});

test('the token may go to https hosts of weixin.qq.com only', () => {
  for (const ok of [API, 'https://weixin.qq.com/x', 'a.b.weixin.qq.com']) assert.ok(trustedBase(ok), ok);
  for (const no of ['http://ilinkai.weixin.qq.com', 'https://weixin.qq.com.evil.com', 'https://evilweixin.qq.com', 'https://u:p@a.weixin.qq.com', 'https://a.weixin.qq.com:8443', 'https://evil.com/weixin.qq.com', 'evil.com#.weixin.qq.com', '', null]) assert.equal(trustedBase(no), '', String(no));
});

test('message ids keep all their digits, and words that look like one stay words', () => {
  const r = parseIds('{"message_id":18446744073709551615,"text":"\\"message_id\\":12"}');
  assert.deepEqual(r, { message_id: '18446744073709551615', text: '"message_id":12' });
});

test('start, a message, an answer: cursor, context and who is calling', async () => {
  const api = fakeApi();
  const { c, seen } = connector(api);
  const account = await c.start();
  assert.deepEqual(account, { id: 'bot@im.bot', username: '', name: 'WeChat', owner: { id: ME, name: 'Owner' } });
  const id = api.say('帮我看下日志');
  await flush();
  assert.deepEqual(seen.messages, [{ chatId: ME, messageId: id, order: `weixin-${id}`, userId: ME, userName: 'Owner', text: '帮我看下日志', isDirect: true, mentioned: true }]);
  const polls = api.of('getupdates');
  assert.equal(polls[0].body.get_updates_buf, '');
  assert.equal(polls[1].body.get_updates_buf, `cursor-${id}`);
  assert.deepEqual(polls[0].body.base_info, { channel_version: '3.1.1/dsh-bots-9.9.9', bot_agent: 'dsh-bots/9.9.9' });
  assert.equal(polls[0].headers.get('authorization'), `Bearer ${TOKEN}`);
  assert.equal(polls[0].headers.get('ilink-app-clientversion'), String((3 << 16) | (1 << 8) | 1));
  const { ids } = await c.send(ME, '好的');
  assert.equal(ids.length, 1);
  const { msg } = api.of('sendmessage')[0].body;
  assert.equal(msg.context_token, `ctx-${id}`);
  assert.equal(msg.to_user_id, ME);
  assert.deepEqual([msg.message_type, msg.message_state, msg.item_list], [2, 2, [{ type: 1, text_item: { text: '好的' } }]]);
  assert.deepEqual(seen.statuses.map((s) => s.state).slice(0, 2), ['connecting', 'connected']);
  await assert.rejects(c.send('someone-else@im.wechat', 'x'), /only reaches the person who connected it/);
  await c.stop();
  await c.stop();
  assert.equal(seen.statuses.at(-1).state, 'stopped');
  assert.equal(api.of('msg/notifystart').length + api.of('msg/notifystop').length, 2);
  assert.doesNotMatch(JSON.stringify([seen.logs, seen.statuses]), new RegExp(TOKEN));
});

test('a restart goes on where it was: no message twice, and it can still answer', async () => {
  const { api, c, seen } = await talking();
  await c.stop();
  const again = connector(api, { memo: { read: () => structuredClone(seen.memo), write: (m) => (seen.memo = structuredClone(m)) } });
  await again.c.start();
  await flush();
  assert.equal(api.of('getupdates').at(-1).body.get_updates_buf, seen.memo.cursor);
  // The server hands out the same message once more.
  api.say('hi', { message_id: seen.messages[0].messageId });
  await flush();
  assert.equal(again.seen.messages.length, 0);
  await again.c.send(ME, 'still here');
  assert.match(api.of('sendmessage').at(-1).body.msg.context_token, /^ctx-/);
  await again.c.stop();
});

test('only the person who scanned the code is heard, in private', async () => {
  const { api, c, seen } = await talking();
  const context = seen.memo.context;
  api.say('let me in', { from_user_id: 'other@im.wechat' });
  api.say('from a group', { group_id: 'g1' });
  api.say('my own', { message_type: 2 });
  await flush();
  assert.equal(api.of('getupdates').length, 5, 'all three were handed out');
  assert.deepEqual(seen.messages.map((m) => m.text), ['hi']);
  assert.equal(seen.memo.context, context, 'a stranger does not change where answers go');
  await c.stop();
});

test('the tenth message of a round says how to go on; the rest waits and comes put together', async () => {
  const { api, c, seen } = await talking();
  for (let i = 1; i <= 13; i += 1) await c.send(ME, `第 ${i} 条`);
  const texts = api.texts();
  assert.equal(texts.length, REPLY_LIMIT);
  assert.equal(texts[8], '第 9 条');
  assert.match(texts[9], /^第 10 条\n\n（.*最多让我回 10 条.*）$/s);
  assert.equal(c.waiting(), 3);
  assert.deepEqual(seen.memo.held, ['第 11 条', '第 12 条', '第 13 条'], 'kept across a restart');
  api.say('继续');
  await flush();
  assert.deepEqual(api.texts().slice(10), ['第 11 条\n\n第 12 条\n\n第 13 条']);
  assert.equal(c.waiting(), 0);
  assert.equal(seen.messages.at(-1).text, '继续');
  await c.stop();
});

test('a message the server took and did not deliver waits, and is no success', async () => {
  let drop = false;
  const { api, c } = await talking({ sendmessage: () => (drop ? answer({ ret: 0 }) : undefined) });
  assert.equal((await c.send(ME, 'one')).ids.length, 1);
  drop = true;
  assert.deepEqual(await c.send(ME, 'two'), { ids: [] });
  assert.deepEqual(await c.send(ME, 'three'), { ids: [] });
  assert.equal(api.of('sendmessage').length, 2, 'nothing more is tried until they write');
  assert.equal(c.waiting(), 2);
  drop = false;
  api.say('?');
  await flush();
  assert.equal(api.texts().at(-1), 'two\n\nthree');
  await c.stop();
});

test('a server that never tells ids is taken at its word', async () => {
  const { api, c } = await talking({ sendmessage: () => answer({ ret: 0 }) });
  assert.deepEqual(await c.send(ME, 'one'), { ids: [] });
  await c.send(ME, 'two');
  assert.deepEqual(api.texts(), ['one', 'two']);
  assert.equal(c.waiting(), 0);
  await c.stop();
});

test('a refused message waits; one that did not get through is tried again as the same message', async () => {
  let mode = 'down';
  const { api, c, seen } = await talking({
    sendmessage: (_, n) => {
      if (mode === 'down' && n < 3) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
      if (mode === 'refuse') return answer({ ret: -2, errmsg: 'no' });
      return undefined;
    },
  });
  assert.equal((await c.send(ME, 'one')).ids.length, 1);
  const ids = api.of('sendmessage').map((x) => x.body.msg.client_id);
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 1);
  assert.deepEqual(seen.sleeps, [2000, 5000]);
  mode = 'refuse';
  await c.send(ME, 'two');
  assert.equal(api.of('sendmessage').length, 4);
  assert.equal(c.waiting(), 1);
  assert.match(seen.logs.at(-1), /sendmessage: no/);
  await c.stop();
});

test('what an outage kept back goes out once the server answers again', async () => {
  let down = true;
  const { api, c } = await talking({
    sendmessage: () => {
      if (down) throw new TypeError('fetch failed');
    },
  });
  await c.send(ME, 'one');
  assert.equal(c.waiting(), 1);
  down = false;
  api.push({ ret: 0, msgs: [] });
  await flush();
  assert.equal(api.texts().at(-1), 'one');
  assert.equal(c.waiting(), 0);
  await c.stop();
});

test('-14: the session is over; it says to scan again and waits an hour', async () => {
  const api = fakeApi();
  const { c, seen } = connector(api);
  await c.start();
  api.push({ errcode: -14, errmsg: 'session timeout' });
  await flush();
  const s = seen.statuses.find((x) => x.state === 'error');
  assert.equal(s.hint, 'scan');
  assert.match(s.detail, /scan a new QR code/);
  assert.deepEqual(seen.sleeps, [3600_000]);
  api.say('back');
  await flush();
  assert.equal(seen.statuses.at(-1).state, 'connected');
  await c.stop();
});

test('a new scan starts a new session and keeps what waited for the same person', async () => {
  const { api, c, seen } = await talking({ sendmessage: () => answer({ ret: -2 }) });
  await c.send(ME, 'waiting');
  await c.stop();
  const next = (values, token) => connector(api, { token, values, memo: { read: () => structuredClone(seen.memo), write: () => {} } }).c;
  assert.equal(next(VALUES, 'another-token-value').waiting(), 1);
  assert.equal(next({ ...VALUES, userId: 'other@im.wechat' }, 'another-token-value').waiting(), 0);
});

test('it does not start without a scan, or with a server outside weixin.qq.com', async () => {
  const api = fakeApi();
  for (const extra of [{ token: '' }, { values: {} }, { values: { ...VALUES, baseUrl: 'https://evil.com' } }]) {
    const { c, seen } = connector(api, extra);
    await assert.rejects(c.start(), (e) => e.fatal === true);
    assert.equal(seen.statuses.at(-1).hint, 'scan');
  }
  assert.equal(api.calls.length, 0);
});

// --- pictures, files, voice ---

const KEY = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('picture')]);
const seal = (data, key = KEY) => {
  const c = createCipheriv('aes-128-ecb', key, null);
  return Buffer.concat([c.update(data), c.final()]);
};
const open = (data, key) => {
  const c = createDecipheriv('aes-128-ecb', key, null);
  return Buffer.concat([c.update(data), c.final()]);
};

test('pictures and files are fetched and decrypted, whichever way the key is written', async () => {
  const files = { pic: seal(PNG), doc: seal(Buffer.from('a plan')), plain: PNG };
  const { api, c, seen } = await talking({ download: (call) => answer(files[call.query.get('encrypted_query_param')]) });
  api.say([
    { type: 1, text_item: { text: '看看这个' } },
    { type: 2, image_item: { aeskey: KEY.toString('hex'), media: { encrypt_query_param: 'pic' } } },
    { type: 2, image_item: { media: { full_url: `${CDN}/download?encrypted_query_param=pic`, aes_key: KEY.toString('base64') } } },
    { type: 2, image_item: { media: { encrypt_query_param: 'plain' } } },
    { type: 4, file_item: { file_name: '../plan.txt', len: '6', media: { encrypt_query_param: 'doc', aes_key: Buffer.from(KEY.toString('hex')).toString('base64') } } },
  ]);
  await flush();
  const m = seen.messages.at(-1);
  assert.equal(m.text, '看看这个\n[image] [image] [image] [file: .. plan.txt]');
  const images = await c.readImages(m);
  assert.deepEqual(images.map((x) => [x.mediaType, Buffer.from(x.data).equals(PNG)]), [['image/png', true], ['image/png', true], ['image/png', true]]);
  const [doc] = await c.readFiles(m);
  assert.deepEqual([doc.name, Buffer.from(doc.data).toString()], ['.. plan.txt', 'a plan']);
  for (const x of api.of('download')) {
    assert.equal(x.host, 'novac2c.cdn.weixin.qq.com');
    assert.equal(x.headers.get('authorization'), null);
  }
  await c.stop();
});

test('a file on another server, or one without a key, is not read and says so', async () => {
  const { api, c, seen } = await talking();
  api.say([
    { type: 2, image_item: { media: { full_url: 'https://evil.com/x', aes_key: KEY.toString('base64') } } },
    { type: 4, file_item: { file_name: 'a.pdf', media: { encrypt_query_param: 'x' } } },
  ]);
  await flush();
  const m = seen.messages.at(-1);
  assert.match(m.text, /\[image \(not read: WeChat gave no address for it\)\] \[file: a\.pdf \(not read: WeChat gave no key for it\)\]/);
  assert.equal(m.images ?? m.files, undefined);
  assert.equal(api.of('download').length, 0);
  await c.stop();
});

test('a voice message reads as what WeChat heard; without words it is a file', async () => {
  const { api, c, seen } = await talking();
  const media = { encrypt_query_param: 'v', aes_key: KEY.toString('base64') };
  api.say([{ type: 3, voice_item: { text: '明天十点提醒我', media } }]);
  api.say([{ type: 3, voice_item: { media } }]);
  await flush();
  assert.deepEqual(seen.messages.slice(1).map((m) => [m.text, m.files?.length ?? 0]), [['明天十点提醒我', 0], ['[file: voice.silk]', 1]]);
  await c.stop();
});

test('a quoted message comes along as context, with the id an answer goes by', async () => {
  const { api, c, seen } = await talking();
  api.say([{ type: 1, text_item: { text: '选 A' }, ref_msg: { title: '摘要', svr_id: '7300000000000000099', message_item: { type: 1, text_item: { text: 'A 还是 B？' } } } }]);
  await flush();
  const m = seen.messages.at(-1);
  assert.equal(m.repliedTo, '7300000000000000099');
  assert.deepEqual(m.context, [{ kind: 'quoted', who: '', text: 'A 还是 B？' }]);
  await c.stop();
});

test('files go out encrypted: a picture, a video and a file', async () => {
  const { api, c } = await talking({
    getuploadurl: () => answer({ upload_param: 'up/1' }),
    upload: () => answer('', { headers: { 'x-encrypted-param': 'down-1' } }),
  });
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom....')]);
  for (const [name, data, type, item] of [
    ['shot.png', PNG, 1, 'image_item'],
    ['clip.mp4', mp4, 2, 'video_item'],
    ['plan.pdf', Buffer.from('%PDF-1.7'), 3, 'file_item'],
  ]) {
    const { ids } = await c.sendFile(ME, { name, data: new Uint8Array(data) });
    assert.equal(ids.length, 1);
    const ask = api.of('getuploadurl').at(-1).body;
    assert.equal(ask.media_type, type);
    assert.equal(ask.rawsize, data.length);
    assert.equal(ask.rawfilemd5, createHash('md5').update(data).digest('hex'));
    assert.equal(ask.no_need_thumb, true);
    const up = api.of('upload').at(-1);
    assert.equal(up.query.get('encrypted_query_param'), 'up/1');
    assert.equal(up.query.get('filekey'), ask.filekey);
    assert.equal(up.headers.get('authorization'), null);
    assert.equal(up.body.length, ask.filesize);
    const key = Buffer.from(ask.aeskey, 'hex');
    assert.ok(open(up.body, key).equals(data));
    const sent = api.of('sendmessage').at(-1).body.msg.item_list[0][item];
    assert.equal(sent.media.encrypt_query_param, 'down-1');
    assert.equal(Buffer.from(sent.media.aes_key, 'base64').toString(), ask.aeskey);
    if (item === 'file_item') assert.deepEqual([sent.file_name, sent.len], ['plan.pdf', '8']);
  }
  await c.stop();
});

test('a file does not take the last message of a round, and never goes to another server', async () => {
  const { c, api } = await talking({ getuploadurl: () => answer({ upload_full_url: 'https://evil.com/up' }) });
  await assert.rejects(c.sendFile(ME, { name: 'a.txt', data: new Uint8Array([1]) }), /no address/);
  for (let i = 0; i < REPLY_LIMIT - 1; i += 1) await c.send(ME, 'x');
  await assert.rejects(c.sendFile(ME, { name: 'a.txt', data: new Uint8Array([1]) }), (e) => e.waiting === true);
  assert.equal(api.of('upload').length + api.of('up').length, 0);
  await c.stop();
});

test('typing shows with a ticket asked for once, and ends with the next message', async () => {
  const { api, c } = await talking({ getconfig: () => answer({ ret: 0, typing_ticket: 'T' }) });
  await c.typing(ME);
  await c.typing(ME);
  await c.send(ME, 'done');
  await flush();
  assert.equal(api.of('getconfig').length, 1);
  assert.deepEqual(api.of('sendtyping').map((x) => [x.body.typing_ticket, x.body.status]), [['T', 1], ['T', 1], ['T', 2]]);
  await c.stop();
});

// --- scanning the code ---

/** A stand-in for the login: `steps` are the answers of the status poll, in order. */
function fakeLogin(steps, { codes = [] } = {}) {
  const calls = [];
  let n = 0;
  return {
    calls,
    fetchImpl: async (url, init) => {
      const u = new URL(url);
      calls.push({ url: String(url), host: u.hostname, path: u.pathname, query: u.searchParams, headers: new Headers(init.headers), body: init.body });
      if (u.pathname.endsWith('/get_bot_qrcode')) {
        n += 1;
        return answer({ qrcode: `key-${n}`, qrcode_img_content: codes[n - 1] ?? `https://liteapp.weixin.qq.com/q/${n}` });
      }
      const step = steps.shift();
      if (!step) return aborted(init.signal);
      if (step instanceof Error) throw step;
      return answer(step);
    },
  };
}
const CONFIRMED = { status: 'confirmed', bot_token: TOKEN, ilink_bot_id: 'bot@im.bot', ilink_user_id: ME, baseurl: 'https://sz.ilinkai.weixin.qq.com' };
function login(api, more = {}) {
  const done = [];
  const l = createLogin({ fetchImpl: api.fetchImpl, apiBase: '', sleep: () => new Promise((r) => setImmediate(r)), onDone: (v) => void done.push(v), ...more });
  return { l, done };
}

test('scan, yes on the phone: the credentials go to the host, not into the state', async () => {
  const api = fakeLogin([{ status: 'wait' }, new TypeError('fetch failed'), { status: 'scaned' }, { ...CONFIRMED }]);
  const { l, done } = login(api);
  await flush(40);
  assert.deepEqual(done, [{ token: TOKEN, baseUrl: 'https://sz.ilinkai.weixin.qq.com', botId: 'bot@im.bot', userId: ME }]);
  assert.deepEqual(l.state(), { step: 'done' });
  assert.deepEqual(JSON.parse(api.calls[0].body), { local_token_list: [] });
  assert.equal(api.calls[1].query.get('qrcode'), 'key-1');
  assert.equal(api.calls[1].headers.get('authorizationtype'), null);
});

test('the code to draw shows while it waits; stop ends the asking', async () => {
  const api = fakeLogin([{ status: 'wait' }]);
  const { l } = login(api);
  await flush(20);
  assert.deepEqual(l.state(), { step: 'scan', qr: 'https://liteapp.weixin.qq.com/q/1' });
  l.stop();
  const n = api.calls.length;
  await flush();
  assert.equal(api.calls.length, n);
  assert.equal(l.state().step, 'stopped');
});

test('a number the phone shows is typed here, again when it was wrong', async () => {
  const api = fakeLogin([{ status: 'need_verifycode' }, { status: 'need_verifycode' }, { status: 'scaned' }, { ...CONFIRMED }]);
  const { l, done } = login(api);
  await flush(10);
  assert.deepEqual(l.state(), { step: 'code' });
  assert.equal(l.verify('abc'), false);
  assert.equal(l.verify('11'), true);
  await flush(10);
  assert.deepEqual(l.state(), { step: 'code', wrong: true });
  assert.equal(l.verify(' 42 '), true);
  await flush(20);
  assert.equal(done.length, 1);
  assert.deepEqual(api.calls.slice(1).map((c) => c.query.get('verify_code')), [null, '11', '42', null]);
});

test('a code that ran out is replaced, three in all', async () => {
  const api = fakeLogin([{ status: 'expired' }, { status: 'verify_code_blocked' }, { status: 'expired' }]);
  const { l, done } = login(api);
  await flush(40);
  assert.equal(api.calls.filter((c) => c.path.endsWith('/get_bot_qrcode')).length, 3);
  assert.equal(l.state().step, 'failed');
  assert.match(l.state().detail, /ran out/);
  assert.equal(done.length, 0);
});

test('the asking follows WeChat to another of its hosts, and to no other', async () => {
  const api = fakeLogin([{ status: 'scaned_but_redirect', redirect_host: 'sz.ilinkai.weixin.qq.com' }, { ...CONFIRMED }]);
  const { done } = login(api);
  await flush(40);
  assert.equal(api.calls.at(-1).host, 'sz.ilinkai.weixin.qq.com');
  assert.equal(done.length, 1);
  for (const steps of [[{ status: 'scaned_but_redirect', redirect_host: 'evil.com' }], [{ ...CONFIRMED, baseurl: 'https://evil.com' }]]) {
    const bad = fakeLogin(steps);
    const x = login(bad);
    await flush(40);
    assert.equal(x.l.state().step, 'failed');
    assert.equal(x.done.length, 0);
    assert.ok(bad.calls.every((c) => c.host.endsWith('weixin.qq.com')));
  }
});

test('a server that cannot be reached, or an app that is gone, ends the try with a reason', async () => {
  const down = login({ fetchImpl: async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); } });
  await flush();
  assert.match(down.l.state().detail, /could not get a QR code from WeChat \(ENOTFOUND\)/);
  const gone = login(fakeLogin([{ ...CONFIRMED }]), { onDone: () => { throw new Error('the app was removed meanwhile'); } });
  await flush(20);
  assert.deepEqual(gone.l.state(), { step: 'failed', detail: 'the app was removed meanwhile' });
});
