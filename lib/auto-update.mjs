/**
 * The record of updates Bots installs by itself (#100), kept in `auto-update.json` beside the roster:
 * the latest version a window set out to install, and how that went. It lets one window install at a
 * time, tries each version once, and outlives the copy of Bots that is replaced, so the panel can say
 * how it went after a reload. Installing is Harness's plugin manager's, asked for by the window.
 *
 * @module @kadaliao/dsh-bots/lib/auto-update
 */

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** How long an install may go without an answer before its window is taken to be gone. */
export const LEASE_MS = 10 * 60_000;
/** Characters kept of why an update failed. */
const MAX_REASON = 300;
const STABLE_RE = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;

/**
 * @param {string} dir
 * @param {{version: string, now?: () => number}} opts - `version`: the Bots this process runs.
 */
export function createAutoUpdate(dir, { version, now = Date.now }) {
  const file = join(dir, 'auto-update.json');
  /** `{from, to, at, step: 'installing' | 'done' | 'failed' | 'unknown', restart?, reason?, dismissed?}`, or null. */
  const read = () => {
    try {
      const r = JSON.parse(readFileSync(file, 'utf8'));
      return r && typeof r === 'object' && STABLE_RE.test(r.to) && typeof r.from === 'string' ? r : null;
    } catch {
      return null;
    }
  };
  const write = (record) => {
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf8');
    renameSync(tmp, file);
  };
  const installing = (r) => r?.step === 'installing' && r.to !== version && now() - r.at < LEASE_MS;
  return {
    /** Claim the install of `to` for one window: `{ok: true}`, or `{ok: false, why, reason}`. */
    start(to) {
      if (!STABLE_RE.test(String(to ?? ''))) return { ok: false, why: 'version', reason: 'not a stable version' };
      const r = read();
      if (installing(r)) return { ok: false, why: 'installing', reason: `${r.to} is being installed` };
      if (r?.to === to) return { ok: false, why: 'tried', reason: `${to} was installed by itself before` };
      write({ from: version, to, at: now(), step: 'installing' });
      return { ok: true };
    },
    /** What the window that installs `to` says of it; `cancelled`: it did not begin after all. */
    finish({ to, step, restart, reason } = {}) {
      const r = read();
      if (r?.to !== to || r.step !== 'installing') return;
      if (step === 'cancelled') return void rmSync(file, { force: true });
      const said = typeof reason === 'string' ? reason.trim().slice(0, MAX_REASON) : '';
      write({ ...r, step: step === 'done' || step === 'failed' ? step : 'unknown', ...(step === 'done' && restart === true ? { restart: true } : {}), ...(step !== 'done' && said ? { reason: said } : {}) });
    },
    /**
     * How the latest one went, for the panel, until the person closes it: `{from, to, at, step: 'done' | 'failed' |
     * 'unknown', restart?, reason?}`. null while it runs, and once another version was installed since.
     */
    last() {
      const r = read();
      if (!r || r.dismissed || installing(r)) return null;
      const { from, to, at, reason } = r;
      // The window may have gone before it could say: that `to` runs now says it.
      const step = r.step === 'done' || (r.step !== 'failed' && version === to) ? 'done' : r.step === 'failed' ? 'failed' : 'unknown';
      if (step === 'done') return version === to ? { from, to, at, step } : version === from && r.restart ? { from, to, at, step, restart: true } : null;
      return version === from ? { from, to, at, step, ...(reason ? { reason } : {}) } : null;
    },
    /** The version that is not installed by itself again, or ''. */
    tried() {
      const r = read();
      return r && !installing(r) ? r.to : '';
    },
    dismiss() {
      const r = read();
      if (r && !installing(r)) write({ ...r, dismissed: true });
    },
  };
}
