/**
 * WeChat transport for chat channels, over Tencent's iLink bot API with `fetch` only: a bot of the person's own
 * WeChat, connected by scanning a QR code, that only they can talk to.
 *
 * The protocol is the one of Tencent's `openclaw-weixin` plugin (MIT, https://github.com/Tencent/openclaw-weixin,
 * docs/protocol.md): `getupdates` is long-polled with a cursor, `sendmessage` answers with the `context_token`
 * of the person's last message. Both are kept in `memo`, so a restart neither loses nor repeats a message and can
 * still answer.
 *
 * What is WeChat's own about it:
 * - It takes about ten messages for each one the person writes (`REPLY_LIMIT`), and may refuse one when they have
 *   not written for long. It can also say a message went out and drop it: an answer without a `message_id`.
 *   Text it does not take waits (`held`) and goes out, put together, as soon as they write; `waiting()` counts it.
 * - `-14` ends the session: the official client waits an hour before it asks again, and so does this one.
 * - There are no names, no groups and nobody to pair: the bot is for the person who scanned the code (`owner`).
 *
 * The token goes to https hosts of weixin.qq.com only (`trustedBase`), also when the server names another host;
 * files come from and go to such hosts only. Files are encrypted with AES-128-ECB, a key for each.
 *
 * `apiBase` defaults to `BOTS_WEIXIN_API`, so a local stand-in of the API can be used for testing.
 *
 * @module @kadaliao/dsh-bots/lib/channels/weixin
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { redact, splitText } from '../channels.mjs';
import { UPLOAD_TIMEOUT_MS, download, mediaFields, mediaReaders, outgoing, sortMedia, withMarks } from './media.mjs';

export const kind = 'weixin';
/** WeChat takes 4000 characters; the rest is room for the note on the last message of a round. */
export const TEXT_LIMIT = 3800;
/** The biggest file a bot may send. */
export const FILE_LIMIT = 50 * 1024 * 1024;
/** Messages WeChat takes for each one the person writes. */
export const REPLY_LIMIT = 10;
/** What the one person it is for is called: WeChat tells no name. */
export const OWNER_NAME = 'Owner';

const DEFAULT_API = 'https://ilinkai.weixin.qq.com';
const DEFAULT_CDN = 'https://novac2c.cdn.weixin.qq.com/c2c';
/** The `openclaw-weixin` version whose protocol this speaks; the server reads the first three numbers. */
const PROTOCOL = '3.1.1';
const POLL_TIMEOUT_MS = 35_000;
const SESSION_PAUSE_MS = 3600_000;
const MAX_BACKOFF_MS = 60_000;
const SESSION_ENDED = -14;
/** Waits before a send is tried again when WeChat could not be reached. */
const RETRY_MS = [2000, 5000, 15_000];
/** The text kept for when the person writes again, in characters. */
const MAX_HELD = 40_000;
/** Message ids remembered, so one handed out twice is taken once. */
const RECENT = 100;
const TICKET_MS = 12 * 3600_000;
/** A code that ran out is replaced this many times. */
const MAX_CODES = 3;

const SESSION_TEXT = 'WeChat ended this connection (-14). It is tried again in an hour; to go on now, scan a new QR code.';

/** The host the token may go to: https on weixin.qq.com or below it. Returns its origin, or ''. */
export function trustedBase(url) {
  try {
    const u = new URL(String(url ?? '').includes('://') ? url : `https://${url}`);
    const ok = u.protocol === 'https:' && !u.username && !u.password && !u.port && (u.hostname === 'weixin.qq.com' || u.hostname.endsWith('.weixin.qq.com'));
    return ok ? u.origin : '';
  } catch {
    return '';
  }
}

/** JSON whose ids are uint64: they are read as text, a number would lose their last digits. */
export const parseIds = (s) => JSON.parse(String(s).replace(/"((?:message|svr|msg)_id)"\s*:\s*(\d+)/g, '"$1":"$2"'));

const clientVersion = (v) => {
  const [a, b, c] = v.split('.').map(Number);
  return String((a << 16) | (b << 8) | c);
};
const appHeaders = { 'iLink-App-Id': 'bot', 'iLink-App-ClientVersion': clientVersion(PROTOCOL) };
const postHeaders = (token) => ({
  'content-type': 'application/json',
  AuthorizationType: 'ilink_bot_token',
  'X-WECHAT-UIN': Buffer.from(String(randomBytes(4).readUInt32BE(0))).toString('base64'),
  ...appHeaders,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

/** An AES key as messages carry it: hex, or base64 of the 16 bytes or of their hex. */
function aesKey(s, hex) {
  if (hex) return Buffer.from(s, 'hex');
  const b = Buffer.from(s, 'base64');
  return b.length === 16 ? b : Buffer.from(b.toString('latin1'), 'hex');
}

const sleeper = (ms, signal) =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });

