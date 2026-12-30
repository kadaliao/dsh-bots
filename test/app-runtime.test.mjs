/**
 * When local apps run (#129): not with a conversation, only once a bot calls one of their tools, and not for longer
 * than they are used. Harness, its scopes and its MCP client are stand-ins shaped like 0.3 to 0.4.1: a scope sees the
 * global tools and its own, a name is taken once per scope, and mounting the client waits for its connection.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'bots-app-runtime-'));
// Memory keeps its files under the home folder unless told otherwise.
process.env.HOME = mkdtempSync(join(tmpdir(), 'bots-app-runtime-home-'));
const { createAppRuntime, IDLE_MS, mcpOpener, START_LIMIT, STATEFUL_IDLE_MS } = await import('../lib/app-runtime.mjs');
const { apply } = await import('../index.js');

const settle = async (n = 30) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};

/** A clock the test moves. */
function fakeClock() {
  let at = 0;
  let seq = 0;
  const due = new Map();
  return {
    now: () => at,
    setTimeout: (fn, ms) => (due.set((seq += 1), { at: at + ms, fn }), seq),
    clearTimeout: (id) => void due.delete(id),
    async pass(ms) {
      const end = at + ms;
      for (;;) {
        const next = [...due].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        due.delete(next[0]);
        at = next[1].at;
        next[1].fn();
        await settle();
      }
      at = end;
      await settle();
    },
  };
}

/**
 * Harness's tool registry, scopes, prompt and resources, and its MCP client. `servers[name]` is what the app of that
 * server name does: `tools` (name → `{schema?, run?}`), `instructions`, `fail` (an error text), `wait` (a promise its start takes).
 */
function fakeMcp(servers) {
  const layers = new Map();
  const layer = (key) => layers.get(key) ?? layers.set(key, { tools: new Map(), sections: new Map(), resources: new Map() }).get(key);
  const put = (map, name, value, what) => {
    if (map.has(name)) throw new Error(`${what} "${name}" is already registered in this scope`);
    map.set(name, value);
    return () => void (map.get(name) === value && map.delete(name));
  };
  const services = (key) => ({
    tools: { register: (d) => put(layer(key).tools, d.name, d, 'tool'), restrict: () => () => {}, guard: () => () => {} },
    systemPrompt: {
      getSectionOrder: (name) => ({ MCP_SERVERS: 3100 })[name],
      section: (s) => put(layer(key).sections, s.name, s, 'section'),
      assemble: async ({ scope }) => ({ sections: [...layer(undefined).sections.values(), ...layer(scope).sections.values()].map((s) => ({ name: s.name, text: typeof s.text === 'function' ? s.text() : s.text })) }),
    },
    mcpResources: {
      register(server, provider) {
        const l = layer(key);
        const off = [put(l.resources, server, provider, 'server')];
        if (l.resources.size === 1) off.push(put(l.tools, 'list_mcp_resources', { name: 'list_mcp_resources', execute: async (args, exec) => layer(exec.agent).resources.get(args.server).request({ method: 'resources/list' }, exec) }, 'tool'));
        return () => off.forEach((f) => f());
      },
    },
  });
  /** Every process: `{server, config, state: 'starting' | 'up' | 'gone'}` */
  const processes = [];
  const seen = { together: 0, starting: 0 };
  const count = () => {
    seen.together = Math.max(seen.together, processes.filter((p) => p.state !== 'gone').length);
    seen.starting = Math.max(seen.starting, processes.filter((p) => p.state === 'starting').length);
  };
  const client = {
    name: 'mcp-client',
    async apply(ctx, config) {
      const name = config.serverName;
      const p = { server: name, config, state: 'starting', calls: [] };
      processes.push(p);
      count();
      const own = services(ctx.key);
      const undo = [];
      ctx.onDispose(async () => {
        await settle(3);
        undo.forEach((f) => f());
        p.state = 'gone';
      });
      p.die = () => undo.splice(0).forEach((f) => f());
      await servers[name].wait;
      await settle(2);
      if (servers[name].fail) throw new Error(`mcp-client(${name}): initial connection or tool synchronization failed`, { cause: new Error(servers[name].fail) });
      p.state = 'up';
      p.offer = () => {
        for (const [tool, t] of Object.entries(servers[name].tools)) {
          const pictures = new WeakMap();
          undo.push(own.tools.register({
            name: `mcp__${name}__${tool}`,
            description: `${tool} of ${name}.`,
            parameters: { type: 'object' },
            output: { schema: t.schema ?? { type: 'object' }, render: (_a, v) => [{ type: 'text', text: `${name} says ${v.text}` }] },
            async execute(args, exec) {
              p.calls.push(tool);
              if (exec) pictures.set(exec, `picture of ${args.q}`);
              return t.run ? t.run(args, exec, p) : { text: args.q };
            },
            projectContent: (exec) => pictures.get(exec),
          }));
        }
      };
      p.offer();
      undo.push(own.systemPrompt.section({ name: `mcp:${name}`, order: 3100, text: () => servers[name].instructions ?? '' }));
      undo.push(own.mcpResources.register(name, { request: async (r) => ({ server: name, method: r.method }) }));
    },
  };
  const createScope = (_ctx, key) => {
    const off = [];
    let done;
    const ctx = { key, onDispose: (f) => off.push(f), plugin: (plugin, config) => ({ then: (a, b) => plugin.apply(ctx, config).then(a, b) }) };
    return { ctx, dispose: () => (done ??= Promise.all(off.map((f) => f())).then(() => {})) };
  };
  return {
    client,
    createScope,
    processes,
    seen,
    layer,
    services,
    up: (server) => processes.filter((p) => p.state === 'up' && (!server || p.server === server)),
    visible: (key) => new Map([...layer(undefined).tools, ...(key ? layer(key).tools : [])]),
  };
}

