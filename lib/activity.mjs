/**
 * What a bot is doing right now, for the panel's live status: per Session (a
 * bot's home, a task's), from its `session/event`s. The tool being run with a
 * short summary of its arguments (a command's first line, a file's name, a
 * search's words, the bot work goes to, what a program says it does and the
 * calls it makes), "thinking" between steps, what the bot last said it is doing,
 * the step count, and when the turn and the current step began. Tool results and
 * the model's reasoning are never read; summaries and remarks are clipped and
 * scrubbed of anything that looks like a secret.
 *
 * @module @kadaliao/dsh-bots/lib/activity
 */

import { redact, toPlainText } from './channels.mjs';
import { isNoReply, textOf } from './prompt.mjs';

/** The longest summary of a tool's arguments. */
export const DETAIL_MAX = 80;

/** The longest remark kept of what a bot says as it works. */
export const NOTE_MAX = 160;

/** The most step entries kept in memory per active Session turn. */
export const MAX_STEPS = 100;

/** A call's arguments as an object: Harness's raw JSON string, or an object already. */
export function argsOf(raw) {
  if (raw && typeof raw === 'object') return raw;
  try {
    const v = JSON.parse(String(raw ?? ''));
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/**
 * Text bound for the page with secrets taken out: the channel tokens it knows (`secrets`), the
 * shapes of common keys and tokens, and the value of anything named like a key, token, secret or
 * password (`API_KEY=…`, `--token …`, `Authorization: Bearer …`).
 */
export function scrub(text, secrets = []) {
  return redact(String(text ?? ''), secrets)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 <redacted>')
    // `NAME=value`, `name: value`, or a flag and its value (`--token abc`); a plain word before a space is no name.
    .replace(/(^|[\s"'`;&|(,{])(-{0,2}[A-Za-z0-9_.-]*?(?:key|token|secret|passw(?:or)?d|pwd|credentials?|auth(?:orization)?)["']?)(\s*[=:]\s*|\s+)("[^"]*"|'[^']*'|[^\s"'`;&|),}]+)/gi, (all, pre, name, sep, value) =>
      value === '<redacted>' || (!/[=:]/.test(sep) && !name.startsWith('-')) ? all : `${pre}${name}${sep}<redacted>`,
    )
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g, '<redacted>')
    .replace(/\b(?:gh[pousr]|github_pat|glpat|xox[abprs])[_-][A-Za-z0-9_-]{10,}/g, '<redacted>')
    .replace(/\bAKIA[0-9A-Z]{12,}\b/g, '<redacted>')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '<redacted>')
    .replace(/(\/\/[^/\s:@]+:)[^@\s/]+@/g, '$1<redacted>@');
}

/** `text` on one line, at most `max` characters (an ellipsis marks a cut). */
export function clipLine(text, max = DETAIL_MAX) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return [...s].length > max ? `${[...s].slice(0, max - 1).join('').trimEnd()}…` : s;
}

/**
 * What a bot says beside its tool calls ("Now the tests."), as one line for the page, or '' when it
 * says nothing (or only the no-reply marker). Markdown marks go before the second scrub: a key in
 * backticks does not read as a value until they are out.
 */
export function remarkOf(text, secrets = []) {
  if (isNoReply(text)) return '';
  const plain = toPlainText(scrub(text, secrets).replace(/!?\[([^\]\n]+)\]\([^)\n]*\)/g, '$1')).replace(/`/g, '');
  return clipLine(scrub(plain, secrets), NOTE_MAX);
}

const first = (args, keys) => {
  for (const k of keys) {
    const v = args?.[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
};
const baseName = (path) => String(path).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(path);
const firstLine = (text) => (String(text).split('\n').find((l) => l.trim() !== '') ?? '').trim();
function hostPath(url) {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return String(url);
  }
}

/** Tool names (or their last `__` part, for an MCP tool) by what the panel says they do. */
const SHELL = new Set(['bash', 'pwsh', 'shell', 'sh', 'terminal', 'exec', 'run_command', 'execute_command']);
const READ = new Set(['read', 'read_file', 'read_image', 'view', 'open_file', 'cat']);
const EDIT = new Set(['edit', 'str_replace', 'str_replace_editor', 'str_replace_based_edit_tool', 'multi_edit', 'multiedit', 'apply_patch', 'patch', 'notebook_edit']);
const WRITE = new Set(['write', 'write_file', 'create_file']);
const FIND = new Set(['grep', 'glob', 'ls', 'find', 'search_files', 'list_files', 'list_directory', 'ripgrep']);
const SEARCH = new Set(['web_search', 'search', 'websearch', 'tavily_search', 'exa_search', 'brave_search', 'google_search']);
const FETCH = new Set(['web_fetch', 'fetch', 'webfetch', 'browse', 'open_url']);
/** Harness's programs that call tools (`run_code`, `cua_run_code`): the model describes each one, for people to read. */
const PROGRAM = /(^|_)run_code$/;

/** What a tool is, by its name: 'shell', 'read', 'edit', 'write', 'find', 'search', 'fetch', or ''. */
export function toolKind(name) {
  const short = String(name ?? '').toLowerCase().split('__').pop();
  return [['shell', SHELL], ['read', READ], ['edit', EDIT], ['write', WRITE], ['find', FIND], ['search', SEARCH], ['fetch', FETCH]].find(([, set]) => set.has(short))?.[0] ?? '';
}

/**
 * A tool call as the panel shows it: `{tool, detail}`, `tool` the call's name (clipped) and
 * `detail` a short summary of what it works on, when the tool is one the panel knows and the
 * summary tells something: a command's first line, a file's name, a search's words, a page's host
 * and path, the bot work is handed to, a skill's name, a program's own description. Other tools get
 * no detail (their arguments may hold anything). `handleOf(ref)` turns a `to` into the bot's @handle when it can.
 * @param {string} name
 * @param {object|string} rawArgs
 * @param {{secrets?: string[], handleOf?: (ref: string) => string}} [opts]
 * @returns {{tool: string, detail?: string}}
 */
export function summarizeCall(name, rawArgs, opts = {}) {
  const tool = clipLine(String(name ?? 'tool'), 60) || 'tool';
  const args = argsOf(rawArgs);
  const short = tool.toLowerCase().split('__').pop();
  let detail = '';
  if (SHELL.has(short)) detail = firstLine(first(args, ['command', 'cmd', 'script', 'commands']));
  else if (READ.has(short) || EDIT.has(short) || WRITE.has(short)) detail = baseName(first(args, ['path', 'file_path', 'filePath', 'file', 'filename', 'notebook_path', 'target']));
  else if (FIND.has(short)) detail = first(args, ['pattern', 'query', 'glob', 'path', 'dir', 'directory']);
  else if (SEARCH.has(short)) detail = first(args, ['query', 'q', 'search', 'keywords']) || (Array.isArray(args.queries) ? args.queries.filter((q) => typeof q === 'string').join(' · ') : '');
  else if (FETCH.has(short)) detail = hostPath(first(args, ['url', 'uri', 'href']));
  else if (PROGRAM.test(short)) detail = first(args, ['description']);
  else if (short === 'bot_send_message') {
    const to = first(args, ['to']);
    if (to) detail = opts.handleOf?.(to) || (to.startsWith('@') ? to : `@${to}`);
    else if (first(args, ['ticket'])) detail = `#${first(args, ['ticket']).replace(/^(?:ticket|task)\//, '')}`;
  } else if (short === 'skill' || short === 'load_skill') detail = first(args, ['name', 'skill']);
  else if (short === 'bots_memory_search' || short === 'memory_search') detail = first(args, ['query', 'q']);
  else if (short === 'bot_recall') detail = first(args, ['ref']);
  else if (short === 'subagent' || short === 'task' || short === 'agent') detail = first(args, ['description', 'title', 'name']);
  detail = clipLine(scrub(detail, opts.secrets ?? []));
  return detail ? { tool, detail } : { tool };
}

/**
 * Activity per Session, fed with its `session/event`s (`note`) and an idle Agent (`clear`).
 * `get(sessionId)` is `{kind: 'thinking'|'tool'|'writing', tool?, detail?, note?, startedAt, stepAt, steps}`
 * while a turn runs, else undefined: `note` what the bot last said it is doing, `startedAt` the turn's
 * start, `stepAt` the current activity's, `steps` the model calls so far in the turn.
 * `trace(sessionId)` adds the bounded list of observable steps in the current turn (`items`, with
 * `startedAt` and `endedAt` once finished, plus `truncated` and `dropped` when older entries were
 * evicted); cleared as soon as the turn ends or the Agent goes idle. A remark is an entry of its own
 * (`kind: 'note'`) ahead of the calls it came with, and a call made by a program names it (`parent`).
 * @param {{now?: () => number, secrets?: () => string[], handleOf?: (ref: string) => string, maxSteps?: number}} [opts]
 */
export function createActivity(opts = {}) {
  const now = opts.now ?? Date.now;
  const maxSteps = Math.max(1, Math.floor(Number(opts.maxSteps) || MAX_STEPS));
  /** sessionId → {kind, tool?, detail?, note?, startedAt, stepAt, steps, sawStep, calls, seenCalls, entries, activePhase, seq, dropped} */
  const live = new Map();
  const summarize = (name, args) => summarizeCall(name, args, { secrets: opts.secrets?.() ?? [], handleOf: opts.handleOf });
  const fresh = (at) => ({
    kind: 'thinking',
    startedAt: at,
    stepAt: at,
    steps: 0,
    sawStep: false,
    calls: new Map(),
    seenCalls: new Map(),
    entries: [],
    activePhase: null,
    seq: 0,
    dropped: 0,
  });
  /** The Session's record, begun now when a turn was already under way before this process heard of it. */
  const ensure = (sessionId, at) => live.get(sessionId) ?? live.set(sessionId, fresh(at)).get(sessionId);
  /** Add one step entry (last, or at `index`) while keeping the list within `maxSteps` (evicting the oldest completed entry first). */
  const pushEntry = (rec, entry, index = rec.entries.length) => {
    rec.entries.splice(index, 0, entry);
    while (rec.entries.length > maxSteps) {
      const doneIdx = rec.entries.findIndex((e) => e.endedAt !== undefined);
      rec.entries.splice(doneIdx >= 0 ? doneIdx : 0, 1);
      rec.dropped += 1;
    }
  };
  const rememberCall = (rec, id, entry) => {
    if (!id) return;
    rec.seenCalls.set(id, entry);
    const cap = Math.max(maxSteps * 4, 200);
    if (rec.seenCalls.size > cap) {
      for (const k of rec.seenCalls.keys()) {
        if (rec.seenCalls.size <= cap) break;
        if (!rec.calls.has(k)) rec.seenCalls.delete(k);
      }
    }
  };
  const endPhase = (rec, at) => {
    if (!rec.activePhase) return;
    rec.activePhase.endedAt = Math.max(rec.activePhase.startedAt, at);
    rec.activePhase = null;
  };
  const beginPhase = (rec, kind, at) => {
    const step = Math.max(1, rec.steps);
    if (rec.activePhase) {
      if (rec.activePhase.kind === kind) {
        rec.activePhase.step = step;
        return;
      }
      endPhase(rec, at);
    }
    const entry = { id: `s${++rec.seq}`, kind, step, startedAt: at };
    rec.activePhase = entry;
    pushEntry(rec, entry);
  };
  /**
   * The latest call still running, or thinking when none is. A call in a program that said what it does
   * shows only when there is a summary of it: the program's words tell more than a bare tool name.
   */
  const settle = (rec, at) => {
    const last = [...rec.calls.values()].findLast((c) => c.detail || !c.parent?.detail);
    if (last) {
      Object.assign(rec, { kind: 'tool', tool: last.tool, stepAt: last.at });
      if (last.detail) rec.detail = last.detail;
      else delete rec.detail;
    } else {
      Object.assign(rec, { kind: 'thinking', stepAt: at });
      delete rec.tool;
      delete rec.detail;
      beginPhase(rec, 'thinking', at);
    }
  };
  /** A call ends, and with it any its program left open. */
  const finish = (rec, key, at) => {
    const { entry } = rec.calls.get(key);
    rec.calls.delete(key);
    if (entry.endedAt === undefined) entry.endedAt = Math.max(entry.startedAt, at);
    for (const [k, c] of [...rec.calls]) if (c.parent === entry && rec.calls.has(k)) finish(rec, k, at);
  };
  /** What the bot says as it goes on working, ahead of the calls (`ids`) that came with it. The same words again are the same message. */
  const remark = (rec, text, ids, at) => {
    const note = remarkOf(text, opts.secrets?.() ?? []);
    if (!note || note === rec.note) return false;
    rec.note = note;
    const before = rec.entries.indexOf(ids.map((id) => rec.seenCalls.get(id)).find(Boolean));
    pushEntry(rec, { id: `s${++rec.seq}`, kind: 'note', note, step: Math.max(1, rec.steps), startedAt: at, endedAt: at }, before < 0 ? undefined : before);
    return true;
  };
  /** A call begins; `parentId`: the program's call it is made from. */
  const call = (rec, id, name, args, at, parentId) => {
    const callId = typeof id === 'string' && id.trim() ? id.trim() : '';
    const s = summarize(name, args);
    if (callId && rec.seenCalls.has(callId)) {
      const prev = rec.seenCalls.get(callId);
      if (prev && !prev.detail && s.detail) {
        prev.detail = s.detail;
        const active = rec.calls.get(callId);
        if (active) {
          active.detail = s.detail;
          settle(rec, at);
        }
        return true;
      }
      return false;
    }
    const key = callId || `${s.tool}:${++rec.seq}:${at}`;
    if (rec.calls.has(key)) return false;
    endPhase(rec, at);
    const parent = parentId ? rec.seenCalls.get(parentId) : undefined;
    const entry = {
      id: `s${++rec.seq}`,
      kind: 'tool',
      tool: s.tool,
      ...(s.detail ? { detail: s.detail } : {}),
      ...(parent ? { parent: parent.id } : {}),
      step: Math.max(1, rec.steps),
      startedAt: at,
    };
    // A program's calls follow it, also when other calls of the same message are listed already.
    const after = parent ? rec.entries.findLastIndex((e) => e === parent || e.parent === parent.id) : -1;
    pushEntry(rec, entry, after < 0 ? undefined : after + 1);
    rec.calls.set(key, { tool: s.tool, detail: s.detail, at, entry, parent });
    rememberCall(rec, callId, entry);
    settle(rec, at);
    return true;
  };
  const snapshot = (rec) => ({
    kind: rec.kind,
    ...(rec.tool ? { tool: rec.tool } : {}),
    ...(rec.detail ? { detail: rec.detail } : {}),
    ...(rec.note ? { note: rec.note } : {}),
    startedAt: rec.startedAt,
    stepAt: rec.stepAt,
    steps: Math.max(1, rec.steps),
  });
  return {
    /** One event of `sessionId`; returns whether the activity changed. */
    note(sessionId, event) {
      if (!sessionId || !event?.type) return false;
      const at = now();
      const d = event.data ?? {};
      switch (event.type) {
        case 'turn/start': {
          const rec = fresh(at);
          live.set(sessionId, rec);
          beginPhase(rec, 'thinking', at);
          return true;
        }
        case 'turn/end':
          return live.delete(sessionId);
        case 'step/start': {
          const rec = ensure(sessionId, at);
          rec.sawStep = true;
          rec.steps += 1;
          for (const active of rec.calls.values()) {
            if (active.entry && active.entry.endedAt === undefined) active.entry.endedAt = Math.max(active.entry.startedAt, at);
          }
          rec.calls.clear();
          settle(rec, at);
          return true;
        }
        case 'tool/call': {
          const rec = ensure(sessionId, at);
          return call(rec, d.callId, d.name, d.arguments, at);
        }
        // A program (`run_code`) calls tools of its own: each starts, then settles under the same id. No step of the model's.
        case 'tool/ptc-dispatch-start': {
          const rec = ensure(sessionId, at);
          return call(rec, d.subCallId, d.name, d.arguments, at, d.parentCallId);
        }
        case 'tool/ptc-dispatch': {
          const rec = live.get(sessionId);
          if (!rec?.calls.has(d.subCallId)) return false;
          finish(rec, d.subCallId, at);
          settle(rec, at);
          return true;
        }
        case 'tool/result': {
          const rec = live.get(sessionId);
          if (!rec) return false;
          const rawId = d.message?.toolCallId ?? d.toolCallId ?? d.callId;
          const id = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : '';
          let key = '';
          if (id && rec.calls.has(id)) key = id;
          else if (id && rec.seenCalls.has(id)) return false;
          else key = [...rec.calls.keys()][0] ?? '';
          if (!key) return false;
          finish(rec, key, at);
          settle(rec, at);
          return true;
        }
        case 'assistant/message': {
          const rec = ensure(sessionId, at);
          let changed = false;
          if (!rec.sawStep) {
            rec.steps += 1;
            changed = true;
          }
          const blocks = Array.isArray(d.message?.content) ? d.message.content : [];
          const calls = blocks.filter((b) => b?.type === 'tool-call');
          const text = textOf(blocks);
          // Words beside calls tell what the bot is up to; words alone are its answer, shown as a message.
          if (calls.length > 0 && remark(rec, text, calls.map((b) => b.id ?? b.toolCallId ?? b.callId), at)) changed = true;
          // Harness reports each call as a `tool/call` too; the message alone (an older Harness) is enough.
          for (const b of calls) {
            if (call(rec, b.id ?? b.toolCallId ?? b.callId, b.name ?? b.toolName, b.argsRaw ?? b.arguments ?? b.args ?? b.input, at)) changed = true;
          }
          if (calls.length === 0 && text) {
            Object.assign(rec, { kind: 'writing', stepAt: at });
            delete rec.tool;
            delete rec.detail;
            delete rec.note;
            beginPhase(rec, 'writing', at);
            changed = true;
          }
          return changed;
        }
        case 'user/message': {
          // Input that starts a turn (or joins one): the bot is about to think.
          const rec = ensure(sessionId, at);
          if (rec.calls.size === 0 && (rec.kind !== 'thinking' || !rec.activePhase)) {
            settle(rec, at);
            return true;
          }
          return false;
        }
        default:
          return false;
      }
    },
    /** The Agent went idle (or the Session is gone): nothing runs there. */
    clear(sessionId) {
      return live.delete(sessionId);
    },
    /** What `sessionId` does now, for the page; undefined when nothing runs. */
    get(sessionId) {
      const rec = sessionId ? live.get(sessionId) : undefined;
      return rec ? snapshot(rec) : undefined;
    },
    /** The current turn's snapshot plus its bounded list of observable steps; undefined when nothing runs. */
    trace(sessionId) {
      const rec = sessionId ? live.get(sessionId) : undefined;
      if (!rec) return undefined;
      return {
        ...snapshot(rec),
        ...(rec.dropped > 0 ? { truncated: true, dropped: rec.dropped } : {}),
        items: rec.entries.map((e) => ({
          id: e.id,
          kind: e.kind,
          ...(e.tool ? { tool: e.tool } : {}),
          ...(e.detail ? { detail: e.detail } : {}),
          ...(e.note ? { note: e.note } : {}),
          ...(e.parent ? { parent: e.parent } : {}),
          step: e.step,
          startedAt: e.startedAt,
          ...(e.endedAt !== undefined ? { endedAt: e.endedAt } : {}),
        })),
      };
    },
    /** Sessions with something running. */
    sessions() {
      return [...live.keys()];
    },
  };
}
