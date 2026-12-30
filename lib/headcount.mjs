/**
 * How many computers run Bots, counted without hearing about any of them (Bots 0.46). The npm package carries three
 * small files, `headcount/day.txt`, `week.txt` and `month.txt`. The first time Bots runs in a day, a week and a month
 * (UTC, like jsDelivr's statistics) it downloads that period's file, at its own version, from the public CDN jsDelivr,
 * which publishes how often each file was downloaded each day. The request is a plain GET: no ID, no data, nothing of the
 * author's in between. What was counted already is kept in `headcount.json` beside the roster and never sent.
 *
 * @module @kadaliao/dsh-bots/lib/headcount
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const HEADCOUNT_URL = 'https://cdn.jsdelivr.net/npm/@kadaliao/dsh-bots';
export const PERIODS = Object.freeze(['day', 'week', 'month']);
/** How long Bots runs before it is counted: time to switch it off after an update, and a short trial run is no user. */
export const FIRST_MS = 10 * 60_000;
/** How often it looks whether a new day began; a download that failed is tried again then. */
export const EVERY_MS = 60 * 60_000;

/** The day, ISO week and month `at` falls in, in UTC: `{day: '2026-12-30', week: '2026-W53', month: '2026-12'}`. */
export function periodsAt(at) {
  const date = new Date(at);
  const day = date.toISOString().slice(0, 10);
  // An ISO week belongs to the year its Thursday is in.
  const thursday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 4 - (date.getUTCDay() || 7)));
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday.getTime() - Date.UTC(year, 0, 1)) / 86400_000 + 1) / 7);
  return { day, week: `${year}-W${String(week).padStart(2, '0')}`, month: day.slice(0, 7) };
}

/**
 * @param {string} dir
 * @param {{version: string, enabled: () => boolean, now?: () => number, fetch?: typeof globalThis.fetch}} opts
 */
export function createHeadcount(dir, { version, enabled, now = Date.now, fetch }) {
  const file = join(dir, 'headcount.json');
  let counted = {};
  try {
    const kept = JSON.parse(readFileSync(file, 'utf8'));
    for (const p of PERIODS) if (typeof kept?.[p] === 'string') counted[p] = kept[p];
  } catch {
    counted = {};
  }
  const keep = () => {
    try {
      mkdirSync(dir, { recursive: true });
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, JSON.stringify(counted), 'utf8');
      renameSync(tmp, file);
    } catch {
      // Kept in memory.
    }
  };
  let pending = null;
  async function count() {
    const at = periodsAt(now());
    for (const p of PERIODS) {
      if (counted[p] === at[p]) continue;
      if (!enabled()) return;
      try {
        const res = await (fetch ?? globalThis.fetch)(`${HEADCOUNT_URL}@${version}/headcount/${p}.txt`, { signal: AbortSignal.timeout(30_000) });
        await res.text();
        if (!res.ok) return;
      } catch {
        return;
      }
      counted[p] = at[p];
      keep();
    }
  }
  return {
    /** Download the files of the periods not counted yet; one round at a time, and it never throws. */
    tick: () => (pending ??= count().finally(() => {
      pending = null;
    })),
  };
}
