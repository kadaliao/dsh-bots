// Updates that install themselves (#100), the Host's half: the switch, what counts as work, and the record of one install.
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { apply } = await import('../index.js');
const { createAutoUpdate, LEASE_MS } = await import('../lib/auto-update.mjs');
const { normalizeSettings } = await import('../lib/settings.mjs');
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const NEXT = '99.0.0';

/** Bots in a Harness stand-in with a home of its own; `services` adds to or replaces Harness's. */
function boot({ services: extra = {}, tools: getTool, deps = {} } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'bots-auto-'));
  const before = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  const listeners = {};
  const tools = new Map();
  const live = new Map();
  const makeAgent = (id) => ({
    id,
    status: 'idle',
    session: { id },
    inbox: { nextTurn: [], nextStep: [] },
    followup(m) { this.inbox.nextTurn.push(m); },
    steer(m) { this.inbox.nextStep.push(m); },
    inject() {},
    cancel() {},
    model: { select() {}, current: () => undefined },
    ctx: { get: (name) => (name === 'systemPrompt' ? { section: () => () => {} } : name === 'tools' ? { restrict: () => () => {}, guard: () => () => {} } : undefined) },
  });
  const services = {
    agents: { get: (id) => live.get(id), list: () => [...live.values()] },
    sessionController: {
      async create({ sessionId }) {
        const agent = makeAgent(sessionId);
        live.set(sessionId, agent);
        for (const fn of listeners['agent/created'] ?? []) fn({ agent });
        return { sessionId };
      },
      resolveAgent: async (id) => (live.has(id) ? { agent: live.get(id) } : { error: new Error('gone') }),
    },
    ...extra,
  };
  const effects = [];
  const ctx = {
    tools: { register: (t) => (tools.set(t.name, t), () => tools.delete(t.name)), definitions: () => [], get: getTool },
    effect: (fn) => void effects.push(fn()),
    on: (name, fn) => void (listeners[name] ??= []).push(fn),
    get: (name) => services[name],
    inject(names, fn) {
      if (names.includes('webServer') || names.some((n) => ['jobs', 'subagents'].includes(n) && !services[n])) return;
      fn({ ...ctx, ...services });
    },
    logger: { warn() {}, info() {}, debug() {} },
  };
  try {
    const api = apply(ctx, {}, { sweep: false, prices: false, ...deps });
    const get = () => api.request('GET', 'updates/auto');
    const post = (path, body) => api.request('POST', path, body);
    return {
      api, live, home, makeAgent, services, get, post,
      emit: (n, ...a) => (listeners[n] ?? []).forEach((fn) => fn(...a)),
      busy: async () => (await get()).busy,
      start: (to = NEXT, from = VERSION) => post('updates/auto/start', { from, to }),
      on: () => post('settings', { patch: { updates: { auto: true } } }),
      stop: () => effects.splice(0).forEach((off) => off?.()),
    };
  } finally {
    if (before === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = before;
  }
}

test('it is off until switched on, and the setting takes only a yes or a no', async (t) => {
  const env = boot();
  t.after(env.stop);
  assert.deepEqual(normalizeSettings({}).updates, { auto: false });
  assert.deepEqual(normalizeSettings({ updates: { auto: 'yes' } }).updates, { auto: false });
  assert.deepEqual(env.api.state().autoUpdate, { on: false, last: null, tried: '' });
  assert.equal((await env.start()).why, 'off');
  for (const updates of [null, true, {}, { auto: 'yes' }, { auto: 1 }]) assert.equal((await env.post('settings', { patch: { updates } })).ok, false, JSON.stringify(updates));
  assert.equal(env.api.state().autoUpdate.on, false);
  assert.equal((await env.on()).settings.updates.auto, true);
  assert.equal(env.api.state().autoUpdate.on, true);
  // Another setting saved leaves it as it is.
  await env.post('settings', { patch: { display: { botMessages: 'full' } } });
  assert.equal(env.api.state().autoUpdate.on, true);
  for (const path of ['', '/start', '/done', '/dismiss']) assert.equal(env.api.routes[`updates/auto${path}`].panelOnly, true, 'the phone does not reach it');
});

