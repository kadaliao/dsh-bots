import assert from 'node:assert/strict';
import test from 'node:test';

import { FILE_LIMIT, TEXT_LIMIT, createConnector, kind } from '../lib/channels/telegram.mjs';

const TOKEN = '123456789:AAHsecret-telegram-token-value_xyz';
const ME = { id: 555, is_bot: true, first_name: 'Team', username: 'acme_team_bot' };
const flush = async (n = 8) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};
const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });

/**
 * A Bot API stand-in. `updates` is a queue of getUpdates answers (arrays, or
 * functions returning a response); an empty queue holds the poll until stop.
 */
function fakeApi({ getMe = () => json({ ok: true, result: ME }), send } = {}) {
  const calls = [];
  const updates = [];
  let waiting = null;
  const api = {
    calls,
    updates,
    push(answer) {
      updates.push(answer);
      if (waiting) {
        const w = waiting;
        waiting = null;
        w();
      }
    },
    of: (method) => calls.filter((c) => c.method === method),
    fetchImpl: async (url, init) => {
      const m = /\/bot([^/]+)\/(\w+)$/.exec(String(url));
      const call = { url: String(url), token: m?.[1], method: m?.[2], body: JSON.parse(init.body) };
      calls.push(call);
      if (call.method === 'getMe') return getMe(call);
      if (call.method === 'sendMessage') return send ? send(call) : json({ ok: true, result: { message_id: calls.length } });
      if (call.method === 'sendChatAction' || call.method === 'deleteWebhook') return json({ ok: true, result: true });
      if (call.method === 'getUpdates') {
        if (call.body.timeout === 0) return json({ ok: true, result: [] });
        while (updates.length === 0) {
          await new Promise((resolve, reject) => {
            waiting = resolve;
            init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
          });
        }
        const next = updates.shift();
        if (typeof next === 'function') return next(call);
        return json({ ok: true, result: next });
      }
      return json({ ok: false, error_code: 404, description: 'Not Found' }, 404);
    },
  };
  return api;
}

function connector(api, extra = {}) {
  const seen = { messages: [], statuses: [], logs: [], sleeps: [] };
  const c = createConnector({
    token: TOKEN,
    fetchImpl: api.fetchImpl,
    apiBase: 'http://fake.local/',
    onMessage: (m) => seen.messages.push(m),
    onStatus: (s) => seen.statuses.push(s),
    log: (line) => seen.logs.push(line),
    sleep: async (ms) => {
      seen.sleeps.push(ms);
    },
    pollTimeout: 1,
    ...extra,
  });
  return { c, seen };
}
const msg = (id, m) => ({ update_id: id, message: { message_id: id * 10, date: 1, ...m } });
const kada = { id: 42, is_bot: false, first_name: 'Kada', last_name: 'Liao', username: 'kada' };
const priv = { id: 42, type: 'private', first_name: 'Kada' };
const group = { id: -1001234, type: 'supergroup', title: 'Acme team' };

test('module contract: kind and limit', () => {
  assert.equal(kind, 'telegram');
  assert.equal(TEXT_LIMIT, 4096);
});

test('start checks the token with getMe, then long-polls with offsets', async () => {
  const api = fakeApi();
  const { c, seen } = connector(api);
  const me = await c.start();
  assert.deepEqual(me, { id: '555', username: 'acme_team_bot', name: 'Team' });
  assert.equal(api.calls[0].url, `http://fake.local/bot${TOKEN}/getMe`);
  api.push([msg(7, { from: kada, chat: priv, text: 'hello' }), msg(8, { from: kada, chat: priv, text: 'second' })]);
  await flush();
  api.push([msg(9, { from: kada, chat: priv, text: 'third' })]);
  await flush();
  const polls = api.of('getUpdates');
  assert.equal(polls[0].body.offset, 0);
  assert.deepEqual(polls[0].body.allowed_updates, ['message']);
  assert.equal(polls[0].body.timeout, 1);
  assert.equal(polls[1].body.offset, 9);
  assert.equal(polls[2].body.offset, 10);
  assert.deepEqual(seen.messages[0], { chatId: '42', messageId: '70', userId: '42', userName: 'Kada Liao', text: 'hello', isDirect: true, mentioned: true });
  assert.deepEqual(seen.messages.map((m) => m.text), ['hello', 'second', 'third']);
  assert.deepEqual(seen.statuses.map((s) => s.state).slice(0, 2), ['connecting', 'connected']);
  await c.stop();
  await c.stop();
  assert.equal(seen.statuses.at(-1).state, 'stopped');
  assert.deepEqual(api.of('getUpdates').at(-1).body, { offset: 10, timeout: 0, limit: 1 }, 'the last batch is confirmed on stop');
  const after = api.calls.length;
  await flush();
  assert.equal(api.calls.length, after, 'no polling after stop');
});

