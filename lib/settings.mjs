/**
 * Team-wide settings of the bots plugin, kept in `settings.json` beside the
 * roster: how the dispatcher works, how many tasks (tickets) run at once and
 * when they are judged stalled or archived, when a bot starts a new topic by
 * itself, how memory is written and consolidated, the prices the usage
 * view counts with, how the panel shows what bots say to each other, the
 * person's own quick commands, whether Bots updates itself, and whether it is counted among the users.
 *
 * @module @kadaliao/dsh-bots/lib/settings
 */

import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clockIn } from './prices.mjs';

export const DEFAULTS = Object.freeze({
  /**
   * How the dispatcher works in its home conversation: it only understands, hands out (each
   * delegation is a ticket with its own conversation) and reports. Always 'router' since 0.11: the
   * 0.7 'hands-on' mode is gone, and a stored one reads as 'router' (with the one-time notice).
   */
  dispatcher: 'router',
  openArtifacts: true,
  tickets: Object.freeze({
    /** Tickets whose conversations run at once; past this they queue (a person's follow-up may take one more). */
    maxWorking: 4,
    /** Minutes a working ticket may stay quiet before the watchdog asks for a report, and again before it is stalled. */
    stallMinutes: 20,
    /** Minutes a running step may wait for the model with no streamed output before the watchdog cancels it. */
    hangMinutes: 20,
    /** Automatic restarts of a hung step allowed per ticket before falling back or stalling; progress resets the count. */
    hangRestarts: 1,
    /** Hours an ended ticket keeps its conversation before it is archived; 0 = at the next upkeep. */
    archiveHours: 24,
  }),
  /**
   * The one-time panel notice that an upgraded team now runs in router mode: 'pending' until the
   * user dismisses it, 'dismissed' after; null before the first run of 0.8 decided. A team still set
   * to the old hands-on mode gets it (again) when it is moved to router mode (0.11).
   */
  routerNotice: null,
  /**
   * The one-time panel notice that team templates lost their leads (0.11.1), shown while a team
   * hired before still has a lead that is not the dispatcher: null until the user answers it,
   * 'dismissed' after (whether the leads were removed or kept).
   */
  leadNotice: null,
  /** 'given' once teams hired before 0.15 got the lead their template names (at the first start of 0.15); null before. */
  teamLeads: null,
  /** Teams whose new lead (0.16) the user turned down: team id → 'dismissed'. */
  leadOffers: Object.freeze({}),
  /**
   * The person's own words for teams (Bots 0.17), team id → `{name?, tagline?, color?, custom?, at?}`:
   * over a hired template team, what it is called and shown as instead of the template's; with
   * `custom: true`, a team the person made, which has no template (its `name` is required).
   */
  teams: Object.freeze({}),
  topics: Object.freeze({
    /** A conversation quiet for this many hours starts a new topic before its next task; 0 = never. */
    idleHours: 6,
    /** A conversation whose prompt reached this many thousand tokens starts a new topic; 0 = never. */
    maxContextK: 128,
  }),
  memory: Object.freeze({
    /** Summarize every finished task into the bot's memory. */
    auto: true,
    /** The model memory work runs on; null = each bot's own model. */
    model: null,
    /** Consolidate memories once a day ("dreaming"). */
    dream: true,
    /** Local time of the daily consolidation, HH:MM. */
    dreamTime: '03:00',
  }),
  /**
   * Prices per million tokens by model id (lowercase): {input, output, cacheRead?, cacheWrite?, currency}, and for a
   * model with peak and off-peak hours `timeZone` and `windows: {start, end, days?, input, output, cacheRead?, cacheWrite?}[]`.
   */
  prices: Object.freeze({}),
  /** Keep a ChatGPT login borrowed from the Codex CLI in sync with ~/.codex/auth.json. */
  codex: Object.freeze({ sync: false, route: false }),
  /** Agent CLIs on this computer that may run a bot (lib/cli-agents.mjs), by id. */
  cli: Object.freeze({ 'claude-code': false, antigravity: false }),
  display: Object.freeze({
    /**
     * Messages between bots in a chat (delegations, reports, DMs): 'line' (who to whom, the task or
     * first sentence, its stage and time), 'short' (that and two lines of the text), 'full' (all of it).
     */
    botMessages: 'line',
  }),
  /** The person's quick commands (#67): `/name` in a message box puts `text` in it. */
  commands: Object.freeze([]),
  /** Install a new stable version of Bots by itself while nothing runs (#100); off until the person switches it on. */
  updates: Object.freeze({ auto: false }),
  /** Count this computer among those that run Bots, by downloads of a public file (lib/headcount.mjs). */
  headcount: true,
});

