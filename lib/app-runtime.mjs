/**
 * When the local apps of the bots run (#129).
 *
 * A local app (a stdio MCP server) is a process, and a team has many conversations: started with each of them, every
 * bot's home, task and thread kept a set of processes of its own, all started at once when the plugin was reloaded.
 * Here a conversation only gets the app's tools, from the list the app gave last time (`app-tools.json`); the process
 * starts when one of them is first called, and stops when it was not used for a while. An app whose tools are not
 * known yet is started once for all conversations, to ask for them.
 *
 * The process is Harness's own MCP client, mounted in a scope no conversation sees (`mcpOpener`). The tools a
 * conversation has are stand-ins of the same names, registered in its own scope, so Harness's limits, guards and
 * approvals apply to them before anything starts; each hands its call to the client's tool.
 *
 * Remote apps (Streamable HTTP) have no process, and are not run here.
 *
 * @module @kadaliao/dsh-bots/lib/app-runtime
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { scrub } from './activity.mjs';

/** Apps starting at the same time, over all conversations; those already started do not count. */
export const START_LIMIT = 2;
/** How long an app may take to start: `npx` and `uvx` may have to download it first. */
export const START_MS = 120_000;
/** An app nobody called for this long is stopped, unless its conversation is at work. */
export const IDLE_MS = 10 * 60_000;
/** The same for an app that keeps something open between calls (a browser and its pages), and for one nothing is known about. */
export const STATEFUL_IDLE_MS = 60 * 60_000;
const STATEFUL = new Set(['playwright', 'mcp-stdio']);
/** When an app that could not be asked for its tools is asked again. Then the next turn of its conversations asks, at most once a minute. */
const RETRY_MS = [15_000, 60_000];
const ASK_AGAIN_MS = 60_000;
const INSTRUCTIONS_MS = 5_000;
/** Where Harness puts the instructions of MCP servers in the system prompt, when it cannot say. */
const INSTRUCTIONS_ORDER = 3100;
const RESOURCE_TOOLS = { 'resources/list': 'list_mcp_resources', 'resources/templates/list': 'list_mcp_resource_templates', 'resources/read': 'read_mcp_resource' };

export const keepsState = (template) => STATEFUL.has(template);

/**
 * Opens one app: Harness's MCP client in a private scope.
 * @param {object} io
 * @param {object} io.ctx - the plugin's context: what is still open goes with the plugin
 * @param {object} io.client - the MCP client plugin
 * @param {Function} io.createScope - Harness's (dsh-scope)
 * @param {(scope?: object) => object[]} io.definitions - the tool definitions a scope sees; those of no scope without one
 */
export function mcpOpener({ ctx, client, createScope, definitions }) {
  return (config) => {
    const key = { id: `bots-app:${config.serverName}` };
    const scope = createScope(ctx, key);
    const prefix = `mcp__${config.serverName}__`;
    return {
      // One try, that says why it failed; the client's own reconnecting is for a connection that was up.
      ready: (async () => void (await scope.ctx.plugin(client, { ...config, failOnStartupError: true })))(),
      /** The app's tools now; none once its connection is lost for good. */
      tools() {
        // The scope sees Harness's global tools as well: another server of this name may be among them.
        const shared = new Set(definitions());
        return definitions(key).filter((d) => d.name.startsWith(prefix) && !shared.has(d));
      },
      /** What the server says about itself, as Harness puts it in the system prompt; '' for none. */
      async instructions() {
        // `toolStep`: the tools are not asked for, and a scope that is no conversation has no registry to give them.
        const prompt = await ctx.get('systemPrompt').assemble({ scope: key, toolStep: { agent: key, declarations: [] } });
        return String(prompt.sections.find((s) => s.name === `mcp:${config.serverName}`)?.text ?? '');
      },
      /** A resource request of a conversation (Harness's `McpResourceProvider`), answered by this app. */
      async request({ method, ...args }, exec) {
        const tool = definitions(key).find((d) => d.name === RESOURCE_TOOLS[method]);
        if (!tool) throw new Error(`${config.serverName} offers no resources`);
        // Harness finds the server by the conversation that asks: here, by this scope.
        return tool.execute({ server: config.serverName, ...args }, Object.create(exec, { agent: { value: key, enumerable: true } }));
      },
      close: () => scope.dispose(),
    };
  };
}