test('of two windows asking at once one gets the install, and a version is tried once', async (t) => {
  const env = boot();
  t.after(env.stop);
  await env.on();
  assert.equal((await env.start('99.0.0-rc.1')).why, 'version', 'stable versions only');
  assert.equal((await env.start(NEXT, '0.0.1')).why, 'restart', 'Harness runs another version than the one installed');
  assert.equal(existsSync(join(env.home, 'cache', 'bots', 'auto-update.json')), false);
  const both = await Promise.all([env.start(), env.start()]);
  assert.deepEqual(both.map((r) => r.ok), [true, false]);
  assert.equal(both[1].why, 'installing');
  assert.equal((await env.start('99.0.1')).why, 'installing', 'nor another version meanwhile');
  assert.equal(env.api.state().autoUpdate.last, null, 'nothing to tell while it runs');
  // The panel was opened just then: as if it had not been asked for.
  await env.post('updates/auto/done', { to: NEXT, step: 'cancelled' });
  assert.equal((await env.start()).ok, true);
  await env.post('updates/auto/done', { to: '98.0.0', step: 'done' });
  assert.equal(env.api.state().autoUpdate.last, null, 'word of another version is not about this one');
  await env.post('updates/auto/done', { to: NEXT, step: 'failed', reason: ' ERR_PNPM_FETCH_404 ' });
  const { last, tried } = env.api.state().autoUpdate;
  assert.deepEqual([last.from, last.to, last.step, last.reason, tried], [VERSION, NEXT, 'failed', 'ERR_PNPM_FETCH_404', NEXT]);
  assert.equal((await env.start()).why, 'tried');
  await env.post('updates/auto/dismiss');
  assert.deepEqual(env.api.state().autoUpdate, { on: true, last: null, tried: NEXT }, 'closed, and still not tried again');
  assert.equal((await env.start('99.0.1')).ok, true, 'the next version is');
});

test('nothing runs: idle. A conversation, a task, a subagent, a background command, a drawing, memory: not', async (t) => {
  const jobs = [];
  const children = [];
  let draw;
  let think;
  const env = boot({
    services: {
      jobs: { list: (sid) => jobs.filter((j) => j.owner === sid), events: { subscribe: () => () => {} } },
      subagents: { listChildren: async (sid) => children.filter((c) => c.parent === sid) },
    },
    tools: (name) => (name === 'generate_image' ? { execute: () => new Promise((_, reject) => { draw = reject; }) } : undefined),
    deps: { complete: () => new Promise((resolve) => { think = resolve; }) },
  });
  t.after(env.stop);
  await env.on();
  const bot = env.api.store.save({ name: 'Coder', handle: 'coder', model: { provider: 'p', model: 'm' } });
  const { sessionId } = await env.post('open', { id: bot.id });
  const home = env.live.get(sessionId);
  assert.deepEqual(await env.busy(), []);

  home.status = 'running';
  assert.deepEqual(await env.busy(), [{ kind: 'chats', n: 1 }]);
  const refused = await env.start();
  assert.deepEqual([refused.ok, refused.why, refused.busy], [false, 'busy', [{ kind: 'chats', n: 1 }]]);
  home.status = 'idle';

  // A conversation that is no bot's may be calling a tool of Bots, or run on a coding agent it provides.
  const plain = env.makeAgent('session-plain');
  env.live.set('session-plain', plain);
  jobs.push({ owner: 'session-plain', status: 'running' });
  assert.deepEqual(await env.busy(), [], 'its dev server goes on without Bots');
  plain.status = 'running';
  assert.deepEqual(await env.busy(), [{ kind: 'chats', n: 1 }]);
  plain.status = 'idle';

  jobs.push({ owner: sessionId, status: 'running' }, { owner: sessionId, status: 'completed' });
  children.push({ parent: sessionId, activity: 'running' }, { parent: sessionId, activity: 'idle' });
  assert.deepEqual(await env.busy(), [{ kind: 'background', n: 2 }]);
  jobs.length = 0;
  children.length = 0;

  // A run that just ended, not yet written down.
  env.api.openTasks.set(sessionId, { s: sessionId });
  assert.deepEqual(await env.busy(), [{ kind: 'chats', n: 1 }]);
  env.api.openTasks.delete(sessionId);

  // A task counts from when it is queued until it ends or waits for a person; its conversation is not counted twice.
  const task = env.api.tickets.create({ botId: bot.id, title: 'Fix it', text: 'Fix it', requester: { kind: 'user' } });
  assert.deepEqual(await env.busy(), [{ kind: 'tasks', n: 1 }], 'queued');
  env.api.tickets.start(task.id, { sessionId: sessionIdFor(env, task) });
  assert.deepEqual(await env.busy(), [{ kind: 'tasks', n: 1 }], 'working, its conversation quiet for now');
  env.live.get(env.api.tickets.get(task.id).sessionId).status = 'running';
  assert.deepEqual(await env.busy(), [{ kind: 'tasks', n: 1 }]);
  env.live.get(env.api.tickets.get(task.id).sessionId).status = 'idle';
  env.api.tickets.addReport(task.id, { status: 'question', text: 'Blue or green?' });
  assert.deepEqual(await env.busy(), [], 'waiting for your answer');
  env.live.get(env.api.tickets.get(task.id).sessionId).status = 'running';
  env.api.tickets.end(task.id, { by: 'user', outcome: 'done' });
  assert.deepEqual(await env.busy(), [{ kind: 'tasks', n: 1 }], 'closed while its last run goes on');
  env.live.get(env.api.tickets.get(task.id).sessionId).status = 'idle';
  assert.deepEqual(await env.busy(), []);

  const drawn = env.post('avatar/generate', { id: bot.id }).catch(() => {});
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(await env.busy(), [{ kind: 'drawing', n: 1 }]);
  draw(new Error('refused'));
  await drawn;
  assert.deepEqual(await env.busy(), []);

  env.api.memory.addJournal({ bot: bot.id, task: 'x', trigger: 'user', title: 'Fix it', summary: 'Fixed it' });
  const dream = env.api.dream({ reason: 'manual' });
  assert.deepEqual(await env.busy(), [{ kind: 'memory', n: 1 }]);
  // The bot's notes, then the team's digest.
  for (let i = 0; i < 2; i += 1) {
    think({ text: '{}' });
    await new Promise((r) => setImmediate(r));
  }
  await dream;
  assert.deepEqual(await env.busy(), []);
  assert.equal((await env.start()).ok, true);
});