function runtime(servers, { file = join(mkdtempSync(join(tmpdir(), 'app-tools-')), 'app-tools.json'), busy = new Set(), clock = fakeClock(), secrets } = {}) {
  const mcp = fakeMcp(servers);
  const warned = [];
  const rt = createAppRuntime({
    file,
    open: mcpOpener({ ctx: { get: (name) => mcp.services(undefined)[name] }, client: mcp.client, createScope: mcp.createScope, definitions: (key) => [...mcp.visible(key).values()] }),
    busy: (id) => busy.has(id),
    warn: (line) => warned.push(line),
    secrets,
    ...clock,
  });
  const agents = new Map();
  /** Connect an app to a conversation; what the conversation then sees. */
  const attach = (sessionId, serverName, { key = 'v1', env = {}, stateful } = {}) => {
    if (!agents.has(sessionId)) agents.set(sessionId, { id: sessionId });
    const agent = agents.get(sessionId);
    const s = mcp.services(agent);
    return rt.attach({ sessionId, config: { serverName, transport: 'stdio', command: serverName, env }, key, label: serverName, stateful, scope: { tools: s.tools, prompts: s.systemPrompt, resources: s.mcpResources } });
  };
  const toolsOf = (sessionId) => [...mcp.layer(agents.get(sessionId)).tools.keys()].filter((n) => n.startsWith('mcp__'));
  const tool = (sessionId, name) => mcp.layer(agents.get(sessionId)).tools.get(name);
  const call = (sessionId, name, args = { q: 'hi' }, exec = { agent: agents.get(sessionId) }) => tool(sessionId, name).execute(args, exec);
  return { rt, mcp, file, clock, busy, warned, agents, attach, toolsOf, tool, call };
}
/** A runtime whose apps were asked for their tools in an earlier run. */
async function known(servers, options) {
  const first = runtime(servers, options);
  for (const name of Object.keys(servers)) first.attach('earlier', name);
  await settle(80);
  await first.rt.close();
  return runtime(servers, { ...options, file: first.file });
}