test('groups: mentions, replies to the bot and commands; its own @username is stripped; bots are ignored', async () => {
  const api = fakeApi();
  const { c, seen } = connector(api);
  await c.start();
  const text1 = 'hey @acme_team_bot, plan the launch';
  const text2 = '@Acme_Team_Bot @forge fix it';
  api.push([
    msg(1, { from: kada, chat: group, text: 'just chatting' }),
    msg(2, { from: kada, chat: group, text: text1, entities: [{ type: 'mention', offset: 4, length: 14 }] }),
    msg(3, { from: kada, chat: group, text: text2, entities: [{ type: 'mention', offset: 0, length: 14 }, { type: 'mention', offset: 15, length: 6 }] }),
    msg(4, { from: kada, chat: group, text: 'and the docs', reply_to_message: { message_id: 30, from: ME } }),
    msg(5, { from: kada, chat: group, text: '/start@acme_team_bot ABC234', entities: [{ type: 'bot_command', offset: 0, length: 20 }] }),
    msg(6, { from: { id: 99, is_bot: true, first_name: 'Other bot' }, chat: group, text: '@acme_team_bot loop', entities: [{ type: 'mention', offset: 0, length: 14 }] }),
    msg(7, { from: { ...ME }, chat: group, text: 'me' }),
    msg(8, { from: kada, chat: group, photo: [{}] }),
  ]);
  await flush();
  assert.deepEqual(
    seen.messages.map((m) => [m.text, m.isDirect, m.mentioned]),
    [
      ['just chatting', false, false],
      ['hey, plan the launch', false, true],
      ['@forge fix it', false, true],
      ['and the docs', false, true],
      ['/start ABC234', false, true],
    ],
  );
  assert.equal(seen.messages[1].chatTitle, 'Acme team');
  assert.equal(seen.messages[1].chatId, '-1001234');
  await c.stop();
});

test('send splits at 4096, threads the first part, and waits out 429', async () => {
  let limited = 1;
  const api = fakeApi({
    send: () => (limited-- > 0 ? json({ ok: false, error_code: 429, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } }, 429) : json({ ok: true, result: {} })),
  });
  const { c, seen } = connector(api);
  await c.start();
  const long = `${'a'.repeat(4000)}\n\n${'b'.repeat(4000)}\n\n${'c'.repeat(100)}`;
  await c.send('-1001234', long, { replyTo: '70' });
  const sends = api.of('sendMessage');
  assert.equal(sends.length, 4, 'one retry after 429, then three parts');
  assert.deepEqual(seen.sleeps, [3000]);
  const parts = sends.slice(1);
  assert.deepEqual(parts.map((p) => p.body.text.length), [4000, 4000, 100]);
  assert.equal(parts[0].body.chat_id, -1001234);
  assert.deepEqual(parts[0].body.reply_parameters, { message_id: 70, allow_sending_without_reply: true });
  assert.equal(parts[1].body.reply_parameters, undefined);
  assert.equal(parts[0].body.parse_mode, undefined, 'plain text');
  await c.typing('42');
  assert.deepEqual(api.of('sendChatAction')[0].body, { chat_id: 42, action: 'typing' });
  await c.stop();
});

