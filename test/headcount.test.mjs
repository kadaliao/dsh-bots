// How many computers run Bots: the first run of a day, a week and a month downloads that period's public file from jsDelivr.
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { apply } = await import('../index.js');
const { FIRST_MS, HEADCOUNT_URL, PERIODS, createHeadcount, periodsAt } = await import('../lib/headcount.mjs');
const { normalizeSettings } = await import('../lib/settings.mjs');
const root = new URL('../', import.meta.url);
const VERSION = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version;
const at = (s) => Date.parse(s);

/** jsDelivr's stand-in: every request it got, and `status` for the next ones ('down': no answer). */
function cdn() {
  const seen = [];
  const self = {
    seen, status: 200,
    files: () => seen.splice(0).map((r) => r.url.split('/').at(-1).replace('.txt', '')),
    fetch: async (url, options) => {
      seen.push({ url: String(url), options });
      if (self.status === 'down') throw new TypeError('fetch failed');
      return { ok: self.status === 200, status: self.status, text: async () => '' };
    },
  };
  return self;
}
function counter({ dir = mkdtempSync(join(tmpdir(), 'bots-count-')), start = '2026-12-30T08:00:00Z' } = {}) {
  const net = cdn();
  const env = { dir, net, now: at(start), on: true };
  env.make = () => (env.head = createHeadcount(dir, { version: '1.2.3', enabled: () => env.on, now: () => env.now, fetch: net.fetch }));
  env.make();
  env.tick = async (when) => {
    if (when) env.now = at(when);
    await env.head.tick();
    return net.files();
  };
  return env;
}

test('days, ISO weeks and months are UTC, also around New Year', () => {
  for (const [when, day, week, month] of [
    ['2026-12-30T23:59:59Z', '2026-12-30', '2026-W53', '2026-12'],
    ['2027-01-01T00:00:00Z', '2027-01-01', '2026-W53', '2027-01'],
    ['2027-01-03T23:00:00Z', '2027-01-03', '2026-W53', '2027-01'],
    ['2027-01-04T00:00:00Z', '2027-01-04', '2027-W01', '2027-01'],
    ['2024-12-30T12:00:00Z', '2024-12-30', '2025-W01', '2024-12'],
    ['2026-01-01T08:00:00+08:00', '2026-01-01', '2026-W01', '2026-01'],
  ]) assert.deepEqual(periodsAt(at(when)), { day, week, month }, when);
});

test('each file is downloaded once in its period, also after a restart or an update', async () => {
  const env = counter();
  assert.deepEqual(await env.tick(), ['day', 'week', 'month']);
  assert.deepEqual(await env.tick('2026-12-30T23:00:00Z'), []);
  env.make();
  assert.deepEqual(await env.tick(), [], 'a restart does not count again');
  assert.deepEqual(await env.tick('2026-12-31T01:00:00Z'), ['day']);
  assert.deepEqual(await env.tick('2027-01-01T01:00:00Z'), ['day', 'month']);
  assert.deepEqual(await env.tick('2027-01-04T01:00:00Z'), ['day', 'week']);
  assert.deepEqual(JSON.parse(readFileSync(join(env.dir, 'headcount.json'), 'utf8')), { day: '2027-01-04', week: '2027-W01', month: '2027-01' });
});

test('a request is a plain GET of the public file: no ID, no headers, no body', async () => {
  const env = counter();
  await env.head.tick();
  assert.deepEqual(env.net.seen.map((r) => r.url), PERIODS.map((p) => `https://cdn.jsdelivr.net/npm/@kadaliao/dsh-bots@1.2.3/headcount/${p}.txt`));
  for (const { options } of env.net.seen) assert.deepEqual(Object.keys(options), ['signal']);
});