/** The Session of a task, live and idle. */
function sessionIdFor(env, task) {
  const id = `ticket-${task.id}`;
  env.live.set(id, env.makeAgent(id));
  return id;
}

test('what cannot be read counts as running', async (t) => {
  for (const [name, broken] of Object.entries({
    jobs: { jobs: { list() { throw new Error('no view'); }, events: { subscribe: () => () => {} } } },
    subagents: { subagents: { listChildren: async () => { throw new Error('no catalog'); } } },
  })) {
    const env = boot({ services: broken });
    t.after(env.stop);
    await env.on();
    const bot = env.api.store.save({ name: 'Coder', handle: 'coder' });
    assert.deepEqual(await env.busy(), [], `${name}: no conversation to ask about`);
    await env.post('open', { id: bot.id });
    assert.deepEqual(await env.busy(), [{ kind: 'unknown', n: 1 }], name);
    assert.equal((await env.start()).why, 'busy', name);
  }
  const env = boot();
  t.after(env.stop);
  await env.on();
  env.services.agents = undefined;
  assert.deepEqual(await env.busy(), [{ kind: 'unknown', n: 1 }], 'no conversations to be had');
});

test('the record says how it went to the Bots that comes next, whoever installed it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bots-auto-lib-'));
  const clock = { t: 1_000_000 };
  const as = (version) => createAutoUpdate(dir, { version, now: () => clock.t });
  const old = as('1.0.0');
  assert.deepEqual(old.start('1.1.0'), { ok: true });
  // The window that began it said nothing yet: the version that runs now does.
  const next = as('1.1.0');
  assert.deepEqual(next.last(), { from: '1.0.0', to: '1.1.0', at: 1_000_000, step: 'done' });
  next.finish({ to: '1.1.0', step: 'unknown', reason: 'connection lost' });
  assert.equal(next.last().step, 'done', 'an answer lost on the way changes nothing');
  assert.equal(as('1.2.0').last(), null, 'old news once another version is installed');
  next.dismiss();
  assert.equal(next.last(), null);

  // Installed over the running version (Harness without hot reload): done after a restart.
  assert.equal(next.start('1.2.0').ok, true);
  next.finish({ to: '1.2.0', step: 'done', restart: true });
  assert.deepEqual([next.last().step, next.last().restart], ['done', true]);
  assert.deepEqual([as('1.2.0').last().step, as('1.2.0').last().restart], ['done', undefined]);

  // The window went away for good: after a while that is said, and another version may be tried.
  const v12 = as('1.2.0');
  assert.equal(v12.start('1.3.0').ok, true);
  assert.equal(v12.last(), null);
  assert.equal(v12.start('1.4.0').why, 'installing');
  clock.t += LEASE_MS;
  assert.equal(v12.last().step, 'unknown');
  assert.equal(v12.start('1.3.0').why, 'tried');
  assert.equal(v12.start('1.4.0').ok, true);
  v12.finish({ to: '1.4.0', step: 'failed', reason: 'x'.repeat(5000) });
  assert.equal(v12.last().reason.length, 300);
  assert.equal(as('1.4.0').last(), null, 'installed by hand after that');

  // A file nobody can read is no record.
  writeFileSync(join(dir, 'auto-update.json'), '{');
  assert.deepEqual([v12.last(), v12.tried()], [null, '']);
  mkdirSync(join(dir, 'elsewhere'));
  assert.equal(createAutoUpdate(join(dir, 'new', 'home'), { version: '1.0.0' }).start('1.1.0').ok, true, 'the folder is made when it is missing');
});