test('threadId: forum topics only; a reply chain or the General topic is the whole chat', async () => {
  const api = fakeApi();
  const { c, seen } = connector(api);
  await c.start();
  const forum = { id: -1005555, type: 'supergroup', title: 'Acme forum', is_forum: true };
  const at = (text) => ({ text: `@acme_team_bot ${text}`, entities: [{ type: 'mention', offset: 0, length: 14 }] });
  api.push([
    msg(1, { from: kada, chat: forum, ...at('in a topic'), message_thread_id: 77, is_topic_message: true, reply_to_message: { message_id: 77, from: kada, forum_topic_created: { name: 'Launch' } } }),
    msg(2, { from: kada, chat: forum, ...at('in General') }),
    msg(3, { from: kada, chat: group, text: 'and the docs', message_thread_id: 30, reply_to_message: { message_id: 30, from: ME } }),
    msg(4, { from: kada, chat: priv, text: 'private topic', message_thread_id: 5, is_topic_message: true }),
    msg(5, { from: kada, chat: priv, text: 'plain dm' }),
  ]);
  await flush();
  assert.deepEqual(
    seen.messages.map((m) => [m.text, m.threadId]),
    [
      ['in a topic', '77'],
      ['in General', undefined],
      ['and the docs', undefined],
      ['private topic', '5'],
      ['plain dm', undefined],
    ],
  );
  assert.equal('threadId' in seen.messages[1], false, 'no threadId key at all without a topic');
  await c.stop();
});

test('send and typing with threadId go to the topic; replyTo still quotes the first part; a deleted topic falls back to the chat', async () => {
  let gone = false;
  const api = fakeApi({
    send: (call) => (gone && call.body.message_thread_id ? json({ ok: false, error_code: 400, description: 'Bad Request: message thread not found' }, 400) : json({ ok: true, result: { message_id: 1 } })),
  });
  const { c, seen } = connector(api);
  await c.start();
  await c.send('-1005555', `${'a'.repeat(4000)}\n\n${'b'.repeat(100)}`, { threadId: '77', replyTo: '120' });
  const [p1, p2] = api.of('sendMessage');
  assert.equal(p1.body.message_thread_id, 77);
  assert.deepEqual(p1.body.reply_parameters, { message_id: 120, allow_sending_without_reply: true });
  assert.equal(p2.body.message_thread_id, 77, 'every part stays in the topic');
  assert.equal(p2.body.reply_parameters, undefined);
  await c.send('-1005555', 'topic only', { threadId: '77' });
  assert.deepEqual(api.of('sendMessage').at(-1).body, { chat_id: -1005555, text: 'topic only', message_thread_id: 77 });
  await c.send('-1005555', 'no thread');
  assert.equal('message_thread_id' in api.of('sendMessage').at(-1).body, false);
  await c.send('-1005555', 'junk id', { threadId: 'abc' });
  assert.equal('message_thread_id' in api.of('sendMessage').at(-1).body, false, 'a non-numeric threadId is ignored');
  await c.typing('-1005555', { threadId: '77' });
  await c.typing('-1005555');
  assert.deepEqual(api.of('sendChatAction').map((x) => x.body), [
    { chat_id: -1005555, message_thread_id: 77, action: 'typing' },
    { chat_id: -1005555, action: 'typing' },
  ]);
  gone = true;
  const before = api.of('sendMessage').length;
  await c.send('-1005555', 'after the topic was deleted', { threadId: '77', replyTo: '120' });
  const tries = api.of('sendMessage').slice(before);
  assert.equal(tries.length, 2);
  assert.equal(tries[1].body.message_thread_id, undefined);
  assert.deepEqual(tries[1].body.reply_parameters, { message_id: 120, allow_sending_without_reply: true });
  assert.ok(seen.logs.some((l) => /topic 77 is gone/.test(l)));
  await c.stop();
});

test('a rejected token is fatal at start, and the token never shows in errors or statuses', async () => {
  const api = fakeApi({ getMe: () => json({ ok: false, error_code: 401, description: 'Unauthorized' }, 401) });
  const { c, seen } = connector(api);
  await assert.rejects(c.start(), (e) => e.fatal === true && /rejected the bot token/.test(e.message) && !e.message.includes(TOKEN));
  assert.equal(seen.statuses.at(-1).state, 'error');
  assert.equal(seen.statuses.at(-1).fatal, true);
  assert.equal(api.of('getUpdates').length, 0);
  assert.equal(JSON.stringify(seen).includes(TOKEN), false);
});