/** The levels of `display.botMessages`, least to most. */
export const BOT_MESSAGE_LEVELS = Object.freeze(['line', 'short', 'full']);

const num = (v, d, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const clock = (v, d) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? '').trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : d;
};

/** Windows with prices of their own that one model may have: one for every hour of a day. */
export const MAX_PRICE_WINDOWS = 24;
const DAY_MINUTES = 24 * 60;
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

const rate = (v) => {
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 ? Number(x.toPrecision(10)) : undefined;
};
/** What a price, or one window of it, charges; null without a usable input and output. */
const rates = (p) => {
  const input = rate(p.input);
  const output = rate(p.output);
  if (input === undefined || output === undefined) return null;
  const cacheRead = rate(p.cacheRead);
  const cacheWrite = rate(p.cacheWrite);
  return { input, output, ...(cacheRead !== undefined ? { cacheRead } : {}), ...(cacheWrite !== undefined ? { cacheWrite } : {}) };
};
const isZone = (v) => {
  try {
    return typeof v === 'string' && Boolean(clockIn(v.trim(), 0));
  } catch {
    return false;
  }
};
/** What a window covers of a week, as [from, to) minutes since Monday 00:00; one past midnight belongs to the day it starts on. */
function weekSpans(start, end, days) {
  const at = (v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
  const length = (at(end) - at(start) + DAY_MINUTES) % DAY_MINUTES;
  return days.flatMap((d) => {
    const from = (d - 1) * DAY_MINUTES + at(start);
    const to = from + length;
    const week = 7 * DAY_MINUTES;
    return to > week ? [[from, week], [0, to - week]] : [[from, to]];
  });
}

/** Why the windows of a price cannot be saved as they are, or '' when they can (or there are none). */
export function priceWindowsProblem(p) {
  if (p?.windows === undefined) return '';
  if (!Array.isArray(p.windows)) return 'windows must be a list';
  if (p.windows.length === 0) return '';
  if (p.windows.length > MAX_PRICE_WINDOWS) return `at most ${MAX_PRICE_WINDOWS} windows`;
  if (!isZone(p.timeZone)) return 'windows need a timeZone, an IANA name like Asia/Shanghai';
  const taken = [];
  for (const w of p.windows) {
    const start = clock(w?.start, '');
    const end = clock(w?.end, '');
    if (!start || !end) return 'a window needs a start and an end, HH:MM';
    const name = `${start}–${end}`;
    if (start === end) return `${name}: a window cannot end when it starts`;
    if (w.days !== undefined && !(Array.isArray(w.days) && w.days.length > 0 && w.days.every((d) => EVERY_DAY.includes(d)))) return `${name}: days is a list of 1 (Monday) to 7 (Sunday)`;
    if (!rates(w)) return `${name} needs an input and an output price`;
    for (const k of ['cacheRead', 'cacheWrite']) if (w[k] !== undefined && rate(w[k]) === undefined) return `${name}: ${k} must be a number, 0 or more`;
    const spans = weekSpans(start, end, w.days ?? EVERY_DAY);
    const other = taken.find((o) => o.spans.some(([a, b]) => spans.some(([c, d]) => a < d && c < b)));
    if (other) return `${name} overlaps ${other.name}`;
    taken.push({ name, spans });
  }
  return '';
}

/** One price row, or null when it names no usable price; a window that cannot be used is left out. */
export function normalizePrice(p) {
  if (!p || typeof p !== 'object') return null;
  const base = rates(p);
  if (!base) return null;
  const windows = [];
  for (const w of Array.isArray(p.windows) ? p.windows : []) {
    if (priceWindowsProblem({ timeZone: p.timeZone, windows: [...windows, w] })) continue;
    const days = EVERY_DAY.filter((d) => w.days?.includes(d));
    windows.push({ start: clock(w.start), end: clock(w.end), ...(days.length > 0 && days.length < 7 ? { days } : {}), ...rates(w) });
  }
  return { ...base, currency: p.currency === 'CNY' ? 'CNY' : 'USD', ...(windows.length ? { timeZone: p.timeZone.trim(), windows } : {}) };
}

export const TEAM_ID_RE = /^[a-z0-9-]{1,40}$/;
export const TEAM_COLOR_RE = /^#[0-9a-f]{6}$/i;
/** Characters kept of a team's name and of its description. */
export const MAX_TEAM_NAME = 60;
export const MAX_TEAM_TAGLINE = 300;
/** Teams kept at most (custom ones and renamed templates together). */
export const MAX_TEAMS = 100;

/** One team's own words, or null when it holds nothing usable (a custom team needs a name). */
export function normalizeTeamMeta(m) {
  if (!m || typeof m !== 'object') return null;
  const name = typeof m.name === 'string' ? m.name.replace(/\s+/g, ' ').trim().slice(0, MAX_TEAM_NAME) : '';
  const tagline = typeof m.tagline === 'string' ? m.tagline.trim().slice(0, MAX_TEAM_TAGLINE) : '';
  const color = typeof m.color === 'string' && TEAM_COLOR_RE.test(m.color) ? m.color.toLowerCase() : '';
  const custom = m.custom === true;
  if (custom && !name) return null;
  const out = { ...(name ? { name } : {}), ...(tagline ? { tagline } : {}), ...(color ? { color } : {}), ...(custom ? { custom: true } : {}), ...(Number.isFinite(m.at) ? { at: m.at } : {}) };
  return Object.keys(out).some((k) => k !== 'at') ? out : null;
}

/** Words a message box takes as commands of its own (`TOPIC_COMMAND` in index.js): no quick command may be called so. */
export const RESERVED_COMMANDS = Object.freeze(['new', 'clear', 'reset', '新话题', '新对话']);
/** Quick commands kept at most, and characters kept of a name, a description and a text. */
export const MAX_COMMANDS = 50;
export const MAX_COMMAND_NAME = 32;
export const MAX_COMMAND_HINT = 120;
export const MAX_COMMAND_TEXT = 4000;

const commandName = (v) => (typeof v === 'string' ? v.trim().replace(/^\/+/, '') : '');

/** Why a list of quick commands cannot be saved as it is, or '' when it can. */
export function commandsProblem(list) {
  if (!Array.isArray(list)) return 'commands must be a list';
  if (list.length > MAX_COMMANDS) return `at most ${MAX_COMMANDS} quick commands`;
  const seen = new Set();
  for (const c of list) {
    const name = commandName(c?.name);
    if (!name) return 'a quick command needs a name';
    if (/[\s/]/.test(name)) return `/${name}: a name has no spaces or slashes`;
    if (name.length > MAX_COMMAND_NAME) return `/${name}: a name has at most ${MAX_COMMAND_NAME} characters`;
    const key = name.toLowerCase();
    if (RESERVED_COMMANDS.includes(key)) return `/${name} is built in`;
    if (seen.has(key)) return `/${name} is there twice`;
    seen.add(key);
    if (typeof c.text !== 'string' || !c.text.trim()) return `/${name} needs a text`;
    if (c.text.trim().length > MAX_COMMAND_TEXT) return `/${name}: a text has at most ${MAX_COMMAND_TEXT} characters`;
    if (c.hint !== undefined && (typeof c.hint !== 'string' || c.hint.trim().length > MAX_COMMAND_HINT)) return `/${name}: a description has at most ${MAX_COMMAND_HINT} characters`;
  }
  return '';
}

/** The usable quick commands of a list, in its order: `{name, text, hint?}`. */
function normalizeCommands(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    if (out.length < MAX_COMMANDS && !commandsProblem([...out, c])) out.push({ name: commandName(c.name), text: c.text.trim(), ...(c.hint?.trim() ? { hint: c.hint.trim() } : {}) });
  }
  return out;
}