/** What went wrong with a request, without its address: that carries the QR code's key. */
const whyOf = (error, signal) =>
  error?.name === 'TimeoutError' || signal?.reason?.name === 'TimeoutError' ? 'timed out' : error?.cause?.code ?? error?.cause?.message ?? error?.message ?? 'network error';

// --- connecting with a QR code ------------------------------------------------------

const OTHER_SERVER = { step: 'failed', why: 'server', detail: 'WeChat named a server outside weixin.qq.com; nothing was sent there.' };

/**
 * One try at connecting: shows a code (`state().qr`, what to draw), follows it, and hands the credentials to
 * `onDone({token, baseUrl, botId, userId})` once the person agreed on their phone.
 *
 * `state().step`: `starting`, `scan` (waiting for the scan), `scanned` (waiting for the yes on the phone), `code`
 * (the phone shows a number to type here: `verify(n)`; `wrong` when the last one did not fit), `done`, `failed`
 * (`detail`, and `why` for the page to word: `network`, `expired`, `code`, `server`, `bound`), `stopped`.
 */
export function createLogin({ onDone, fetchImpl = globalThis.fetch, apiBase = process.env.BOTS_WEIXIN_API, sleep = sleeper, log = () => {}, pollMs = POLL_TIMEOUT_MS } = {}) {
  const home = String(apiBase || DEFAULT_API).replace(/\/+$/, '');
  const halt = new AbortController();
  let st = { step: 'starting' };
  let typed = '';
  const set = (next) => {
    if (!halt.signal.aborted) st = next;
  };

  async function newCode() {
    const signal = AbortSignal.any([halt.signal, AbortSignal.timeout(20_000)]);
    let json;
    try {
      const res = await fetchImpl(`${home}/ilink/bot/get_bot_qrcode?bot_type=3`, { method: 'POST', redirect: 'error', headers: postHeaders(), body: JSON.stringify({ local_token_list: [] }), signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      json = parseIds(await res.text());
    } catch (error) {
      throw Object.assign(new Error(`could not get a QR code from WeChat (${whyOf(error, signal)})`), { why: 'network' });
    }
    if (!json?.qrcode || !json?.qrcode_img_content) throw new Error(`WeChat gave no QR code${json?.errmsg ? ` (${json.errmsg})` : ''}`);
    return { key: String(json.qrcode), qr: String(json.qrcode_img_content) };
  }

  async function run() {
    let base = home;
    let code = await newCode();
    let codes = 1;
    set({ step: 'scan', qr: code.qr });
    while (!halt.signal.aborted) {
      const sent = typed;
      const signal = AbortSignal.any([halt.signal, AbortSignal.timeout(pollMs + 5000)]);
      let r = { status: 'wait' };
      const began = Date.now();
      try {
        const q = `qrcode=${encodeURIComponent(code.key)}${sent ? `&verify_code=${encodeURIComponent(sent)}` : ''}`;
        const res = await fetchImpl(`${base}/ilink/bot/get_qrcode_status?${q}`, { redirect: 'error', headers: appHeaders, signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        r = parseIds(await res.text());
      } catch (error) {
        if (halt.signal.aborted) return;
        log(`weixin: asking about the QR code: ${whyOf(error, signal)}`);
      }
      if (halt.signal.aborted) return;
      const status = String(r?.status ?? 'wait');
      if (status === 'confirmed') {
        const baseUrl = apiBase ? home : trustedBase(r.baseurl || home);
        if (!baseUrl) return set(OTHER_SERVER);
        if (!r.bot_token || !r.ilink_user_id) return set({ step: 'failed', detail: 'WeChat confirmed the scan but gave no token.' });
        await onDone?.({ token: String(r.bot_token), baseUrl, botId: String(r.ilink_bot_id ?? ''), userId: String(r.ilink_user_id) });
        return set({ step: 'done' });
      }
      if (status.includes('need_verifycode')) {
        // The number typed for the last question did not fit when it is asked for again.
        if (typed === sent) typed = '';
        set({ step: 'code', ...(sent ? { wrong: true } : {}) });
        while (!typed && !halt.signal.aborted) await sleep(300, halt.signal);
        continue;
      }
      if (status === 'scaned') {
        typed = '';
        set({ step: 'scanned' });
      } else if (status === 'expired' || status === 'verify_code_blocked') {
        typed = '';
        if (codes >= MAX_CODES) return set(status === 'expired' ? { step: 'failed', why: 'expired', detail: 'The QR code ran out. Start again when your phone is at hand.' } : { step: 'failed', why: 'code', detail: 'The number was wrong too often. Start again.' });
        code = await newCode();
        codes += 1;
        base = home;
        set({ step: 'scan', qr: code.qr });
      } else if (status === 'scaned_but_redirect') {
        const next = apiBase ? home : trustedBase(r.redirect_host);
        if (!next) return set(OTHER_SERVER);
        base = next;
      } else if (status === 'binded_redirect') return set({ step: 'failed', why: 'bound', detail: 'WeChat says this bot is connected already.' });
      // The server holds the question; should it answer at once, do not hammer it.
      if (Date.now() - began < 1000) await sleep(1000, halt.signal);
    }
  }

  void run().catch((error) => set({ step: 'failed', ...(error?.why ? { why: error.why } : {}), detail: error?.message ?? String(error) }));
  return {
    state: () => ({ ...st }),
    /** The number the phone shows. */
    verify(n) {
      const d = String(n ?? '').trim();
      if (st.step !== 'code' || !/^\d{1,12}$/.test(d)) return false;
      typed = d;
      return true;
    },
    stop() {
      if (st.step !== 'done' && st.step !== 'failed') st = { step: 'stopped' };
      halt.abort();
    },
  };
}

// --- the connector -------------------------------------------------------------------

/** The last message WeChat takes before the person writes again says so. */
const lastNote = (text) =>
  /[一-鿿]/.test(text)
    ? `（你每发一句，微信最多让我回 ${REPLY_LIMIT} 条，这是最后一条。回我一句，我接着发。）`
    : `(WeChat lets me send ${REPLY_LIMIT} messages for each one of yours, and this is the last. Write me anything and I go on.)`;
const lostNote = (n) => `（还有 ${n} 条较早的消息没能留下，请到 Bots 面板里看。 / ${n} earlier messages were not kept; see the Bots panel.）`;

/**
 * @param {{
 *   token: string,
 *   values?: {baseUrl?: string, botId?: string, userId?: string},  // what `createLogin` handed over
 *   onMessage: (msg: object) => void,
 *   onStatus?: (s: {state: 'connecting'|'connected'|'error'|'stopped', detail?: string, hint?: string, fatal?: boolean}) => void,
 *   memo?: {read: () => object, write: (m: object) => void},
 *   version?: string,                                      // of this plugin
 *   fetchImpl?: typeof fetch, apiBase?: string, log?: (line: string) => void, now?: () => number,
 *   sleep?: (ms: number, signal: AbortSignal) => Promise<void>,
 * }} opts
 */
export function createConnector(opts) {
  const secret = String(opts?.token ?? '').trim();
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const standIn = String(opts?.apiBase || process.env.BOTS_WEIXIN_API || '').replace(/\/+$/, '');
  const base = standIn || trustedBase(opts?.values?.baseUrl || DEFAULT_API);
  const cdn = standIn ? `${standIn}/c2c` : DEFAULT_CDN;
  const owner = String(opts?.values?.userId ?? '').trim();
  const now = opts?.now ?? Date.now;
  const sleep = opts?.sleep ?? sleeper;
  const halt = new AbortController();
  const baseInfo = { channel_version: `${PROTOCOL}/dsh-bots-${opts?.version ?? '0'}`, bot_agent: `dsh-bots/${opts?.version ?? '0'}` };
  const clean = (s) => redact(String(s ?? ''), [secret]);
  const log = (line) => {
    try {
      opts?.log?.(clean(line));
    } catch {
      // Logging is a convenience.
    }
  };
  let state = 'stopped';
  const status = (s) => {
    state = s.state;
    try {
      opts?.onStatus?.({ ...s, ...(s.detail ? { detail: clean(s.detail) } : {}) });
    } catch {
      // The listener's problem.
    }
  };

  /**
   * Kept across restarts: `cursor`, the `recent` message ids, the `context` an answer needs, how many were `sent`
   * since the person wrote, `shut` (WeChat takes no more until they do), the texts `held` back for then, how many
   * were `lost` because too much was held, and `ids`: whether this server tells the ids of what it delivers.
   */
  const login = createHash('sha256').update(secret).digest('hex').slice(0, 16);
  const before = opts?.memo?.read?.() ?? {};
  const kept = {
    login,
    cursor: '',
    recent: [],
    context: '',
    sent: 0,
    shut: false,
    ids: false,
    held: [],
    lost: 0,
    // A new scan is a new session: what waited for the same person still goes out.
    ...(before.login === login ? before : before.owner === owner ? { held: before.held ?? [], lost: before.lost ?? 0 } : {}),
    owner,
  };
  const keep = () => opts?.memo?.write?.({ ...kept });

  let stopped = false;
  let stopping = null;
  let loop = null;

  /** One API call. Throws with `code` (`ret`, `errcode` or the HTTP status) and `passing` when trying again may help. */
  async function call(method, body, timeoutMs = 20_000, own = halt.signal) {
    const signal = AbortSignal.any([own, AbortSignal.timeout(timeoutMs)]);
    let res;
    let text;
    try {
      res = await fetchImpl(`${base}/ilink/bot/${method}`, { method: 'POST', redirect: 'error', headers: postHeaders(secret), body: JSON.stringify({ ...body, base_info: baseInfo }), signal });
      text = await res.text();
    } catch (error) {
      const why = whyOf(error, signal);
      throw Object.assign(new Error(clean(`could not reach WeChat (${method}: ${why})`)), { passing: true, timedOut: why === 'timed out' });
    }
    let json = null;
    try {
      json = text ? parseIds(text) : {};
    } catch {
      json = null;
    }
    const code = res.ok ? Number(json?.ret || json?.errcode || 0) : res.status;
    if (!res.ok || !json || code) {
      throw Object.assign(new Error(clean(`WeChat ${method}: ${json?.errmsg || (res.ok ? `error ${code}` : `HTTP ${res.status}`)}`)), { code, passing: !res.ok && (res.status >= 500 || res.status === 429) });
    }
    return json;
  }

  /** `run`, tried again while the error passes. */
  async function patient(run) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        if (!error.passing || stopped || attempt >= RETRY_MS.length) throw error;
        await sleep(RETRY_MS[attempt], halt.signal);
      }
    }
  }

  /** One message with one item; its id. The same `client_id` on every try, so a repeated one is the same message. */
  async function post(item) {
    const msg = {
      from_user_id: '',
      to_user_id: owner,
      client_id: `dsh-bots-${randomUUID()}`,
      message_type: 2,
      message_state: 2,
      ...(kept.context ? { context_token: kept.context } : {}),
      item_list: [item],
    };
    const r = await patient(() => call('sendmessage', { msg }));
    kept.sent += 1;
    if (r.message_id) kept.ids = true;
    keep();
    // A server that tells ids and gives none this time dropped the message.
    if (!r.message_id && kept.ids) throw Object.assign(new Error('WeChat took the message and did not deliver it'), { code: 'dropped' });
    endTyping();
    return r.message_id ? [String(r.message_id)] : [];
  }

  /** Whether WeChat takes nothing more until the person writes. */
  const closed = () => kept.shut || kept.sent >= REPLY_LIMIT;
  function hold(text) {
    kept.held.push(text);
    while (kept.held.length > 1 && kept.held.reduce((n, x) => n + x.length, 0) > MAX_HELD) {
      kept.held.shift();
      kept.lost += 1;
    }
    keep();
  }
  /** Send what waits and then `text`, as few messages as it takes; what WeChat does not take waits (again). */
  async function deliver(text = '') {
    const ids = [];
    if (closed()) {
      if (text) hold(text);
      return ids;
    }
    const all = [...(kept.lost ? [lostNote(kept.lost)] : []), ...kept.held, ...(text ? [text] : [])];
    if (!all.length) return ids;
    const parts = splitText(all.join('\n\n'), TEXT_LIMIT);
    kept.held = [];
    kept.lost = 0;
    while (parts.length && !closed()) {
      const last = kept.sent === REPLY_LIMIT - 1;
      try {
        ids.push(...(await post({ type: 1, text_item: { text: last ? `${parts[0]}\n\n${lastNote(parts[0])}` : parts[0] } })));
        parts.shift();
      } catch (error) {
        log(`weixin: ${error.message}; ${parts.length} part${parts.length === 1 ? '' : 's'} wait until the person writes`);
        // An outage ends by itself (`poll` sends then); anything else, only a message of theirs ends.
        if (!error.passing) kept.shut = true;
        break;
      }
    }
    kept.held = [...parts, ...kept.held];
    keep();
    return ids;
  }
  /** One send at a time, in the order they were asked for. */
  let tail = Promise.resolve();
  const inOrder = (job) => {
    const run = tail.then(job);
    tail = run.catch(() => {});
    return run;
  };
  const flush = () => inOrder(() => (stopped ? [] : deliver())).catch((error) => log(`weixin: ${error.message}`));

  // --- what comes in ---

  /** The address of a file on WeChat's file server, or '' when it names another one. */
  const fileUrl = (media) => {
    const url = String(media?.full_url ?? '') || (media?.encrypt_query_param ? `${cdn}/download?encrypted_query_param=${encodeURIComponent(media.encrypt_query_param)}` : '');
    return url && ((standIn && url.startsWith(`${standIn}/`)) || trustedBase(url)) ? url : '';
  };
  function mediaOf(items) {
    const list = [];
    for (const x of items) {
      const type = Number(x?.type);
      const add = (it, extra) => {
        const key = { url: fileUrl(it?.media), aes: String(it?.aeskey || it?.media?.aes_key || ''), hex: Boolean(it?.aeskey) };
        // Only a picture may come without a key, as it is.
        const why = !key.url ? 'not read: WeChat gave no address for it' : !key.aes && type !== 2 ? 'not read: WeChat gave no key for it' : '';
        list.push({ key, ...extra, ...(why ? { why } : {}) });
      };
      if (type === 2) add(x.image_item, { type: 'image/jpeg' });
      else if (type === 3 && !String(x.voice_item?.text ?? '').trim()) add(x.voice_item, { name: 'voice.silk', type: 'audio/silk' });
      else if (type === 4) add(x.file_item, { name: x.file_item?.file_name || 'file', type: '', size: Number(x.file_item?.len) || undefined });
      else if (type === 5) add(x.video_item, { name: 'video.mp4', type: 'video/mp4', size: Number(x.video_item?.video_size) || undefined });
    }
    return sortMedia(list);
  }
  /** The words of items: text, and what WeChat heard in a voice message. */
  const wordsOf = (items) =>
    items
      .map((x) => (Number(x?.type) === 1 ? x.text_item?.text : Number(x?.type) === 3 ? x.voice_item?.text : ''))
      .filter((x) => typeof x === 'string' && x.trim())
      .join('\n')
      .trim();

  /** A message of the person as a channel message, or null when it is none. */
  function toMessage(m) {
    const items = Array.isArray(m?.item_list) ? m.item_list : [];
    const media = mediaOf(items);
    const text = withMarks(wordsOf(items), media.marks);
    if (!text) return null;
    const ref = items.find((x) => x?.ref_msg)?.ref_msg;
    const quotedItems = ref?.message_item ? [ref.message_item] : [];
    const quotedText = ref?.partial_text?.start && ref.partial_text.start === ref.partial_text.end ? ref.partial_text.start : wordsOf(quotedItems) || String(ref?.title ?? '');
    const quoted = ref ? { who: '', text: quotedText, media: mediaOf(quotedItems) } : null;
    const fields = mediaFields(media, quoted);
    if (quotedText.trim() && !fields.context) fields.context = [{ kind: 'quoted', who: quoted.who, text: quotedText.trim().slice(0, 2000) }];
    const id = String(m.message_id ?? '');
    return {
      chatId: owner,
      messageId: id,
      // The ids are not said to rise, which is what the hub would go by; `recent` tells a repeated message.
      order: `weixin-${id}`,
      userId: owner,
      userName: OWNER_NAME,
      text,
      isDirect: true,
      mentioned: true,
      ...(ref?.svr_id || ref?.message_item?.msg_id ? { repliedTo: String(ref.svr_id || ref.message_item.msg_id) } : {}),
      ...fields,
    };
  }

  /** The bytes behind a media reference, decrypted. */
  async function getBytes(x, o) {
    if (stopped) throw new Error('the connector was stopped');
    const { url, aes, hex } = x.key;
    const { data } = await download(fetchImpl, url, { ...o, max: o.max + 16, signal: halt.signal });
    if (!aes) return data;
    try {
      const decipher = createDecipheriv('aes-128-ecb', aesKey(aes, hex), null);
      return new Uint8Array(Buffer.concat([decipher.update(data), decipher.final()]));
    } catch {
      throw new Error('it could not be decrypted');
    }
  }
  const readers = mediaReaders({ kind: 'weixin', get: getBytes, log });

  async function poll() {
    let failures = 0;
    let timeout = POLL_TIMEOUT_MS;
    while (!stopped) {
      let r;
      try {
        r = await call('getupdates', { get_updates_buf: kept.cursor }, timeout + 10_000);
      } catch (error) {
        if (stopped) break;
        // No news within the time is no failure, as long as it does not happen again at once.
        if (error.timedOut && failures === 0) {
          failures = 1;
          continue;
        }
        if (error.code === SESSION_ENDED) {
          status({ state: 'error', detail: SESSION_TEXT, hint: 'scan' });
          log(`${error.message}; asking again in an hour`);
          await sleep(SESSION_PAUSE_MS, halt.signal);
          continue;
        }
        failures += 1;
        const ms = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(failures, 6));
        // One dropped poll is a blip (reconnecting); more in a row is an outage worth showing.
        status({ state: failures === 1 ? 'connecting' : 'error', detail: `${error.message}; retrying in ${Math.round(ms / 1000)} s` });
        log(error.message);
        await sleep(ms, halt.signal);
        continue;
      }
      if (stopped) break;
      const back = state !== 'connected';
      if (back) status({ state: 'connected' });
      failures = 0;
      if (Number(r.longpolling_timeout_ms) > 0) timeout = Math.min(120_000, Number(r.longpolling_timeout_ms));
      const news = [];
      for (const m of Array.isArray(r.msgs) ? r.msgs : []) {
        // Only the person who scanned the code is listened to, in their private chat with the bot.
        if (Number(m?.message_type) !== 1 || m.group_id || String(m.from_user_id ?? '') !== owner) continue;
        const id = String(m.message_id ?? '');
        if (id && kept.recent.includes(id)) continue;
        if (id) kept.recent = [...kept.recent, id].slice(-RECENT);
        if (m.context_token) kept.context = String(m.context_token);
        kept.sent = 0;
        kept.shut = false;
        const msg = toMessage(m);
        if (msg) news.push(msg);
      }
      if (r.get_updates_buf) kept.cursor = String(r.get_updates_buf);
      if (r.get_updates_buf || news.length) keep();
      if (kept.held.length && !closed()) void flush();
      for (const msg of news) {
        try {
          opts.onMessage(msg);
        } catch (error) {
          log(`weixin: a message handler failed: ${error?.message ?? error}`);
        }
      }
    }
  }

  // --- "typing…" ---

  let ticket = { value: '', until: 0 };
  let typingSince = 0;
  const setTyping = (on) => call('sendtyping', { ilink_user_id: owner, typing_ticket: ticket.value, status: on ? 1 : 2 }, 10_000);
  function endTyping() {
    if (!typingSince || !ticket.value) return;
    typingSince = 0;
    void setTyping(false).catch(() => {});
  }

  /** Encrypt and upload a file to WeChat's file server: what a message needs to point at it. */
  async function upload(data, mediaType) {
    const key = randomBytes(16);
    const filekey = randomBytes(16).toString('hex');
    const cipher = createCipheriv('aes-128-ecb', key, null);
    const sealed = Buffer.concat([cipher.update(data), cipher.final()]);
    const at = await patient(() =>
      call('getuploadurl', {
        filekey,
        media_type: mediaType,
        to_user_id: owner,
        rawsize: data.length,
        rawfilemd5: createHash('md5').update(data).digest('hex'),
        filesize: sealed.length,
        no_need_thumb: true,
        aeskey: key.toString('hex'),
      }),
    );
    const url = String(at.upload_full_url ?? '').trim() || (at.upload_param ? `${cdn}/upload?encrypted_query_param=${encodeURIComponent(at.upload_param)}&filekey=${filekey}` : '');
    if (!url || !((standIn && url.startsWith(`${standIn}/`)) || trustedBase(url))) throw new Error('WeChat gave no address to upload the file to');
    const param = await patient(async () => {
      const signal = AbortSignal.any([halt.signal, AbortSignal.timeout(UPLOAD_TIMEOUT_MS)]);
      let res;
      try {
        res = await fetchImpl(url, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/octet-stream' }, body: sealed, signal });
        await res.arrayBuffer();
      } catch (error) {
        throw Object.assign(new Error(`could not upload to WeChat (${whyOf(error, signal)})`), { passing: true });
      }
      const got = res.headers.get('x-encrypted-param');
      if (res.status !== 200 || !got) throw Object.assign(new Error(`WeChat did not take the file (HTTP ${res.status})`), { code: res.status, passing: !(res.status >= 400 && res.status < 500) });
      return got;
    });
    return { media: { encrypt_query_param: param, aes_key: Buffer.from(key.toString('hex')).toString('base64'), encrypt_type: 1 }, sealed: sealed.length };
  }

  return {
    /** Say hello to the server, then poll in the background. `owner` is the one person this bot is for. */
    async start() {
      if (stopped) throw new Error('the connector was stopped');
      const fail = (detail) => {
        status({ state: 'error', detail, hint: 'scan', fatal: true });
        throw Object.assign(new Error(detail), { fatal: true });
      };
      if (!secret || !owner) fail('WeChat is not connected yet: scan the QR code.');
      if (!base) fail('The stored WeChat server is not on weixin.qq.com: scan the QR code again.');
      status({ state: 'connecting' });
      // Only a courtesy; what is wrong shows with the first poll.
      await call('msg/notifystart', {}, 10_000).catch((error) => log(error.message));
      if (stopped) throw new Error('the connector was stopped');
      status({ state: 'connected' });
      loop = poll().catch((error) => {
        if (!stopped) {
          status({ state: 'error', detail: error?.message ?? String(error) });
          log(`weixin: polling ended: ${error?.message ?? error}`);
        }
      });
      return { id: String(opts?.values?.botId ?? ''), username: '', name: 'WeChat', owner: { id: owner, name: OWNER_NAME } };
    },

    /** Stop polling; idempotent, nothing reconnects afterwards. */
    stop() {
      if (stopping) return stopping;
      stopped = true;
      halt.abort();
      stopping = Promise.resolve(loop)
        .catch(() => {})
        .then(() => (secret && base ? call('msg/notifystop', {}, 3000, new AbortController().signal).catch(() => {}) : undefined))
        .then(() => status({ state: 'stopped' }));
      return stopping;
    },

    /**
     * Send plain text. What WeChat does not take now (its limit, a dropped message, no message of theirs for too
     * long) is not lost: it goes out, put together, as soon as they write.
     */
    async send(chatId, text) {
      if (String(chatId) !== owner) throw new Error('this WeChat bot only reaches the person who connected it');
      return { ids: await inOrder(() => deliver(String(text ?? '').trim())) };
    },

    /** Send one file: a picture as a picture, an MP4 as a video, anything else as a file. */
    async sendFile(chatId, file) {
      if (String(chatId) !== owner) throw new Error('this WeChat bot only reaches the person who connected it');
      const { name, data, mediaType } = outgoing(file, FILE_LIMIT);
      return inOrder(async () => {
        if (kept.held.length) await deliver();
        // The last message of a round is for words: they say how to go on.
        if (kept.held.length || kept.shut || kept.sent >= REPLY_LIMIT - 1) throw Object.assign(new Error('WeChat takes no more until the person writes'), { waiting: true });
        const video = /\.mp4$/i.test(name) && Buffer.from(data.subarray(4, 8)).toString('latin1') === 'ftyp';
        const { media, sealed } = await upload(data, mediaType ? 1 : video ? 2 : 3);
        return {
          ids: await post(
            mediaType
              ? { type: 2, image_item: { media, mid_size: sealed } }
              : video
                ? { type: 5, video_item: { media, video_size: sealed } }
                : { type: 4, file_item: { media, file_name: name, len: String(data.length) } },
          ),
        };
      });
    },

    /** How many texts wait until the person writes. */
    waiting: () => kept.held.length + (kept.lost ? 1 : 0),

    /** The images, and files, of a message it reported. */
    ...readers,

    /** "typing…" in the chat; it ends with the next message sent. */
    async typing() {
      if (!ticket.value || now() > ticket.until) {
        const r = await call('getconfig', { ilink_user_id: owner, ...(kept.context ? { context_token: kept.context } : {}) }, 10_000);
        ticket = { value: String(r.typing_ticket ?? ''), until: now() + TICKET_MS };
      }
      if (!ticket.value) return;
      typingSince = now();
      await setTyping(true);
    },
  };
}