test('network errors back off exponentially, at start and while polling; 401 while polling stops it', async () => {
  let downs = 2;
  const api = fakeApi({
    getMe: () => {
      if (downs-- > 0) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED', message: `connect ECONNREFUSED http://fake.local/bot${TOKEN}/getMe` } });
      return json({ ok: true, result: ME });
    },
  });
  const { c, seen } = connector(api);
  await c.start();
  assert.deepEqual(seen.sleeps, [1000, 2000]);
  assert.match(seen.statuses[1].detail, /could not reach Telegram \(getMe: ECONNREFUSED\); retrying in 1 s/);
  const boom = () => {
    throw new TypeError('fetch failed');
  };
  api.push(boom);
  api.push(boom);
  api.push(boom);
  api.push([msg(1, { from: kada, chat: priv, text: 'back' })]);
  await flush(20);
  assert.deepEqual(seen.sleeps.slice(2), [1000, 2000, 4000]);
  const blip = seen.statuses.findIndex((x) => /getUpdates/.test(x.detail ?? ''));
  assert.deepEqual(seen.statuses.slice(blip, blip + 3).map((x) => x.state), ['connecting', 'error', 'error'], 'one dropped poll reads as reconnecting');
  assert.equal(seen.messages[0].text, 'back');
  assert.equal(seen.statuses.at(-1).state, 'connected', 'connected again after the outage');
  api.push(() => json({ ok: false, error_code: 401, description: 'Unauthorized' }, 401));
  await flush();
  assert.equal(seen.statuses.at(-1).state, 'error');
  assert.equal(seen.statuses.at(-1).fatal, true);
  const n = api.of('getUpdates').length;
  await flush();
  assert.equal(api.of('getUpdates').length, n, 'polling stopped');
  assert.equal(JSON.stringify(seen).includes(TOKEN), false);
  await c.stop();
});

test('409 Conflict: removes a webhook once, else reports another program and retries slowly', async () => {
  const api = fakeApi();
  const { c, seen } = connector(api);
  await c.start();
  api.push(() => json({ ok: false, error_code: 409, description: "Conflict: can't use getUpdates method while webhook is active; use deleteWebhook to delete the webhook first" }, 409));
  api.push(() => json({ ok: false, error_code: 409, description: 'Conflict: terminated by other getUpdates request; make sure that only one bot instance is running' }, 409));
  api.push(() => json({ ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 7 } }, 429));
  api.push([]);
  await flush(20);
  assert.equal(api.of('deleteWebhook').length, 1);
  const conflict = seen.statuses.find((s) => /Another program is using this bot token/.test(s.detail ?? ''));
  assert.ok(conflict, 'a conflict status');
  assert.equal(conflict.state, 'error');
  assert.notEqual(conflict.fatal, true);
  assert.deepEqual(seen.sleeps, [30000, 7000]);
  assert.equal(seen.statuses.at(-1).state, 'connected');
  await c.stop();
});

test('stop during a long poll aborts it, and start after stop refuses', async () => {
  const api = fakeApi();
  const { c } = connector(api);
  await c.start();
  await flush();
  assert.equal(api.of('getUpdates').length, 1, 'a poll is waiting');
  await c.stop();
  await assert.rejects(c.start(), /stopped/);
});

test('the apiBase defaults to BOTS_TELEGRAM_API', async () => {
  const api = fakeApi();
  const before = process.env.BOTS_TELEGRAM_API;
  process.env.BOTS_TELEGRAM_API = 'http://127.0.0.1:9/';
  try {
    const c = createConnector({ token: TOKEN, fetchImpl: api.fetchImpl, onMessage() {}, pollTimeout: 1 });
    await c.start();
    assert.equal(api.calls[0].url, `http://127.0.0.1:9/bot${TOKEN}/getMe`);
    await c.stop();
  } finally {
    if (before === undefined) delete process.env.BOTS_TELEGRAM_API;
    else process.env.BOTS_TELEGRAM_API = before;
  }
});

// --- pictures and files --------------------------------------------------------------------

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 9]);
const PDF = new TextEncoder().encode('%PDF-1.7 hello');
/** The Bot API with files: `store` maps a file id to its bytes; uploads are kept as forms. `refuse(method, form)` may answer instead. */
function fileApi(store = {}, refuse = () => null) {
  const api = fakeApi();
  const { fetchImpl } = api;
  api.uploads = [];
  api.downloads = [];
  api.fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    if (init.method === 'GET') {
      api.downloads.push(String(url));
      const id = decodeURIComponent(method);
      return store[id] ? new Response(store[id]) : new Response('no', { status: 404 });
    }
    if (method === 'getFile') {
      const { file_id } = JSON.parse(init.body);
      return store[file_id] ? json({ ok: true, result: { file_id, file_path: `documents/${file_id}` } }) : json({ ok: false, error_code: 400, description: 'Bad Request: file is too big' }, 400);
    }
    if (init.body instanceof FormData) {
      const no = refuse(method, init.body);
      api.uploads.push({ method, form: init.body, headers: init.headers });
      return no ?? json({ ok: true, result: { message_id: 900 + api.uploads.length } });
    }
    return fetchImpl(url, init);
  };
  return api;
}
const sizes = (id, n = 100) => [{ file_id: `${id}-small`, file_size: 10 }, { file_id: id, file_size: n }];