test('conversations load without starting an app; the first call starts one process, for that conversation alone', async () => {
  const r = await known({ search: { tools: { find: {} } }, notes: { tools: { add: {} } } });
  for (const s of ['home', 'ticket-1', 'ticket-2']) for (const app of ['search', 'notes']) r.attach(s, app);
  await settle();
  assert.equal(r.mcp.processes.length, 0);
  assert.deepEqual(r.toolsOf('home'), ['mcp__search__find', 'mcp__notes__add']);
  // Two calls of one step: one process.
  const both = await Promise.all([r.call('home', 'mcp__search__find', { q: 'a' }), r.call('home', 'mcp__search__find', { q: 'b' })]);
  assert.deepEqual(both, [{ text: 'a' }, { text: 'b' }]);
  assert.deepEqual(r.mcp.processes.map((p) => [p.server, p.state]), [['search', 'up']]);
  await r.call('home', 'mcp__search__find');
  assert.equal(r.mcp.processes.length, 1);
  await r.call('ticket-1', 'mcp__search__find');
  assert.equal(r.mcp.processes.length, 2);
});

test('an app whose tools are not known is started once to ask, few at a time, whatever the number of conversations', async () => {
  const servers = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((n) => [n, { tools: { go: {} } }]));
  const r = runtime(servers);
  for (let i = 0; i < 6; i += 1) for (const n of Object.keys(servers)) r.attach(`s${i}`, n);
  await settle(150);
  assert.equal(r.mcp.processes.length, 5);
  assert.ok(r.mcp.seen.together <= START_LIMIT, `${r.mcp.seen.together} at once`);
  assert.deepEqual(r.mcp.up(), []);
  assert.equal(r.toolsOf('s5').length, 5);
  // Kept for the next start, and nothing of the configuration with it.
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(r.file, 'utf8')).apps), ['a', 'b', 'c', 'd', 'e']);
});

test('calls start few apps at a time, and go before the asking for tools', async () => {
  const slow = Promise.withResolvers();
  const r = await known({ a: { tools: { go: {} } }, b: { tools: { go: {} } }, c: { tools: { go: {} } } });
  for (const n of ['a', 'b', 'c']) r.attach('home', n);
  const servers = { x: { tools: { go: {} }, wait: slow.promise }, y: { tools: { go: {} }, wait: slow.promise }, z: { tools: { go: {} } }, a: { tools: { go: {} } } };
  const asked = runtime(servers, { file: r.file });
  for (const n of ['x', 'y', 'z', 'a']) asked.attach('home', n);
  const called = asked.call('home', 'mcp__a__go');
  await settle();
  assert.deepEqual(asked.mcp.processes.map((p) => p.server), ['x', 'y']);
  slow.resolve();
  await called;
  assert.deepEqual(asked.mcp.processes.map((p) => p.server).slice(0, 3), ['x', 'y', 'a']);
  await Promise.all(['a', 'b', 'c'].map((n) => r.call('home', `mcp__${n}__go`)));
  assert.equal(r.mcp.seen.starting, START_LIMIT);
});

test('an app not used for a while stops, not while it is called or its conversation is at work, and the next call starts it again', async () => {
  const job = Promise.withResolvers();
  const r = await known({ search: { tools: { find: {}, wait: { run: () => job.promise } } } });
  r.attach('home', 'search');
  await r.call('home', 'mcp__search__find');
  await r.clock.pass(IDLE_MS - 1);
  assert.equal(r.mcp.up().length, 1);
  const long = r.call('home', 'mcp__search__wait');
  await r.clock.pass(3 * IDLE_MS);
  assert.equal(r.mcp.up().length, 1, 'a call under way');
  job.resolve({ text: 'done' });
  await long;
  r.busy.add('home');
  await r.clock.pass(IDLE_MS + 1);
  assert.equal(r.mcp.up().length, 1, 'a turn under way');
  r.busy.clear();
  await r.clock.pass(IDLE_MS + 1);
  assert.equal(r.mcp.up().length, 0);
  // The conversation keeps the very same tools: nothing changes for the model.
  assert.deepEqual(r.toolsOf('home'), ['mcp__search__find', 'mcp__search__wait']);
  assert.deepEqual(await r.call('home', 'mcp__search__find', { q: 'again' }), { text: 'again' });
  assert.equal(r.mcp.processes.length, 2);
});