/** Every field present, values clamped. */
export function normalizeSettings(input) {
  const s = input && typeof input === 'object' ? input : {};
  const t = s.topics ?? {};
  const m = s.memory ?? {};
  const tk = s.tickets ?? {};
  const prices = {};
  if (s.prices && typeof s.prices === 'object') {
    for (const [k, v] of Object.entries(s.prices).slice(0, 300)) {
      const key = String(k).trim().toLowerCase().slice(0, 200);
      const p = normalizePrice(v);
      if (key && p) prices[key] = p;
    }
  }
  const model = m.model && typeof m.model === 'object' && typeof m.model.provider === 'string' && m.model.provider && typeof m.model.model === 'string' && m.model.model ? { provider: m.model.provider.slice(0, 200), model: m.model.model.slice(0, 200) } : null;
  return {
    dispatcher: 'router',
    openArtifacts: typeof s.openArtifacts === 'boolean' ? s.openArtifacts : DEFAULTS.openArtifacts,
    tickets: {
      maxWorking: Math.round(num(tk.maxWorking, DEFAULTS.tickets.maxWorking, 1, 32)),
      stallMinutes: Math.round(num(tk.stallMinutes, DEFAULTS.tickets.stallMinutes, 1, 24 * 60)),
      hangMinutes: Math.round(num(tk.hangMinutes, DEFAULTS.tickets.hangMinutes, 1, 24 * 60)),
      hangRestarts: Math.round(num(tk.hangRestarts, DEFAULTS.tickets.hangRestarts, 0, 10)),
      archiveHours: num(tk.archiveHours, DEFAULTS.tickets.archiveHours, 0, 24 * 30),
    },
    // A team that had picked hands-on is told once that its dispatcher now only hands out the work.
    routerNotice: s.dispatcher === 'hands-on' ? 'pending' : s.routerNotice === 'pending' || s.routerNotice === 'dismissed' ? s.routerNotice : null,
    leadNotice: s.leadNotice === 'dismissed' ? 'dismissed' : null,
    teamLeads: s.teamLeads === 'given' ? 'given' : null,
    leadOffers: Object.fromEntries(Object.entries(s.leadOffers && typeof s.leadOffers === 'object' ? s.leadOffers : {}).filter(([k, v]) => /^[a-z0-9-]{1,40}$/.test(k) && v === 'dismissed')),
    teams: Object.fromEntries(
      Object.entries(s.teams && typeof s.teams === 'object' && !Array.isArray(s.teams) ? s.teams : {})
        .filter(([k]) => TEAM_ID_RE.test(k))
        .map(([k, v]) => [k, normalizeTeamMeta(v)])
        .filter(([, v]) => v)
        .slice(0, MAX_TEAMS),
    ),
    topics: {
      idleHours: num(t.idleHours, DEFAULTS.topics.idleHours, 0, 24 * 30),
      maxContextK: Math.round(num(t.maxContextK, DEFAULTS.topics.maxContextK, 0, 4096)),
    },
    memory: {
      auto: typeof m.auto === 'boolean' ? m.auto : DEFAULTS.memory.auto,
      model,
      dream: typeof m.dream === 'boolean' ? m.dream : DEFAULTS.memory.dream,
      dreamTime: clock(m.dreamTime, DEFAULTS.memory.dreamTime),
    },
    prices,
    codex: { sync: s.codex?.sync === true, route: s.codex?.route === true },
    cli: { 'claude-code': s.cli?.['claude-code'] === true, antigravity: s.cli?.antigravity === true },
    display: { botMessages: BOT_MESSAGE_LEVELS.includes(s.display?.botMessages) ? s.display.botMessages : DEFAULTS.display.botMessages },
    commands: normalizeCommands(s.commands),
    updates: { auto: s.updates?.auto === true },
    headcount: typeof s.headcount === 'boolean' ? s.headcount : DEFAULTS.headcount,
  };
}

/** Deep-merge a patch into settings (objects merge, everything else replaces). */
function merge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch === undefined ? base : patch;
  const out = { ...(base && typeof base === 'object' ? base : {}) };
  // Prices and teams replace as a whole: a team taken out is gone.
  for (const [k, v] of Object.entries(patch)) out[k] = k === 'prices' || k === 'teams' ? v : merge(out[k], v);
  return out;
}

/** The settings file under `dir`, re-read when another process changed it. */
export function createSettings(dir) {
  const file = join(dir, 'settings.json');
  let seen = -2;
  let value = normalizeSettings({});
  const mtime = () => {
    try {
      return statSync(file).mtimeMs;
    } catch {
      return -1;
    }
  };
  const reload = () => {
    const now = mtime();
    if (now === seen) return;
    seen = now;
    try {
      value = normalizeSettings(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      value = normalizeSettings({});
    }
  };
  return {
    get() {
      reload();
      return value;
    },
    /** Merge `patch` (prices and teams replace as a whole) and save; returns the new settings. */
    save(patch) {
      reload();
      value = normalizeSettings(merge(value, patch));
      mkdirSync(dir, { recursive: true });
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
      renameSync(tmp, file);
      seen = mtime();
      return value;
    },
  };
}