test('one that failed is asked for again later, without counting the others twice', async () => {
  const env = counter();
  env.net.status = 'down';
  assert.deepEqual(await env.tick(), ['day'], 'offline: it does not go on to the next');
  assert.equal(existsSync(join(env.dir, 'headcount.json')), false);
  env.net.status = 404;
  assert.deepEqual(await env.tick(), ['day']);
  env.net.status = 200;
  assert.deepEqual(await env.tick(), ['day', 'week', 'month']);
  writeFileSync(join(env.dir, 'headcount.json'), '{');
  env.make();
  assert.deepEqual(await env.tick(), ['day', 'week', 'month'], 'a broken file starts over');
  const both = [env.head.tick(), env.head.tick()];
  assert.equal(both[0], both[1], 'one round at a time');
  await both[0];
});

test('switched off it asks for nothing, even halfway through', async () => {
  const env = counter();
  env.on = false;
  assert.deepEqual(await env.tick(), []);
  env.on = true;
  const fetch = env.net.fetch;
  env.head = createHeadcount(env.dir, { version: '1.2.3', enabled: () => env.on, now: () => env.now, fetch: async (...a) => { env.on = false; return fetch(...a); } });
  assert.deepEqual(await env.tick(), ['day']);
});

test('the package carries the files the Host asks for', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  assert.ok(pkg.files.includes('headcount/*.txt'));
  assert.ok(HEADCOUNT_URL.endsWith(`/npm/${pkg.name}`));
  for (const p of PERIODS) assert.match(readFileSync(new URL(`headcount/${p}.txt`, root), 'utf8'), /Switch it off[\s\S]*可以关掉/);
});

/** Bots in a bare Harness stand-in, its headcount due after `firstMs`. */
function boot(deps) {
  const home = mkdtempSync(join(tmpdir(), 'bots-count-host-'));
  const before = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  const effects = [];
  const ctx = {
    tools: { register: () => () => {}, definitions: () => [], get: () => undefined },
    effect: (fn) => void effects.push(fn()),
    on() {}, get: () => undefined, inject() {},
    logger: { warn() {}, info() {}, debug() {} },
  };
  try {
    const api = apply(ctx, {}, { sweep: false, prices: false, ...deps });
    return { api, home, stop: () => effects.splice(0).forEach((off) => off?.()) };
  } finally {
    if (before === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = before;
  }
}
const until = async (ok) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(ok());
};

test('the Host counts itself at its own version, on by default, and the setting takes only a yes or a no', async (t) => {
  assert.equal(normalizeSettings({}).headcount, true);
  assert.equal(normalizeSettings({ headcount: false }).headcount, false);
  assert.equal(normalizeSettings({ headcount: 'no' }).headcount, true);
  assert.ok(FIRST_MS >= 5 * 60_000, 'there is time to switch it off after an update');
  const net = cdn();
  const env = boot({ fetch: net.fetch, headcountFirstMs: 1, headcountMs: 5 });
  t.after(env.stop);
  const ours = () => net.seen.filter((r) => r.url.startsWith(HEADCOUNT_URL));
  await until(() => ours().length === 3);
  assert.equal(ours()[0].url, `${HEADCOUNT_URL}@${VERSION}/headcount/day.txt`);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(ours().length, 3);
  assert.equal((await env.api.request('POST', 'settings', { patch: { headcount: 'no' } })).ok, false);
  assert.equal((await env.api.request('POST', 'settings', { patch: { headcount: false } })).settings.headcount, false);
  await env.api.request('POST', 'settings', { patch: { display: { botMessages: 'full' } } });
  assert.equal((await env.api.request('GET', 'settings')).settings.headcount, false, 'another setting saved leaves it off');
});

test('switched off before the first count, the Host never asks', async (t) => {
  const net = cdn();
  const env = boot({ fetch: net.fetch, headcountFirstMs: 60, headcountMs: 60 });
  t.after(env.stop);
  await env.api.request('POST', 'settings', { patch: { headcount: false } });
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(net.seen.filter((r) => r.url.startsWith(HEADCOUNT_URL)), []);
});