test('an app that keeps something open between calls stays longer, and past the end of its task', async () => {
  const r = await known({ browser: { tools: { open: {} } }, search: { tools: { find: {} } } });
  r.attach('ticket-1', 'browser', { stateful: true });
  r.attach('ticket-1', 'search');
  await r.call('ticket-1', 'mcp__browser__open');
  await r.call('ticket-1', 'mcp__search__find');
  r.busy.add('ticket-1');
  r.rt.release('ticket-1');
  await settle();
  assert.equal(r.mcp.up().length, 2, 'the turn is not over');
  r.busy.clear();
  r.rt.release('ticket-1');
  await settle();
  assert.deepEqual(r.mcp.up().map((p) => p.server), ['browser']);
  await r.clock.pass(STATEFUL_IDLE_MS - 1);
  assert.equal(r.mcp.up().length, 1);
  await r.clock.pass(2);
  assert.equal(r.mcp.up().length, 0);
});

test('a changed key: the old process is gone before the new one starts, with the new configuration', async () => {
  const r = await known({ search: { tools: { find: {} } } });
  const detach = r.attach('home', 'search', { env: { KEY: 'old' } });
  await r.call('home', 'mcp__search__find');
  const old = r.tool('home', 'mcp__search__find');
  detach();
  assert.deepEqual(r.toolsOf('home'), []);
  r.attach('home', 'search', { key: 'v2', env: { KEY: 'new' } });
  await settle(80);
  assert.deepEqual(r.toolsOf('home'), ['mcp__search__find']);
  await r.call('home', 'mcp__search__find');
  assert.equal(r.mcp.seen.together, 1);
  assert.deepEqual(r.mcp.processes.map((p) => p.config.env.KEY), ['old', 'new', 'new']);
  await assert.rejects(old.execute({ q: 'x' }, {}), /no longer connected/);
});

test('settings changed while several apps are being started again: none waits for another forever', async () => {
  const names = ['a', 'b', 'c'];
  const r = await known(Object.fromEntries(names.map((n) => [n, { tools: { go: {} } }])));
  const detach = names.map((n) => r.attach('home', n));
  await Promise.all(names.map((n) => r.call('home', `mcp__${n}__go`)));
  r.rt.release('home');
  // Each call waits for the process that is stopping, and is overtaken by the change.
  const calls = Promise.allSettled(names.map((n) => r.call('home', `mcp__${n}__go`)));
  detach.forEach((off) => off());
  for (const n of names) r.attach('home', n, { key: 'v2' });
  assert.deepEqual((await calls).map((c) => c.status), ['rejected', 'rejected', 'rejected']);
  await settle(150);
  assert.deepEqual(r.toolsOf('home').sort(), names.map((n) => `mcp__${n}__go`));
  assert.equal(r.mcp.up().length, 0);
});

test('an app that does not start says why to the bot, without its key, and is tried again by the next call', async () => {
  const servers = { search: { tools: { find: {} } } };
  const r = await known(servers, { secrets: () => ['sk_test_0123456789'] });
  r.attach('home', 'search');
  servers.search.fail = 'refused: sk_test_0123456789 is no key';
  await assert.rejects(r.call('home', 'mcp__search__find'), (e) => /^search did not start: refused: <token> is no key\. /.test(e.message));
  await settle();
  assert.equal(r.mcp.processes.at(-1).state, 'gone');
  delete servers.search.fail;
  assert.deepEqual(await r.call('home', 'mcp__search__find'), { text: 'hi' });
});

test('an app that could not be asked for its tools is asked again: twice by itself, then when its conversation works', async () => {
  const servers = { search: { tools: { find: {} }, fail: 'spawn npx ENOENT' } };
  const r = runtime(servers);
  r.attach('home', 'search');
  await settle();
  assert.match(r.warned[0], /search could not be asked for its tools: spawn npx ENOENT/);
  r.rt.wake('home');
  await settle();
  assert.equal(r.mcp.processes.length, 1, 'not at every turn');
  await r.clock.pass(10 * 60_000);
  assert.equal(r.mcp.processes.length, 3);
  assert.deepEqual(r.toolsOf('home'), []);
  delete servers.search.fail;
  r.rt.wake('home');
  await settle();
  assert.deepEqual(r.toolsOf('home'), ['mcp__search__find']);
  assert.equal(r.mcp.up().length, 0);
});