test('a photo, a document or a voice message comes with its caption; the hub reads the bytes when it asks', async () => {
  const api = fileApi({ ph1: JPG, d1: PDF, shot: PNG, v1: PDF });
  const { c, seen } = connector(api);
  await c.start();
  api.push([
    msg(1, { from: kada, chat: priv, photo: sizes('ph1'), caption: 'what is this?' }),
    msg(2, { from: kada, chat: priv, document: { file_id: 'd1', file_name: '季度/报告.pdf', mime_type: 'application/pdf', file_size: 14 } }),
    msg(3, { from: kada, chat: priv, document: { file_id: 'shot', file_name: 'shot.png', mime_type: 'image/png', file_size: 7 } }),
    msg(4, { from: kada, chat: priv, voice: { file_id: 'v1', mime_type: 'audio/ogg', file_size: 14 } }),
    msg(5, { from: kada, chat: priv, sticker: { file_id: 's1' } }),
  ]);
  await flush();
  assert.deepEqual(seen.messages.map((m) => m.text), ['what is this?\n[image]', '[file: 季度 报告.pdf]', '[image]', '[file: voice.ogg]'], 'a sticker is still nothing');
  assert.equal(api.downloads.length, 0, 'nothing is read before the hub asks');
  assert.deepEqual(await c.readImages(seen.messages[0]), [{ mediaType: 'image/jpeg', data: JPG }], 'the biggest size');
  assert.deepEqual(await c.readFiles(seen.messages[1]), [{ name: '季度 报告.pdf', data: PDF }]);
  assert.deepEqual(await c.readImages(seen.messages[2]), [{ mediaType: 'image/png', data: PNG, name: 'shot.png' }]);
  assert.equal(api.downloads[0], `http://fake.local/file/bot${TOKEN}/documents/ph1`);
  await c.stop();
});

test('a file too big for a bot says so in the words; one that cannot be read is left out, and the token stays out of the log', async () => {
  const api = fileApi({ ok: PNG });
  const { c, seen } = connector(api);
  await c.start();
  api.push([msg(1, { from: kada, chat: priv, document: { file_id: 'big', file_name: 'film.mov', mime_type: 'video/quicktime', file_size: 35 * 1024 * 1024 } })]);
  await flush();
  assert.equal(seen.messages[0].text, '[file: film.mov (not read: 35 MB, more than the 20 MB that can be read from here)]');
  assert.equal(seen.messages[0].files, undefined);
  assert.deepEqual(await c.readImages({ images: [{ key: 'gone' }, { key: 'ok' }] }), [{ mediaType: 'image/png', data: PNG }]);
  const { fetchImpl } = api;
  const broken = connector({ fetchImpl: async (url, init) => { if (init.method === 'GET') throw new Error(`connect failed: ${url}`); return fetchImpl(url, init); } });
  await broken.c.start();
  assert.deepEqual(await broken.c.readFiles({ files: [{ key: 'ok', name: 'a.txt' }] }), []);
  assert.match(broken.seen.logs.join(), /a file of a message was not read \(a\.txt: network error\)/);
  assert.equal(JSON.stringify([seen.logs, broken.seen.logs]).includes('AAHsecret'), false);
  await c.stop();
  await broken.c.stop();
});

test('an album is one message, in order with what follows it; stopping reports one still coming in', async () => {
  const api = fileApi();
  const { c, seen } = connector(api, { albumWait: 60 });
  await c.start();
  const item = (n, id, extra = {}) => msg(n, { from: kada, chat: group, media_group_id: id, photo: sizes(`p${n}`), ...extra });
  api.push([item(1, 'A', { caption: '@acme_team_bot compare', caption_entities: [{ type: 'mention', offset: 0, length: 14 }] }), item(2, 'A')]);
  await flush();
  api.push([item(3, 'A')]);
  await flush();
  assert.equal(seen.messages.length, 0, 'more may come');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(seen.messages.length, 1);
  assert.deepEqual([seen.messages[0].messageId, seen.messages[0].mentioned, seen.messages[0].text, seen.messages[0].images.map((x) => x.key)], ['10', true, 'compare\n[image]\n[image]\n[image]', ['p1', 'p2', 'p3']]);
  api.push([item(4, 'B'), msg(5, { from: kada, chat: group, text: 'and this' })]);
  await flush();
  assert.deepEqual(seen.messages.slice(1).map((m) => m.text), ['[image]', 'and this']);
  api.push([item(6, 'C')]);
  await flush();
  await c.stop();
  assert.equal(seen.messages.at(-1).messageId, '60');
});

