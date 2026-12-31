/**
 * SOPs (#136): fixed ways a team works together, one per kind of work it does again and again. An SOP
 * belongs to one team and says when it applies (`when`) and what is done, by whom and in what order
 * (`steps`, Markdown). The person writes them in the panel; bots only read those of their own team.
 *
 * The team's lead carries an SOP out by handing its steps to the teammates they name. Nothing here
 * enforces a step: an SOP is text the lead follows. A card may be filed with one, and its task then
 * keeps the text as it was when it started ({@link sopRecord}).
 *
 * `sops.json` under the bots cache holds `{version: 1, sops}`. It is read on first use and written
 * whole through a temp file and a rename; a missing file starts empty, one that is not JSON in the
 * expected shape is set aside as `sops.json.corrupt-<time>` before the first write replaces it.
 *
 * @module @kadaliao/dsh-bots/lib/sops
 */

import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SOP_ID_RE = /^sp[a-z0-9]{8}$/;
/** Most SOPs one team keeps: its lead reads the name and `when` of each. */
export const MAX_TEAM_SOPS = 20;
/** Longest name, `when` and steps, in characters. The steps are in the prompt of the task they are for. */
export const MAX_SOP_NAME = 60;
export const MAX_SOP_WHEN = 300;
export const MAX_SOP_STEPS = 8000;

const ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** `sp` and 8 random lowercase letters and digits. */
export function newSopId() {
  let id = 'sp';
  for (let i = 0; i < 8; i += 1) id += ALNUM[randomInt(ALNUM.length)];
  return id;
}

const oneLine = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const time = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** A stored SOP in its known shape, or null when it is not one. */
export function normalizeSop(raw) {
  if (!raw || typeof raw !== 'object' || !SOP_ID_RE.test(String(raw.id ?? ''))) return null;
  const team = typeof raw.team === 'string' ? raw.team : '';
  const name = oneLine(raw.name).slice(0, MAX_SOP_NAME);
  const steps = typeof raw.steps === 'string' ? raw.steps.trim().slice(0, MAX_SOP_STEPS) : '';
  if (!team || !name || !steps) return null;
  const createdAt = time(raw.createdAt) || Date.now();
  return { id: raw.id, team, name, when: oneLine(raw.when).slice(0, MAX_SOP_WHEN), steps, createdAt, updatedAt: time(raw.updatedAt) || createdAt };
}

/**
 * The SOP a card (`{id, name}`) or a task (`{id, name, steps}`: the text it goes by, whatever becomes of
 * the SOP) keeps; undefined for none.
 */
export function sopRecord(raw, { steps = false } = {}) {
  if (!raw || typeof raw !== 'object' || !SOP_ID_RE.test(String(raw.id ?? ''))) return undefined;
  const name = oneLine(raw.name).slice(0, MAX_SOP_NAME);
  if (!name) return undefined;
  if (!steps) return { id: raw.id, name };
  const text = typeof raw.steps === 'string' ? raw.steps.trim().slice(0, MAX_SOP_STEPS) : '';
  return text ? { id: raw.id, name, steps: text } : undefined;
}

/**
 * The SOPs file under `dir`. Writes go through at once.
 * @param {string} dir
 * @param {{now?: () => number}} [opts]
 */
export function createSops(dir, { now = Date.now } = {}) {
  const file = join(dir, 'sops.json');
  /** @type {{version: 1, sops: object[]}|null} */
  let data = null;

  const setAside = () => {
    try {
      let to = `${file}.corrupt-${now()}`;
      for (let n = 1; existsSync(to); n += 1) to = `${file}.corrupt-${now()}-${n}`;
      renameSync(file, to);
    } catch {
      // It goes when the next write replaces it.
    }
  };

  const load = () => {
    if (data) return data;
    let parsed = null;
    let text = null;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw new Error(`cannot read ${file} (${error?.code ?? error?.message ?? error}); fix or move it, SOPs are not loaded until then`, { cause: error });
    }
    if (text !== null) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sops)) {
        parsed = null;
        setAside();
      }
    }
    data = { version: 1, sops: [] };
    for (const raw of parsed?.sops ?? []) {
      const s = normalizeSop(raw);
      if (s && !data.sops.some((x) => x.id === s.id)) data.sops.push(s);
    }
    return data;
  };

  const save = () => {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    } catch {
      // Kept in memory; the next write tries again.
    }
  };

  /** The fields the person set, checked; `team`: whose it is, `id`: the SOP being changed. */
  const fieldsOf = (input, team, id = '') => {
    const out = {};
    if (input.name !== undefined || !id) {
      out.name = oneLine(input.name);
      if (!out.name) throw new Error('an SOP needs a name');
      if (out.name.length > MAX_SOP_NAME) throw new Error(`an SOP's name has at most ${MAX_SOP_NAME} characters`);
      // The person names one to have it followed: two of a name could not be told apart.
      if (data.sops.some((s) => s.team === team && s.id !== id && s.name.toLowerCase() === out.name.toLowerCase())) throw new Error(`this team has an SOP called "${out.name}" already`);
    }
    if (input.when !== undefined || !id) {
      out.when = oneLine(input.when);
      if (out.when.length > MAX_SOP_WHEN) throw new Error(`when an SOP applies is said in at most ${MAX_SOP_WHEN} characters`);
    }
    if (input.steps !== undefined || !id) {
      out.steps = typeof input.steps === 'string' ? input.steps.trim() : '';
      if (!out.steps) throw new Error('an SOP needs its steps');
      if (out.steps.length > MAX_SOP_STEPS) throw new Error(`the steps of an SOP are at most ${MAX_SOP_STEPS} characters (these are ${out.steps.length})`);
    }
    return out;
  };

  return {
    /** The SOPs of `team` (every team's without one), oldest first. */
    list(team) {
      return load().sops.filter((s) => team === undefined || s.team === team);
    },

    get: (id) => load().sops.find((s) => s.id === String(id ?? '').trim()),

    /** A new SOP of `team` (without `id`), or the given fields of one there. An SOP stays with its team. */
    save({ id = '', team = '', ...input } = {}) {
      load();
      if (id) {
        const s = data.sops.find((x) => x.id === id);
        if (!s) throw new Error('no such SOP');
        Object.assign(s, fieldsOf(input, s.team, s.id), { updatedAt: now() });
        save();
        return s;
      }
      if (!team) throw new Error('an SOP belongs to a team');
      if (data.sops.filter((s) => s.team === team).length >= MAX_TEAM_SOPS) throw new Error(`a team keeps at most ${MAX_TEAM_SOPS} SOPs; remove one first`);
      const fields = fieldsOf(input, team);
      const at = now();
      let next = newSopId();
      while (data.sops.some((s) => s.id === next)) next = newSopId();
      const s = { id: next, team, ...fields, createdAt: at, updatedAt: at };
      data.sops.push(s);
      save();
      return s;
    },

    remove(id) {
      load();
      const s = data.sops.find((x) => x.id === id);
      if (!s) return undefined;
      data.sops = data.sops.filter((x) => x !== s);
      save();
      return s;
    },

    /** A team went: its SOPs go with it. Returns how many. */
    dropTeam(team) {
      load();
      const left = data.sops.filter((s) => s.team !== team);
      const gone = data.sops.length - left.length;
      if (gone) {
        data.sops = left;
        save();
      }
      return gone;
    },
  };
}