test('a process that died for good is replaced within the call', async () => {
  const r = await known({ search: { tools: { find: {} } } });
  r.attach('home', 'search');
  await r.call('home', 'mcp__search__find');
  r.mcp.processes[0].die();
  assert.deepEqual(await r.call('home', 'mcp__search__find', { q: 'back' }), { text: 'back' });
  assert.deepEqual(r.mcp.processes.map((p) => p.state), ['gone', 'up']);
});

test('an updated app: what changed is offered from the next step, the rest stays the same definition', async () => {
  const servers = { search: { tools: { find: {}, old: {}, count: {} } } };
  const r = await known(servers);
  r.attach('home', 'search');
  r.attach('ticket-1', 'search');
  const find = r.tool('home', 'mcp__search__find');
  servers.search.tools = { find: {}, count: { schema: { type: 'number' } }, fresh: {} };
  await assert.rejects(r.call('home', 'mcp__search__old'), /no longer has the tool mcp__search__old/);
  assert.equal(r.tool('home', 'mcp__search__find'), find);
  for (const s of ['home', 'ticket-1']) assert.deepEqual(r.toolsOf(s).sort(), ['mcp__search__count', 'mcp__search__find', 'mcp__search__fresh']);
  assert.equal(r.mcp.processes[0].calls.length, 0);

  // Its result would be refused by Harness, checked against the definition that was called: nothing is done.
  const stale = await known({ search: { tools: { count: {} } } });
  stale.attach('home', 'search');
  const before = stale.tool('home', 'mcp__search__count');
  const changed = runtime({ search: { tools: { count: { schema: { type: 'number' } } } } }, { file: stale.file });
  changed.attach('home', 'search');
  await assert.rejects(changed.call('home', 'mcp__search__count'), /answers differently now\. Nothing was done/);
  assert.equal(changed.mcp.processes[0].calls.length, 0);
  assert.deepEqual(changed.tool('home', 'mcp__search__count').output.schema, { type: 'number' });
  assert.deepEqual(before.output.schema, { type: 'object' });
  assert.deepEqual(await changed.call('home', 'mcp__search__count'), { text: 'hi' });
});

test('results, pictures, instructions and resources come through as from an app that was always on', async () => {
  const r = await known({ search: { tools: { find: {} }, instructions: '### MCP server: search\nAsk short.' } });
  // Another server of that name, connected in Harness itself, is not this app.
  r.mcp.services(undefined).tools.register({ name: 'mcp__search__global', description: 'x', output: { schema: {} } });
  r.attach('home', 'search');
  const agent = r.agents.get('home');
  const section = r.mcp.layer(agent).sections.get('mcp:search');
  assert.deepEqual([section.text(), section.order, section.interpolate], ['### MCP server: search\nAsk short.', 3100, false]);
  assert.equal(r.mcp.processes.length, 0);
  const t = r.tool('home', 'mcp__search__find');
  const exec = { agent };
  const value = await t.execute({ q: 'cats' }, exec);
  assert.deepEqual(t.output.render({}, value), [{ type: 'text', text: 'search says cats' }]);
  assert.equal(t.projectContent(exec, { value }), 'picture of cats');
  assert.equal(t.projectContent({}, { value }), undefined);
  assert.deepEqual(r.toolsOf('home'), ['mcp__search__find']);
  await r.clock.pass(IDLE_MS + 1);
  assert.deepEqual(await r.mcp.layer(agent).resources.get('search').request({ method: 'resources/list' }, exec), { server: 'search', method: 'resources/list' });
  assert.equal(r.mcp.processes.length, 2);
});

test('a stopped turn does not wait for an app to start; what was starting is kept for the next call, or stops', async () => {
  const slow = Promise.withResolvers();
  const servers = { search: { tools: { find: {} } } };
  const r = await known(servers);
  r.attach('home', 'search');
  servers.search.wait = slow.promise;
  const stop = new AbortController();
  const called = r.call('home', 'mcp__search__find', { q: 'x' }, { signal: stop.signal });
  await settle();
  stop.abort(new Error('stopped by the user'));
  await assert.rejects(called, /stopped by the user/);
  slow.resolve();
  await settle();
  assert.equal(r.mcp.up().length, 1);
  await r.clock.pass(IDLE_MS + 1);
  assert.equal(r.mcp.up().length, 0);
});