test('a reply to a picture or a file brings it along, as the context of the message', async () => {
  const api = fileApi({ q1: JPG });
  const { c, seen } = connector(api);
  await c.start();
  const may = { id: 7, first_name: 'May/Ops' };
  api.push([
    msg(1, { from: kada, chat: priv, text: 'why?', reply_to_message: { message_id: 3, from: may, photo: sizes('q1'), caption: 'It broke' } }),
    msg(2, { from: kada, chat: priv, text: 'ok', reply_to_message: { message_id: 4, from: may, text: 'words only' } }),
  ]);
  await flush();
  assert.equal(seen.messages[0].text, 'why?');
  assert.deepEqual(seen.messages[0].context, [{ kind: 'quoted', who: 'May/Ops', text: 'It broke\n[image]' }]);
  assert.deepEqual(await c.readImages(seen.messages[0]), [{ mediaType: 'image/jpeg', data: JPG, name: 'in the quoted message, from May Ops' }]);
  assert.deepEqual([seen.messages[1].context, seen.messages[1].images], [undefined, undefined]);
  await c.stop();
});

test('sendFile: a picture as a photo, the rest as documents, in the topic and quoting; a refused photo goes as a document', async () => {
  let refuse = () => null;
  const api = fileApi({}, (...a) => refuse(...a));
  const { c, seen } = connector(api);
  await c.start();
  assert.deepEqual(await c.sendFile('-1001234', { name: 'chart.png', data: PNG }, { threadId: '77', replyTo: '10' }), { ids: ['901'] });
  await c.sendFile('42', { name: '报告.pdf', data: PDF });
  const [photo, doc] = api.uploads;
  assert.equal(photo.method, 'sendPhoto');
  assert.deepEqual([photo.form.get('chat_id'), photo.form.get('message_thread_id'), JSON.parse(photo.form.get('reply_parameters'))], ['-1001234', '77', { message_id: 10, allow_sending_without_reply: true }]);
  assert.deepEqual(new Uint8Array(await photo.form.get('photo').arrayBuffer()), PNG);
  assert.equal(photo.headers, undefined, 'the boundary is set by fetch');
  assert.deepEqual([doc.method, doc.form.get('document').name], ['sendDocument', '报告.pdf']);

  refuse = (method) => (method === 'sendPhoto' ? json({ ok: false, error_code: 400, description: 'Bad Request: PHOTO_INVALID_DIMENSIONS' }, 400) : null);
  await c.sendFile('42', { name: 'long.png', data: PNG });
  assert.deepEqual(api.uploads.slice(2).map((u) => u.method), ['sendPhoto', 'sendDocument']);
  refuse = (_m, form) => (form.get('message_thread_id') ? json({ ok: false, error_code: 400, description: 'Bad Request: message thread not found' }, 400) : null);
  await c.sendFile('-1001234', { name: 'a.txt', data: PDF }, { threadId: '78' });
  assert.equal(api.uploads.at(-1).form.get('message_thread_id'), null);
  let limited = true;
  refuse = () => (limited ? ((limited = false), json({ ok: false, error_code: 429, parameters: { retry_after: 3 } }, 429)) : null);
  const before = seen.sleeps.length;
  await c.sendFile('42', { name: 'a.txt', data: PDF });
  assert.deepEqual(seen.sleeps.slice(before), [3000]);
  await assert.rejects(c.sendFile('42', { name: 'none.txt', data: new Uint8Array(0) }), (e) => e.empty === true);
  await assert.rejects(c.sendFile('42', { name: 'huge.bin', data: new Uint8Array(FILE_LIMIT + 1) }), (e) => e.tooBig === true && e.limit === FILE_LIMIT);
  await c.stop();
});