/** What is kept of a tool: enough to offer it without its app. */
const plain = (d) => JSON.parse(JSON.stringify({ name: d.name, description: d.description ?? '', parameters: d.parameters, output: d.output?.schema }));
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** `promise`, or an error after `ms`. */
function within(promise, ms, what, timers) {
  return new Promise((resolve, reject) => {
    const t = timers.set(() => reject(new Error(`${what} within ${Math.round(ms / 1000)} s`)), ms);
    t?.unref?.();
    promise.then(resolve, reject).finally(() => timers.clear(t));
  });
}

/** `promise`, or the reason of `signal` as soon as it is aborted. */
function unlessAborted(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason ?? new Error('aborted'));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * @param {object} io
 * @param {string} io.file - where the tools of each app are kept (`app-tools.json`)
 * @param {(config: object) => {ready: Promise<void>, tools: () => object[], instructions: () => Promise<string>, request: Function, close: () => Promise<void>}} io.open
 * @param {(sessionId: string) => boolean} [io.busy] - whether a conversation is at work: its apps are not stopped then
 * @param {(line: string) => void} [io.warn]
 * @param {() => string[]} [io.secrets] - the keys of the apps, kept out of what is said about them
 */
export function createAppRuntime({ file, open, busy = () => false, warn = () => {}, secrets = () => [], now = Date.now, setTimeout: set = setTimeout, clearTimeout: clear = clearTimeout }) {
  const timers = { set, clear };
  /** server name → `{key, tools, instructions}` as the app of that configuration (`key`) gave them */
  const known = new Map();
  try {
    for (const [server, entry] of Object.entries(JSON.parse(readFileSync(file, 'utf8')).apps)) if (Array.isArray(entry?.tools)) known.set(server, entry);
  } catch {
    // Not there yet, or damaged: each app is asked again.
  }
  /** The apps of the conversations that are loaded. */
  const attached = new Set();
  /** Every process there is, starting or stopping included. */
  const live = new Set();
  /** `<session>\n<server>` → when the last process of that app in that conversation is gone */
  const leaving = new Map();
  /** `<server>\n<key>` → the asking for its tools: `{tries, at, job, timer}` */
  const asking = new Map();
  let closed = false;

  // --- starting and stopping processes ---------------------------------------------------
  const calls = [];
  const lookups = [];
  let starting = 0;
  /** Run `job` when fewer than START_LIMIT others do. A bot waiting for its call goes before the asking for tools. */
  function turn(job, queue) {
    return new Promise((resolve, reject) => {
      const run = async () => {
        starting += 1;
        try {
          resolve(await job());
        } catch (error) {
          reject(error);
        } finally {
          starting -= 1;
          (calls.shift() ?? lookups.shift())?.();
        }
      };
      if (starting < START_LIMIT) void run();
      else queue.push(run);
    });
  }
  async function stop(conn) {
    try {
      await conn.close();
    } catch (error) {
      warn(`stopping an app: ${error?.message ?? error}`);
    } finally {
      live.delete(conn);
    }
  }
  /** A process of the app that answers, and what it offers. */
  async function start({ config, prepare }) {
    if (closed) throw new Error('Bots is stopping');
    prepare?.();
    const conn = open(config);
    live.add(conn);
    try {
      await within(conn.ready, START_MS, 'no answer', timers);
      const tools = conn.tools().map(plain);
      const instructions = await within(conn.instructions(), INSTRUCTIONS_MS, 'no instructions', timers).catch(() => '');
      return { conn, offer: { tools, instructions } };
    } catch (error) {
      await stop(conn);
      throw error;
    }
  }
  const why = (error) => scrub(error?.cause?.message ?? error?.message ?? error, secrets());

  // --- the tools of an app ---------------------------------------------------------------
  const offerOf = (a) => (known.get(a.server)?.key === a.key ? known.get(a.server) : undefined);
  /** Note what an app offers, and give it to every conversation connected to it. */
  function learn(a, offer) {
    const before = offerOf(a);
    if (before && sameJson([before.tools, before.instructions], [offer.tools, offer.instructions])) return;
    known.set(a.server, { key: a.key, ...offer });
    // An app that says it has none is asked again next time.
    if (offer.tools.length) {
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(`${file}.tmp`, JSON.stringify({ apps: Object.fromEntries([...known].filter(([, e]) => e.tools.length)) }), { encoding: 'utf8', mode: 0o600 });
        renameSync(`${file}.tmp`, file);
      } catch (error) {
        warn(`keeping the tools of ${a.label}: ${error?.message ?? error}`);
      }
    }
    for (const b of attached) if (b.server === a.server && b.key === a.key) b.offer();
  }
  /** Start an app only to ask for its tools; once, however many conversations are connected to it. */
  function ask(a) {
    const id = `${a.server}\n${a.key}`;
    const s = asking.get(id) ?? { tries: 0, at: -Infinity };
    if (closed || s.job || s.timer) return;
    asking.set(id, s);
    const job = async () => {
      const one = [...attached].find((b) => b.server === a.server && b.key === a.key);
      // Disconnected, or used by a bot, while this waited.
      if (!one || offerOf(one)?.tools.length) return;
      s.at = now();
      const { conn, offer } = await start(one);
      learn(one, offer);
      await stop(conn);
    };
    // After a changed key, once the process with the old one is gone. Waited for before its turn: that process may need one.
    s.job = Promise.resolve(leaving.get(`${a.sessionId}\n${a.server}`))
      .then(() => turn(job, lookups))
      .then(
        () => (s.tries = 0),
        (error) => {
          if (closed) return;
          warn(`app ${a.label} could not be asked for its tools: ${why(error)}`);
          const wait = RETRY_MS[s.tries];
          s.tries += 1;
          if (wait === undefined) return;
          s.timer = set(() => {
            s.timer = undefined;
            ask(a);
          }, wait);
          s.timer?.unref?.();
        },
      )
      .finally(() => (s.job = undefined));
  }

  // --- an app in a conversation ----------------------------------------------------------
  /**
   * Give a conversation the tools of a local app. Returns how to take them back, which also stops its process.
   * @param {object} app
   * @param {string} app.sessionId
   * @param {object} app.config - the MCP client's configuration; `serverName` is unique among a bot's apps
   * @param {string} app.key - says whether the tools kept are still those of this configuration
   * @param {string} app.label - the app's name, for messages
   * @param {boolean} [app.stateful] - it keeps something open between calls
   * @param {() => void} [app.prepare] - makes what the process needs, before each start; throws why it cannot start
   * @param {{tools: object, prompts?: object, resources?: object}} app.scope - Harness's services, of the conversation
   */
  function attach({ sessionId, config, key, label, stateful = false, prepare, scope }) {
    const server = config.serverName;
    const slot = `${sessionId}\n${server}`;
    /** name → `{json, dispose}`: the tools the conversation has now */
    const offered = new Map();
    const disposers = [];
    /** name → the app's own definition last used: it knows how to show a result */
    const used = new Map();
    let conn;
    let opening;
    let inUse = 0;
    let timer;
    let gone = false;

    const undo = (dispose) => {
      try {
        dispose?.();
      } catch {
        // Already gone with the Agent.
      }
    };
    /** The next process of this app here waits for `done`: two never share a file or a port. */
    function leave(done) {
      const all = Promise.all([leaving.get(slot), done]).then(() => {
        if (leaving.get(slot) === all) leaving.delete(slot);
      });
      leaving.set(slot, all);
    }
    function halt() {
      const c = conn;
      conn = undefined;
      clear(timer);
      if (c) leave(stop(c));
    }
    function rest() {
      clear(timer);
      if (!conn || inUse > 0 || gone) return;
      timer = set(() => (busy(sessionId) ? rest() : halt()), stateful ? STATEFUL_IDLE_MS : IDLE_MS);
      timer?.unref?.();
    }
    function connect() {
      if (conn) return Promise.resolve(conn);
      opening ??= (async () => {
        try {
          await leaving.get(slot);
          const started = await turn(() => {
            if (gone) throw new Error('its bot was changed meanwhile');
            return start(self);
          }, calls);
          if (gone) {
            await stop(started.conn);
            throw new Error('its bot was changed meanwhile');
          }
          conn = started.conn;
          learn(self, started.offer);
          rest();
          return conn;
        } catch (error) {
          throw new Error(`${label} did not start: ${why(error)}. Calling it again tries once more; if it keeps failing, tell the user.`);
        } finally {
          opening = undefined;
        }
      })();
      return opening;
    }
    /** Run `job` on the app, started when it is not running. */
    async function using(exec, job) {
      if (gone) throw new Error(`${label} is no longer connected to this conversation`);
      inUse += 1;
      clear(timer);
      try {
        return await job(await unlessAborted(connect(), exec?.signal));
      } finally {
        inUse -= 1;
        // A call may change what the app offers; an app whose connection is lost offers nothing.
        const tools = conn && !gone ? conn.tools().map(plain) : [];
        if (tools.length) learn(self, { tools, instructions: offerOf(self)?.instructions ?? '' });
        rest();
      }
    }
    function standIn(t) {
      /** execution → the app's own definition that ran it: the pictures of a result are kept there */
      const ran = new WeakMap();
      const find = (c) => c.tools().find((d) => d.name === t.name);
      return {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
        output: { schema: t.output, render: (args, value) => used.get(t.name).output.render(args, value) },
        execute: (args, exec) =>
          using(exec, async (c) => {
            let d = find(c);
            if (!d && c.tools().length === 0) {
              // Its process died, and the client gave up on it: a new one.
              if (conn === c) halt();
              d = find(await unlessAborted(connect(), exec?.signal));
            }
            if (!d) throw new Error(`${label} no longer has the tool ${t.name}. Its current tools are offered from your next step on.`);
            // Harness checks the result against the definition it called: a call that would only fail there is not made.
            if (!sameJson(plain(d).output, t.output)) throw new Error(`${label} was updated and ${t.name} answers differently now. Nothing was done; call it again.`);
            used.set(t.name, d);
            if (exec) ran.set(exec, d);
            return d.execute(args, exec);
          }),
        projectContent: (exec, result) => ran.get(exec)?.projectContent?.(exec, result),
      };
    }

    const self = {
      sessionId,
      server,
      key,
      label,
      config,
      prepare,
      /** Bring the conversation's tools to what is known; one that did not change stays the same definition, which a call under way needs. */
      offer() {
        const offer = offerOf(self);
        if (!offer || gone) return;
        const next = new Map(offer.tools.map((t) => [t.name, JSON.stringify(t)]));
        for (const [name, o] of offered) {
          if (next.get(name) === o.json) continue;
          undo(o.dispose);
          offered.delete(name);
        }
        for (const t of offer.tools) {
          if (offered.has(t.name)) continue;
          try {
            offered.set(t.name, { json: next.get(t.name), dispose: scope.tools.register(standIn(t)) });
          } catch (error) {
            warn(`tool ${t.name}: ${error?.message ?? error}`);
          }
        }
        if (disposers.length === 0) context();
      },
      /** Stop the process when nothing needs it. */
      release() {
        if (!stateful && inUse === 0 && !busy(sessionId)) halt();
      },
      detach() {
        if (gone) return;
        gone = true;
        attached.delete(self);
        for (const o of offered.values()) undo(o.dispose);
        for (const dispose of disposers) undo(dispose);
        halt();
        if (opening) leave(opening.catch(() => {}));
      },
    };
    /** What Harness's client adds beside the tools: the server's instructions, and its resources. */
    function context() {
      const add = (what, fn) => {
        try {
          disposers.push(fn());
        } catch (error) {
          warn(`${what} of ${label}: ${error?.message ?? error}`);
        }
      };
      const { prompts, resources } = scope;
      if (typeof prompts?.section === 'function') {
        const order = () => (typeof prompts.getSectionOrder === 'function' ? prompts.getSectionOrder('MCP_SERVERS') : INSTRUCTIONS_ORDER);
        add('instructions', () => prompts.section({ name: `mcp:${server}`, order: order(), interpolate: false, text: () => offerOf(self)?.instructions ?? '' }));
      }
      if (typeof resources?.register === 'function') add('resources', () => resources.register(server, { request: (request, exec) => using(exec, (c) => c.request(request, exec)) }));
    }

    attached.add(self);
    self.offer();
    if (!offerOf(self)?.tools.length) ask(self);
    return self.detach;
  }

  const of = (sessionId) => [...attached].filter((a) => a.sessionId === sessionId);
  return {
    attach,
    /** A conversation starts a turn: an app that could not be asked for its tools is asked again. */
    wake(sessionId) {
      for (const a of of(sessionId)) {
        const s = asking.get(`${a.server}\n${a.key}`);
        if (!offerOf(a)?.tools.length && now() - (s?.at ?? -Infinity) >= ASK_AGAIN_MS) ask(a);
      }
    },
    /** A conversation's work is over: its apps stop now, but those that keep something open. */
    release(sessionId) {
      for (const a of of(sessionId)) a.release();
    },
    /** A conversation is gone. */
    drop(sessionId) {
      for (const a of of(sessionId)) a.detach();
    },
    /** Stop everything; resolves once every process is gone, so the plugin's next version starts none beside them. */
    async close() {
      closed = true;
      for (const s of asking.values()) clear(s.timer);
      for (const a of [...attached]) a.detach();
      await Promise.all([...live].map(stop));
    },
  };
}