test('closing ends every process, starting ones too, before it is done; none starts after', async () => {
  const slow = Promise.withResolvers();
  const servers = { search: { tools: { find: {} } }, notes: { tools: { add: {} } } };
  const r = await known(servers);
  for (const n of ['search', 'notes']) r.attach('home', n);
  await r.call('home', 'mcp__search__find');
  servers.notes.wait = slow.promise;
  const add = r.tool('home', 'mcp__notes__add');
  const waiting = assert.rejects(add.execute({}, {}));
  await settle();
  assert.equal(r.mcp.processes.length, 2);
  await r.rt.close();
  assert.deepEqual(r.mcp.processes.map((p) => p.state), ['gone', 'gone']);
  slow.resolve();
  await waiting;
  assert.deepEqual(r.toolsOf('home'), []);
  r.attach('late', 'search');
  await assert.rejects(r.call('late', 'mcp__search__find'), /Bots is stopping/);
  assert.equal(r.mcp.processes.length, 2);
});

test('a damaged list of tools is read as none', async () => {
  const r = await known({ search: { tools: { find: {} } } });
  writeFileSync(r.file, '{"apps": ');
  const again = runtime({ search: { tools: { find: {} } } }, { file: r.file });
  again.attach('home', 'search');
  await settle(60);
  assert.deepEqual(again.toolsOf('home'), ['mcp__search__find']);
});

// --- with the plugin ------------------------------------------------------------------------

/** Harness with Bots in it: `load(id)` brings up the conversation of that id. */
function harness(mcp, clock = fakeClock()) {
  const listeners = {};
  const effects = [];
  const agents = new Map();
  const direct = [];
  const services = { agents: { get: (id) => agents.get(id), list: () => [...agents.values()] } };
  const ctx = {
    tools: { register: () => () => {}, visible: (key) => mcp.visible(key) },
    effect: (fn) => effects.push(fn()),
    on: (name, fn) => (listeners[name] ??= []).push(fn),
    get: (name) => services[name] ?? mcp.services(undefined)[name],
    inject: (names, fn) => void (names.includes('agents') && fn({ ...ctx, agents: services.agents })),
    logger: { warn() {}, info() {}, debug() {} },
  };
  const emit = (name, payload) => (listeners[name] ?? []).forEach((fn) => fn(payload));
  const load = (id) => {
    const agent = { id, status: 'idle', session: { id } };
    agent.ctx = { get: (name) => mcp.services(agent)[name], plugin: (_client, config) => (direct.push(config.serverName), { dispose() {} }) };
    agents.set(id, agent);
    emit('agent/created', { agent });
    return agent;
  };
  const boot = () => apply(ctx, {}, { mcp: { client: mcp.client, createScope: mcp.createScope }, prices: false, sweep: false, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, platform: 'darwin' });
  const unload = () => Promise.all(effects.splice(0).map((off) => (typeof off === 'function' ? off() : undefined)));
  return { ctx, agents, direct, emit, load, boot, unload, tools: (agent) => [...mcp.layer(agent).tools.keys()].filter((n) => n.startsWith('mcp__')) };
}

test('the plugin: reloading it starts no app in any conversation, and the last version leaves no process behind', async () => {
  const servers = { tavily: { tools: { search: {} } }, memory: { tools: { add: {} } }, exa: { tools: { search: {} } } };
  const mcp = fakeMcp(servers);
  const h = harness(mcp);
  let api = h.boot();
  const apps = [
    api.library.save({ template: 'tavily', name: 'Tavily', serverName: 'tavily', values: { TAVILY_API_KEY: 'tvly-0123456789' } }),
    api.library.save({ template: 'memory', name: 'Memory', serverName: 'memory' }),
    api.library.save({ template: 'exa', name: 'Exa', serverName: 'exa' }),
    api.library.save({ template: 'brave-search', name: 'Brave', serverName: 'brave' }),
  ];
  const connections = apps.map((a) => ({ app: a.id }));
  const ids = ['Forge', 'Scout', 'Quill'].map((name) => api.store.save({ name, sessionId: `home-${name}`, connections }).id);
  for (const name of ['Forge', 'Scout', 'Quill']) h.load(`home-${name}`);
  await settle(120);
  // Each local app was asked for its tools once, though Memory has a file per bot; the remote one is connected as before.
  assert.deepEqual(mcp.processes.map((p) => p.server).sort(), ['memory', 'tavily']);
  assert.deepEqual(h.direct, ['exa', 'exa', 'exa']);
  const forge = h.agents.get('home-Forge');
  assert.deepEqual(h.tools(forge), ['mcp__tavily__search', 'mcp__memory__add']);
  // Without its key an app has no tools, and is not started.
  assert.equal(mcp.processes.some((p) => p.server === 'brave'), false);

  await mcp.layer(forge).tools.get('mcp__memory__add').execute({ q: 'x' }, { agent: forge });
  assert.match(mcp.up()[0].config.env.MEMORY_FILE_PATH, /forge\.jsonl$/);
  assert.equal(mcp.up().length, 1);
  await h.unload();
  assert.equal(mcp.up().length, 0, 'unloading waits for it');

  // The next version, with every conversation still loaded.
  const before = mcp.processes.length;
  api = h.boot();
  await settle(120);
  assert.equal(mcp.processes.length, before);
  assert.deepEqual(h.tools(forge), ['mcp__tavily__search', 'mcp__memory__add']);

  // A new key: the tools are asked for again, once, with it.
  api.library.save({ id: apps[0].id, values: { TAVILY_API_KEY: 'tvly-9876543210' } });
  await settle(120);
  assert.deepEqual(mcp.processes.slice(before).map((p) => p.config.env.TAVILY_API_KEY), ['tvly-9876543210']);
  // Disconnected: the tools go.
  api.store.save({ id: ids[0], connections: [] });
  assert.deepEqual(h.tools(forge), []);
  assert.doesNotMatch(readFileSync(join(process.env.DSH_HOME, 'cache', 'bots', 'app-tools.json'), 'utf8'), /tvly-/);
});

test('the plugin: an app stops with its task, and with a conversation Harness lets go of', async () => {
  const mcp = fakeMcp({ tavily: { tools: { search: {} } } });
  const h = harness(mcp);
  const api = h.boot();
  const app = api.library.list().find((a) => a.serverName === 'tavily');
  const bot = api.store.save({ name: 'Smith', sessionId: 'home-Smith', connections: [{ app: app.id }] });
  const t = api.tickets.create({ botId: bot.id, title: 'Look it up', body: 'Look it up', requester: { kind: 'user' } });
  api.tickets.patch(t.id, { sessionId: `ticket-${t.id}` });
  const task = h.load(`ticket-${t.id}`);
  const home = h.load('home-Smith');
  const use = (agent) => mcp.layer(agent).tools.get('mcp__tavily__search').execute({ q: 'x' }, { agent });
  await use(task);
  await use(home);
  assert.equal(mcp.up().length, 2);
  task.status = 'running';
  api.tickets.end(t.id, { by: 'worker', outcome: 'done' });
  task.status = 'idle';
  h.emit('agent/status', { agent: task, status: 'idle' });
  await settle();
  assert.equal(mcp.up().length, 1, 'the task is over');
  h.agents.delete('home-Smith');
  h.emit('agent/disposed', { agent: home });
  await settle();
  assert.equal(mcp.up().length, 0, 'the conversation is gone');
  await h.unload();
});

test('the plugin: the folder of a Memory file is made before the app starts, not by looking at the state', async () => {
  const mcp = fakeMcp({ notes: { tools: { add: {} } } });
  const h = harness(mcp);
  const api = h.boot();
  const app = api.library.save({ template: 'memory', name: 'Notes', serverName: 'notes' });
  api.store.save({ name: 'Nora', sessionId: 'home-Nora', connections: [{ app: app.id }] });
  const folder = join(process.env.HOME, '.dsh', 'bots', 'memory');
  rmSync(folder, { recursive: true, force: true });
  assert.equal(api.state().apps.find((a) => a.id === app.id).issue, '');
  assert.equal(existsSync(folder), false);
  const nora = h.load('home-Nora');
  assert.equal(statSync(folder).isDirectory(), true);
  await settle(60);
  // Gone again before a call starts the app.
  rmSync(folder, { recursive: true });
  await mcp.layer(nora).tools.get('mcp__notes__add').execute({ q: 'x' }, { agent: nora });
  assert.equal(mcp.up()[0].config.env.MEMORY_FILE_PATH, join(folder, 'nora.jsonl'));
  assert.equal(statSync(folder).isDirectory(), true);
  await h.unload();
});

test('the plugin: a Memory file that cannot be written keeps the app off and says why, until it can', async () => {
  const mcp = fakeMcp({ diary: { tools: { add: {} } } });
  const h = harness(mcp);
  const api = h.boot();
  const dir = mkdtempSync(join(tmpdir(), 'bots-diary-'));
  const app = api.library.save({ template: 'memory', name: 'Diary', serverName: 'diary', values: { MEMORY_FILE_PATH: join(dir, 'ok', '{bot}.jsonl') } });
  const bots = ['Ida', 'Otto'].map((name) => api.store.save({ name, sessionId: `home-${name}`, connections: [{ app: app.id }] }));
  const ida = h.load('home-Ida');
  await settle(60);
  const started = mcp.processes.length;
  const issues = () => {
    const s = api.state();
    return [s.apps.find((a) => a.id === app.id).issue, ...bots.map((b) => s.bots.find((x) => x.id === b.id).appIssues[app.id])];
  };
  assert.deepEqual(issues(), ['', undefined, undefined]);

  // The folder it should be in is a file.
  writeFileSync(join(dir, 'taken'), 'x');
  api.library.save({ id: app.id, values: { MEMORY_FILE_PATH: join(dir, 'taken', '{bot}.jsonl') } });
  await settle(60);
  const [onApp, onIda, onOtto] = issues();
  assert.ok(onIda.startsWith(`Memory cannot write ${join(dir, 'taken', 'ida.jsonl')}: E`), onIda);
  assert.equal(onApp, onIda);
  assert.equal(onOtto, undefined, 'its conversation is not loaded: nothing was tried for it');
  assert.equal(mcp.processes.length, started, 'not started');

  // Another place: what was wrong with the last one is not said any more.
  api.library.save({ id: app.id, values: { MEMORY_FILE_PATH: join(dir, 'other', '{bot}.jsonl') } });
  assert.deepEqual(issues(), ['', undefined, undefined]);
  await settle(60);

  // It breaks once the tools are known: the bot is told why, and the next call after it is mended works.
  rmSync(join(dir, 'other'), { recursive: true });
  writeFileSync(join(dir, 'other'), 'x');
  const add = () => mcp.layer(ida).tools.get('mcp__diary__add').execute({ q: 'x' }, { agent: ida });
  await assert.rejects(add(), /Diary did not start: Memory cannot write .*ida\.jsonl: E.*tell the user/);
  assert.match(issues()[1], /cannot write/);
  assert.equal(mcp.up().length, 0);
  rmSync(join(dir, 'other'));
  await add();
  assert.deepEqual(issues(), ['', undefined, undefined]);
  await h.unload();
});

test('the plugin: an app started with the conversation stays off as well when its file cannot be written', async () => {
  // A Harness without scopes of a plugin's own.
  const h = harness({ ...fakeMcp({}), createScope: undefined });
  const api = h.boot();
  const dir = mkdtempSync(join(tmpdir(), 'bots-direct-'));
  writeFileSync(join(dir, 'taken'), 'x');
  const apps = ['taken', 'fine'].map((folder) => api.library.save({ template: 'memory', name: folder, serverName: folder, values: { MEMORY_FILE_PATH: join(dir, folder, 'all.jsonl') } }));
  const bot = api.store.save({ name: 'Dora', sessionId: 'home-Dora', connections: apps.map((a) => ({ app: a.id })) });
  h.load('home-Dora');
  assert.deepEqual(h.direct, ['fine']);
  assert.deepEqual(Object.keys(api.state().bots.find((b) => b.id === bot.id).appIssues), [apps[0].id]);
  await h.unload();
});
