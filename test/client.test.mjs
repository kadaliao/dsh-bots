import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = readFileSync(join(root, 'client.js'), 'utf8');
const allHooks = [];
afterEach(() => {
  for (const hooks of allHooks.splice(0)) hooks.runCleanups();
  delete globalThis.fetch;
});

/** A hook-capable stand-in for React that renders plain element trees. */
function fakeReact() {
  let slots = [];
  let cursor = 0;
  let component;
  const hooks = {
    reset() {
      slots = [];
      cursor = 0;
    },
    rewind() {
      cursor = 0;
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      const owner = component;
      const state = slots;
      const set = (value) => {
        hooks.onStateChange?.(owner);
        state[index] = typeof value === 'function' ? value(state[index]) : value;
      };
      return [slots[index], set];
    },
    cleanups: [],
    useEffect(effect, deps) {
      const index = cursor++;
      const last = slots[index];
      if (last !== undefined && deps !== undefined && deps.length === last.length && deps.every((d, i) => Object.is(d, last[i]))) return;
      slots[index] = deps ?? [];
      const cleanup = effect();
      if (typeof cleanup === 'function') hooks.cleanups.push(cleanup);
    },
    runCleanups() {
      for (const cleanup of hooks.cleanups.splice(0)) cleanup();
    },
  };
  const createElement = (type, props, ...children) => {
    const kids = children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false);
    if (typeof type === 'function') {
      // Each mounted component owns its hooks; a sibling's list growing must not shift the draft's state.
      const index = cursor++;
      const parentSlots = slots;
      const parent = component;
      const last = slots[index];
      if (last?.type !== type || last.key !== props?.key) {
        // As in React, a keyed one keeps its state when siblings before it come and go.
        const moved = props?.key === undefined ? undefined : slots.keyed?.get(props.key);
        slots[index] = moved?.type === type ? moved : { type, key: props?.key, slots: [] };
      }
      slots = slots[index].slots;
      slots.keyed = new Map(slots.filter((s) => s?.key !== undefined && Array.isArray(s?.slots)).map((s) => [s.key, s]));
      cursor = 0;
      component = type.name;
      try {
        return type({ ...(props ?? {}), ...(kids.length ? { children: kids.length === 1 ? kids[0] : kids } : {}) });
      } finally {
        slots.length = cursor;
        component = parent;
        slots = parentSlots;
        cursor = index + 1;
      }
    }
    return { type, props: props ?? {}, children: kids };
  };
  allHooks.push(hooks);
  return { React: { createElement, useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect }, hooks };
}

async function loadClient({ primitives, baseURI } = {}) {
  const { React, hooks } = fakeReact();
  let factory;
  globalThis.window = {
    __ModuleLoader__: {
      load({ id, factory: make }) {
        assert.equal(id, '@kadaliao/dsh-bots');
        factory = make;
      },
    },
  };
  new Function('source', `${source}\n//# sourceURL=client.js`)(source);
  // Where the page is, for the client to read as it loads.
  if (baseURI) globalThis.document = { baseURI };
  try {
    const exports = factory((name) => {
      if (name === 'react') return React;
      if (name === '@deepseek-ai/dsh-client-ui-primitives' && primitives) return primitives;
      throw new Error(`unexpected require ${name}`);
    });
    return { exports, hooks };
  } finally {
    if (baseURI) delete globalThis.document;
  }
}

function fakeContext({ services = {} } = {}) {
  const seen = { slots: [], locale: null, decorations: [], selected: [], opened: [] };
  const all = {
    layout: { selectPanel: (id) => seen.selected.push(id) },
    uiWorkspace: { openSession: (id) => seen.opened.push(id) },
    ...services,
  };
  const ctx = {
    get: (name) => all[name],
    inject(names, callback) {
      seen.injected = [...(seen.injected ?? []), ...names];
      callback({
        ...services,
        effect: (fn) => fn(),
        commandUi: {
          decorate(decoration) {
            seen.decorations.push(decoration);
            return () => {};
          },
        },
      });
    },
    effect: (fn) => fn(),
    locale: {
      register(ns, dict) {
        seen.locale = { ns, dict };
        return () => {};
      },
    },
    slots: {
      inject: (_key, callback) => callback(),
      register(options, component) {
        seen.slots.push({ options, component });
        return () => {};
      },
    },
  };
  return { ctx, seen };
}

function collect(node, out = []) {
  if (node === null || node === undefined) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) collect(child, out);
    return out;
  }
  for (const child of node.children ?? []) collect(child, out);
  return out;
}
function findAll(node, pred, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, pred, out);
    return out;
  }
  if (pred(node)) out.push(node);
  for (const child of node.children ?? []) findAll(child, pred, out);
  return out;
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const BOTS = [
  { id: 'bot-a', name: 'Ada', handle: 'ada', role: 'primary', avatar: { kind: 'initials', color: '#7c5cff' }, bio: 'Dispatches work', persona: 'You are Ada.', skills: [{ id: 's1', name: 'weekly', description: 'Weekly report', content: '# Do it', enabled: true }], apps: [], tools: { deny: ['bash'] }, model: null, sessionId: 'sess-a', status: 'running' },
  { id: 'bot-b', name: 'Bob', handle: 'bob', role: 'bot', avatar: { kind: 'image', url: '/__dsh_bots/avatar/bot-b?v=1', color: '#3b82f6' }, bio: 'Codes', persona: '', skills: [], apps: [
    { id: 'app1', template: 'mcp-stdio', name: 'Files', serverName: 'files', enabled: true, values: {}, config: { command: 'npx', args: ['-y', 'x'], env: {} } },
    { id: 'app2', template: 'tavily', name: 'Tavily Search', serverName: 'tavily', enabled: true, values: {}, config: {} },
  ], appIssues: { app2: 'Tavily Search needs: API key' }, tools: { deny: [] }, model: { provider: 'p', model: 'm' }, sessionId: 'sess-b', status: 'idle' },
  { id: 'bot-c', name: '研究员', handle: 'yj', role: 'bot', avatar: { kind: 'initials', color: '#10b981' }, bio: '', persona: '', skills: [], apps: [], appIssues: {}, tools: { deny: [] }, model: null, sessionId: null, status: 'offline' },
];
// The team's apps (Bots 0.23): Bob is connected to both.
const TEAM_APPS = [
  { ...BOTS[1].apps[0], enabled: undefined, issue: '', usedBy: ['bot-b'] },
  { ...BOTS[1].apps[1], enabled: undefined, issue: 'Tavily Search needs: API key', usedBy: ['bot-b'] },
];
/** Harness's own Computer Use as the `computer-use` route answers: here in this Harness, switched off. */
const COMPUTER_USE_ENTRY = {
  id: 'dsh-computer-use', package: '@deepseek-ai/dsh-cua-bundle', helper: 'DSH Computer Use.app', preset: 'ptc', name: { en: 'Computer Use', zh: 'Computer Use 电脑操控' },
  description: { en: 'Harness’s own computer use.', zh: 'Harness 自带的电脑操控。' }, category: 'computer', icon: 'CU', color: '#111827', runtime: 'plugin', featured: true,
  supported: true, offered: true, enabled: false, loaded: false, permissions: null, mode: 'standard', version: '0.2.2', canEnable: true,
};
let COMPUTER_USE = { ...COMPUTER_USE_ENTRY };
const STATE = { bots: BOTS, apps: TEAM_APPS, primaryId: 'bot-a', sessionMap: { 'sess-a': 'bot-a', 'sess-b': 'bot-b' }, messageCount: 2, version: 1 };
const CATALOG = {
  templates: [
    { id: 'open-computer-use', name: { en: 'Axline', zh: 'Axline 电脑操控' }, description: { en: 'Control your Mac.', zh: '操作 Mac。' }, category: 'computer', icon: 'OC', color: '#111827', transport: 'stdio', serverName: 'axline', command: '/x/axline', args: ['mcp'], runtime: 'binary', homepage: 'https://github.com/kadaliao/axline', featured: true, fields: [{ key: 'OCU_API_KEY', kind: 'secret', label: { en: 'Planner API key (optional)', zh: '规划模型 API Key（可选）' } }] },
    { id: 'fetch', name: { en: 'Fetch', zh: '网页抓取' }, description: { en: 'Fetch any URL.', zh: '抓取任意网址。' }, category: 'search', icon: 'FE', color: '#0ea5e9', transport: 'stdio', serverName: 'fetch', command: 'uvx', args: ['mcp-server-fetch'], runtime: 'uv', homepage: 'https://example.com/fetch', featured: true },
    { id: 'tavily', name: { en: 'Tavily Search', zh: 'Tavily 搜索' }, description: { en: 'Search for agents.', zh: '为 Agent 设计的搜索。' }, category: 'search', icon: 'TV', color: '#7c3aed', transport: 'stdio', serverName: 'tavily', command: 'npx', runtime: 'node', homepage: 'https://example.com/tavily', keyUrl: 'https://app.tavily.com', fields: [{ key: 'TAVILY_API_KEY', kind: 'secret', required: true, label: { en: 'API key', zh: 'API Key' } }] },
    { id: 'filesystem', name: { en: 'Filesystem', zh: '文件系统' }, description: { en: 'Files in folders you allow.', zh: '在允许的文件夹里读写文件。' }, category: 'data', icon: 'FS', color: '#0f766e', transport: 'stdio', serverName: 'files', command: 'npx', runtime: 'node', homepage: 'https://example.com/fs', fields: [{ key: 'dirs', kind: 'path', arg: true, multi: true, required: true, label: { en: 'Allowed folders (one per line)', zh: '允许访问的文件夹（每行一个）' }, default: '/Users/x/Documents', help: { en: 'Absolute paths.', zh: '绝对路径。' } }] },
    { id: 'amap', name: { en: 'Amap', zh: '高德地图' }, description: { en: 'Maps in China.', zh: '高德地图。' }, category: 'life', icon: '高', color: '#2f6bff', transport: 'stdio', serverName: 'amap', command: 'npx', runtime: 'node', region: 'cn', homepage: 'https://lbs.amap.com', keyUrl: 'https://console.amap.com', fields: [{ key: 'AMAP_MAPS_API_KEY', kind: 'secret', required: true, label: { en: 'Web service key', zh: 'Web 服务 Key' } }] },
    { id: 'mcp-stdio', name: { en: 'Custom local server', zh: '自定义本地服务' }, description: { en: 'Any local server.', zh: '任意本地服务。' }, category: 'custom', icon: '{ }', color: '#475569', transport: 'stdio', serverName: 'tools', command: 'npx', args: ['-y', 'your-mcp-server'], homepage: 'https://modelcontextprotocol.io', custom: true },
  ],
  categories: [
    { id: 'computer', en: 'Computer & browser', zh: '电脑与浏览器' },
    { id: 'search', en: 'Search & web', zh: '搜索与网页' },
    { id: 'data', en: 'Files & data', zh: '文件与数据' },
    { id: 'life', en: 'Maps & everyday', zh: '地图与生活' },
    { id: 'custom', en: 'Custom', zh: '自定义' },
  ],
  imageGen: true,

  tools: [
    { name: 'bash', description: 'Run a command.' },
    { name: 'read', description: 'Read a file.' },
  ],
  models: [{ provider: 'p', model: 'm', label: 'P · M' }],
  skills: [{ name: 'pdf', description: 'PDF things' }],
  axline: { installed: false, path: '/Users/x/.local/share/axline/axline' },
  mcp: true,
  zone: 'Asia/Singapore',
  abilities: [
    { id: 'web', name: { en: 'Web search & reading', zh: '联网搜索与阅读' }, description: { en: 'Search the web.', zh: '搜索网络。' }, tools: ['web_search', 'web_fetch'], available: ['web_search', 'web_fetch'] },
    { id: 'code', name: { en: 'Run commands & code', zh: '运行命令与代码' }, description: { en: 'Run shell commands.', zh: '执行命令。' }, tools: ['bash', 'job_list'], available: ['bash'] },
    { id: 'images', name: { en: 'Image generation', zh: 'AI 作图' }, description: { en: 'Draw.', zh: '画图。' }, tools: ['generate_image'], available: [] },
    { id: 'plugins', name: { en: 'Manage Harness plugins', zh: '管理 Harness 插件' }, description: { en: 'Plugins.', zh: '插件。' }, tools: ['plugin_manager'], available: ['plugin_manager'], risky: true },
  ],
  skillSources: [{ id: 'anthropics', repo: 'anthropics/skills', path: 'skills', name: { en: 'Anthropic skills', zh: 'Anthropic 官方技能' }, description: { en: 'Docs and design.', zh: '文档与设计。' } }],
};
const TEAMS = [
  {
    id: 'opc', name: { en: 'One-person company', zh: '一人公司' }, tagline: { en: 'Four people.', zh: '四个角色。' }, description: { en: 'For founders.', zh: '给创始人。' }, color: '#7c5cff', kickoff: { en: 'Hi, introduce the team.', zh: '你好，介绍一下团队。' },
    desk: [{ when: 'weekly 1,2,3,4,5 09:00', title: { en: 'Morning brief', zh: '早间简报' } }, { when: 'weekly 5 17:30', title: { en: 'Weekly review', zh: '周复盘' } }],
    bots: [
      { key: 'growth', handle: 'echo', name: { en: 'Echo', zh: 'Echo 增长' }, color: '#db2777', bio: { en: 'Growth & content: posts.', zh: '增长与内容：发帖。' }, skills: [{ name: 'deep-research', source: 'dsh', available: true }, { name: 'morning', source: 'dsh', available: false }], apps: [], tasks: [] },
      { key: 'builder', handle: 'forge', name: { en: 'Forge', zh: 'Forge 工程师' }, color: '#0f766e', bio: { en: 'Product engineer: builds.', zh: '产品工程师：开发。' }, skills: [{ name: 'webapp-testing', source: 'import', repo: 'anthropics/skills', available: true }], apps: [{ id: 'tavily', available: true }], tasks: [] },
    ],
  },
  { id: 'dev', name: { en: 'Software squad', zh: '研发小队' }, tagline: { en: 'Plan, build.', zh: '规划、开发。' }, description: { en: 'Ship.', zh: '交付。' }, color: '#0f766e', kickoff: { en: 'Lead: ask me.', zh: '负责人：问我。' }, bots: [] },
];
const LIBRARY = { skills: [{ name: 'deep-research', description: 'Research a topic.', source: 'user' }, { name: 'xlsx', description: 'Spreadsheets.', source: 'bundled' }, { name: 'weekly', description: 'Already there', source: 'user' }], sources: [] };
const GITHUB = { ok: true, owner: 'anthropics', repo: 'skills', ref: 'main', skills: [{ name: 'mcp-builder', description: 'Build MCP servers.', path: 'skills/mcp-builder', files: 9 }, { name: 'pdf', description: 'PDFs.', path: 'skills/pdf', files: 12 }] };
const LOCAL = { ok: true, root: '/home/me/skills', truncated: false, skills: [
  { name: 'fresh', description: 'A new one.', path: '/home/me/skills/fresh', files: 3 },
  { name: 'notes', description: 'Imported before.', path: '/home/me/skills/notes', files: 2 },
  { name: 'report', description: 'Clashes with a hand-written one.', path: '/home/me/skills/report', files: 1 },
] };
const EXTERNAL = { items: [
  { from: 'Codex', name: 'mcp-logseq', serverName: 'mcp-logseq', template: 'mcp-stdio', config: { command: 'uvx', args: ['mcp-logseq'], env: { LOGSEQ_API_TOKEN: 'lsq…' } } },
  { from: 'Codex', name: 'files', serverName: 'files', template: 'mcp-stdio', config: { command: 'npx', args: ['x'], env: {} } },
  { from: 'Claude Code', name: 'gh', serverName: 'gh', template: 'mcp-http', config: { url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bea…' } } },
] };
const MESSAGES = [
  { id: 'm1', from: 'user', to: 'bot-a', text: 'Plan the launch', at: Date.now() - 60_000, kind: 'user' },
  { id: 'm2', from: 'bot-a', to: 'bot-b', text: 'Please write the code', at: Date.now() - 30_000, kind: 'dm' },
  { id: 'm3', from: 'bot-a', to: 'user', text: 'Bob is on it', at: Date.now() - 10_000, kind: 'reply' },
];
const TASKS = [
  { id: 't1', botId: 'bot-a', title: 'Morning brief', prompt: 'Brief me', kind: 'schedule', scheduledAt: new Date(Date.now() + 3_600_000).toISOString(), status: 'active', timing: { kind: 'daily', daily: { time: '09:00:00', time_zone: 'Asia/Singapore' } }, describe: 'daily 09:00', lastDelivery: { deliveredAt: new Date(Date.now() - 86_400_000).toISOString() } },
  { id: 't2', botId: 'bot-a', title: 'Weekly', prompt: 'Report', scheduledAt: null, status: 'paused', timing: { kind: 'weekly', weekly: { time: '10:30:00', time_zone: 'UTC', weekdays: [1, 2, 3, 4, 5] } } },
];

const DAY = 86_400_000;
const USAGE = {
  range: { name: '7d', from: Date.now() - 6 * DAY, to: Date.now() + DAY, bucket: DAY },
  totals: { tokens: 1_250_000, input: 50_000, output: 20_000, cacheRead: 1_180_000, cacheWrite: 0, calls: 42, cost: { USD: 1.234 }, unpriced: 3000, tasks: 7, cacheRate: 0.95 },
  prev: { tokens: 1_000_000, calls: 30, cost: {}, unpriced: 0, tasks: 5 },
  series: Array.from({ length: 7 }, (_, i) => ({ t: Date.now() - (6 - i) * DAY, tokens: i * 100_000, byBot: { 'bot-a': i * 60_000, 'bot-b': i * 40_000 }, cost: { USD: i * 0.1 } })),
  bots: [{ bot: 'bot-a', tokens: 800_000, calls: 30, tasks: 5, cost: { USD: 1 } }, { bot: 'bot-b', tokens: 450_000, calls: 12, tasks: 2, cost: { USD: 0.234 } }],
  models: [{ provider: 'p', model: 'm', tokens: 1_247_000, calls: 40, cost: { USD: 1.234 }, priced: true }, { provider: 'q', model: 'mystery-1', tokens: 3000, calls: 2, cost: {}, priced: false }],
  kinds: [{ kind: 'chat', tokens: 1_200_000, calls: 38, cost: { USD: 1.2 } }, { kind: 'memory', tokens: 50_000, calls: 4, cost: { USD: 0.034 } }],
  schedules: [{ id: 'sch-1', title: 'Morning brief', bot: 'bot-a', runs: 3, tokens: 300_000, cost: { USD: 0.3 } }],
  tasks: [{ id: 'task-1', bot: 'bot-a', trigger: 'schedule', sched: 'sch-1', title: 'Morning brief', start: Date.now() - 3_600_000, end: Date.now() - 3_500_000, status: 'done', tokens: 100_000, calls: 5, cost: { USD: 0.1 } }, { id: 'task-2', bot: 'bot-b', trigger: 'chat', via: 'telegram', title: 'Fix the login bug', start: Date.now() - 60_000, end: null, status: 'running', tokens: 5000, calls: 1, cost: {} }],
  topTasks: [],
};
const BOT_MEMORY = {
  scope: 'bot-a',
  notes: [{ id: 'n-1', text: 'Kada prefers short answers.', kind: 'preference', source: 'auto', at: Date.now() - DAY, updated: Date.now() - DAY }, { id: 'n-2', text: 'Never email on weekends.', kind: 'lesson', source: 'user', pinned: true, at: Date.now(), updated: Date.now() }],
  journal: [{ id: 'j-1', at: Date.now() - 3_600_000, bot: 'bot-a', title: 'Morning brief', summary: 'Sent the morning brief with three items.' }],
  topic: { sessionId: 'sess-a', startedAt: Date.now() - 7_200_000, tasks: 3, lastPrompt: 45_000 },
  topics: [{ sessionId: 'sess-old', startedAt: Date.now() - 3 * DAY, endedAt: Date.now() - 2 * DAY, tasks: 9, reason: 'idle', titles: ['Plan the launch', 'Weekly review'] }],
  model: null,
  settings: { auto: true, model: null, dream: true, dreamTime: '03:00' },
};
const PROJECT_MEMORY = { scope: 'pjopc00001', project: { id: 'pjopc00001', key: 'OPC', name: 'One-person company' }, notes: [{ id: 'p-1', text: 'Pricing is in USD only.', kind: 'fact', source: 'auto', at: 1, updated: 1 }], today: '2026-11-19' };
const SQUADS = [{ id: 'dev', name: { en: 'Software squad', zh: '研发小队' }, count: 1 }, { id: 'supply', name: { en: 'Supply chain', zh: 'Supply chain' }, count: 0 }];
const DEV_NOTE = { id: 's-dev', text: 'Ask a teammate for review.', kind: 'procedure', source: 'user', updated: 1 };
const TEAM_MEMORY = { scope: 'team', today: '2026-11-19', squads: SQUADS, projects: [{ id: 'pjopc00001', key: 'OPC', name: 'One-person company', count: 1 }, { id: 'pjweb00001', key: 'WEB', name: 'Website', count: 0 }], notes: [{ id: 't-1', text: 'The company is called Acme.', kind: 'fact', source: 'dream', at: 1, updated: 1 }, { id: 't-2', text: 'Family day on 1/1.', kind: 'fact', source: 'auto', until: '2999-01-01', at: 1, updated: 1 }, { id: 't-3', text: 'An old offer.', kind: 'fact', source: 'auto', until: '2001-01-01', at: 1, updated: 1 }], digests: [{ date: '2026-11-15', text: '## Done\nAda sent the brief.', at: 1 }], journal: BOT_MEMORY.journal, dream: { lastDate: '2026-11-16', lastAt: Date.now() - 5 * 3_600_000 }, settings: { auto: true, model: null, dream: true, dreamTime: '03:00' } };
const SOURCES = {
  writable: true,
  apis: ['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai'],
  custom: [{ route: 'bots-local', name: 'Local', api: 'openai-completions', baseURL: 'http://127.0.0.1:1234/v1', models: [{ id: 'qwen' }], keyConfigured: true }],
  logins: [
    { id: 'codex', name: 'Codex CLI', product: 'ChatGPT', found: true, account: 'k@example.com', plan: 'pro', supported: true, route: 'openai-codex', connected: false, sync: false },
  ],
  // Agent programs that run a bot themselves: one installed, one not.
  agents: [
    { id: 'claude-code', name: 'Claude Code', product: 'Claude', route: 'claude-code', command: 'claude', supported: true, found: true, connected: false },
    { id: 'antigravity', name: 'Antigravity CLI', product: 'Antigravity', route: 'antigravity', command: 'agy', supported: true, found: false, connected: false },
  ],
};
const SETTINGS = { topics: { idleHours: 6, maxContextK: 128 }, memory: { auto: true, model: null, dream: true, dreamTime: '03:00' }, prices: {}, codex: { sync: false } };
const PRICES = { overrides: {}, list: { name: 'LiteLLM', count: 1800, fetchedAt: Date.now() }, models: [{ model: 'm', provider: 'p', price: { input: 1, output: 2, currency: 'USD', source: 'catalog' } }, { model: 'mystery-1', provider: 'q', price: null }] };

// Tasks (tickets in the Host), in the shapes of PLAN-0.8 §6.3.
const MIN = 60_000;
const ticketRow = (id, botId, stage, title, extra = {}) => ({ id, title, botId, stage, requester: { kind: 'bot', botId: 'bot-a' }, createdAt: Date.now() - 90 * MIN, updatedAt: Date.now() - 10 * MIN, ...extra });
const TICKETS = [
  ticketRow('tfailed01', 'bot-b', 'failed', 'Deploy the site', { updatedAt: Date.now() - 20 * MIN, lastReport: { status: 'blocked', preview: 'No access to the server' } }),
  ticketRow('tquestion', 'bot-b', 'question', 'Which logo do you prefer?', { via: 'telegram', updatedAt: Date.now() - 2 * MIN, lastReport: { status: 'question', preview: 'Blue or green?' } }),
  ticketRow('tstalled1', 'bot-c', 'stalled', 'Write the launch post', { requester: { kind: 'user' }, via: 'panel', updatedAt: Date.now() - 40 * MIN }),
  ticketRow('tworking1', 'bot-b', 'working', 'Fix the login bug', { via: 'slack', updatedAt: Date.now() - 5 * MIN, lastReport: { status: 'progress', preview: 'Found the cause' } }),
  ticketRow('tqueued01', 'bot-c', 'queued', 'Translate the docs', { updatedAt: Date.now() - 1 * MIN }),
  ticketRow('tdone0001', 'bot-b', 'done', 'Weekly numbers', { updatedAt: Date.now() - 60 * MIN, lastReport: { status: 'done', preview: '**Revenue** up `12%`' } }),
  ticketRow('tstopped1', 'bot-c', 'stopped', 'Old idea', { updatedAt: Date.now() - 300 * MIN }),
];
const TICKET_DETAIL = {
  tquestion: {
    text: 'Draw two logo options and ask Kada which one he prefers.',
    checkout: { branch: 'OPC-1-tquestion', path: '/Users/me/opc/.agents/worktrees/OPC-1-tquestion', repositoryRoot: '/Users/me/opc' },
    sessionId: 'ticket-tquestion',
    origin: { threadKey: 'telegram:tg:42', via: 'telegram', who: 'Kada', label: 'Telegram · Kada' },
    threads: [{ key: 'telegram:tg:42', kind: 'telegram', label: 'Telegram · Kada' }],
    parentId: 'tworking1',
    children: ['tqueued01'],
    reports: [
      { at: Date.now() - 2 * MIN, status: 'question', text: '**Blue** or green?', waiting: true },
      { at: Date.now() - 30 * MIN, status: 'progress', text: 'Drafted two options.' },
    ],
    runs: [{ id: 'r1', tokens: 12_000, cost: { USD: 0.02 } }, { id: 'r2', tokens: 3_000, cost: { USD: 0.005 } }],
    // The Host's totals include the task's memory summary, outside any run.
    usage: { tokens: 16_000, calls: 4, cost: { USD: 0.03 } },
  },
  tfailed01: {
    text: 'Deploy it.',
    sessionId: 'ticket-tfailed01',
    error: 'Connection refused (3 tries).',
    origin: { threadKey: 'panel:sess-a', who: 'the user' },
    threads: [{ key: 'panel:sess-a', kind: 'panel', label: 'Panel' }],
    reports: [],
    runs: [],
    ended: { at: Date.now() - 20 * MIN, by: 'system', outcome: 'failed' },
  },
};
const ticketView = (id) => {
  const row = TICKETS.find((r) => r.id === id);
  return row ? { ...row, reports: [], threads: [], runs: [], sessionId: `ticket-${id}`, ...(TICKET_DETAIL[id] ?? {}) } : null;
};
const TICKET_AFTER = { stop: 'stopped', retry: 'working', close: 'done' };
// The person's requests (Bots 0.11), as GET /needs lists them.
const NEEDS = [
  { id: 'nwaiting1', title: 'A logo for the launch', status: 'waiting', done: 0, total: 1, waiting: ['tquestion'], bots: ['bot-b'], via: 'telegram', who: 'Kada', asked: 'Make us a logo', latest: { status: 'question', at: Date.now() - 2 * MIN, botId: 'bot-b', ticket: 'tquestion', preview: 'Blue or green?' }, createdAt: Date.now() - 50 * MIN, updatedAt: Date.now() - 2 * MIN },
  { id: 'nworking1', title: 'Q3 competitor pricing table', ref: 'OPC-1', projectId: 'pjopc00001', number: 1, status: 'working', done: 1, total: 3, failed: 1, bots: ['bot-b', 'bot-c'], via: 'panel', asked: 'Compare Q3 pricing', latest: { status: 'progress', at: Date.now() - 5 * MIN, botId: 'bot-c', ticket: 'tworking1', preview: 'Europe half done' }, createdAt: Date.now() - 90 * MIN, updatedAt: Date.now() - 5 * MIN },
  { id: 'ndone0001', title: 'Weekly numbers', status: 'done', done: 1, total: 1, bots: ['bot-b'], via: 'panel', createdAt: Date.now() - 200 * MIN, updatedAt: Date.now() - 60 * MIN, endedAt: Date.now() - 60 * MIN, latest: { status: 'done', at: Date.now() - 60 * MIN, botId: 'bot-b', ticket: 'tdone0001', preview: 'Revenue up 12%' } },
  { id: 'nstopped1', title: 'Old idea', status: 'stopped', done: 0, total: 1, bots: ['bot-c'], createdAt: Date.now() - 400 * MIN, updatedAt: Date.now() - 300 * MIN, closed: { at: Date.now() - 300 * MIN, by: 'user' } },
  // A card filed on the board for later (Bots 0.12), older than a week.
  { id: 'ntodo0001', title: 'Pricing page', ref: 'OPC-2', projectId: 'pjopc00001', number: 2, status: 'todo', after: [{ id: 'nworking1', ref: 'OPC-1', title: 'Q3 competitor pricing table', status: 'working' }], done: 0, total: 0, bots: [], via: 'board', asked: 'Pricing page', createdAt: Date.now() - 9 * 24 * 60 * MIN, updatedAt: Date.now() - 9 * 24 * 60 * MIN },
];
// The projects cards are filed under (Bots 0.12), as GET /projects lists them.
/** Whether Harness's worktree plugin is on. */
const CAN_BRANCH = { on: false };
const PROJECTS = [{ id: 'pjopc00001', key: 'OPC', name: 'One-person company', brief: 'Ship weekly.', dir: '/Users/me/opc', next: 3, counts: { todo: 1, working: 1, waiting: 0, done: 0, stopped: 0 } }];
// The teams' SOPs (#136), as GET /sops lists them; `withSops` fills them in.
const SOPS = [];
const NEED_DETAIL = {
  nwaiting1: {
    auto: true,
    asks: [{ id: 'm1', at: Date.now() - 50 * MIN, text: 'Make us a logo' }, { id: 'm2', at: Date.now() - 40 * MIN, text: 'Something calm, please' }],
    results: [],
    // A row names its task's conversation, for the page to open it.
    tickets: [{ ...TICKETS[1], sessionId: 'ticket-tquestion' }],
  },
  ndone0001: { asks: [{ at: Date.now() - 200 * MIN, text: 'How did we do this week?' }], results: [{ at: Date.now() - 60 * MIN, botId: 'bot-b', ticket: 'tdone0001', text: 'Revenue up **12%**.' }], tickets: [TICKETS[5]] },
  ntodo0001: { description: 'Three tiers, yearly toggle.', asks: [{ at: Date.now() - 9 * 24 * 60 * MIN, text: 'Pricing page\n\nThree tiers, yearly toggle.', via: 'board' }], results: [], tickets: [] },
};
const needView = (id) => {
  const row = NEEDS.find((r) => r.id === id);
  return row ? { asks: [], results: [], tickets: [], ...row, ...(NEED_DETAIL[id] ?? {}) } : null;
};
// Everything said about a request, oldest first (GET needs/<ref>/history).
const NEED_HISTORY = {
  nwaiting1: [
    { kind: 'ask', at: Date.now() - 50 * MIN, text: 'Make us a logo', via: 'telegram', who: 'Kada' },
    { kind: 'task', at: Date.now() - 49 * MIN, ticket: 'tquestion', botId: 'bot-b', title: 'Which logo do you prefer?', stage: 'question' },
    { kind: 'ask', at: Date.now() - 40 * MIN, text: 'Something calm, please' },
    { kind: 'report', at: Date.now() - 30 * MIN, ticket: 'tquestion', botId: 'bot-b', status: 'progress', text: 'Drafted two options.' },
    { kind: 'report', at: Date.now() - 2 * MIN, ticket: 'tquestion', botId: 'bot-b', status: 'question', text: '**Blue** or green?' },
  ],
};

function mockFetch(posts = []) {
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body);
      posts.push({ path, body });
      if (path.endsWith('/open')) return { ok: true, json: async () => ({ ok: true, sessionId: 'sess-a' }) };
      if (path.endsWith('/teams/create') || path.endsWith('/teams/update')) return { ok: true, json: async () => ({ ok: true, team: { id: body.id ?? 'supply-chain', name: { en: body.name, zh: body.name }, tagline: { en: body.tagline, zh: body.tagline }, color: body.color, custom: true, members: body.members ?? [], lead: body.lead ?? null } }) };
      if (path.endsWith('/teams/hire')) return { ok: true, json: async () => ({ ok: true, team: body.id, bots: [BOTS[1]], dispatcherId: 'bot-a', kickoff: 'Hi, introduce the team.', skipped: [{ bot: 'echo', kind: 'skill', name: 'morning' }] }) };
      if (path.endsWith('/skills/github')) return { ok: true, json: async () => GITHUB };
      if (path.endsWith('/skills/local')) return { ok: true, json: async () => LOCAL };
      if (path.endsWith('/skills/import')) return { ok: true, json: async () => ({ ok: true, bot: BOTS[1], added: body.items.map((i) => (i.path ?? i.local).split('/').pop()), updated: [], skipped: [], failed: [] }) };
      if (path.endsWith('/skills/write')) return { ok: true, json: async () => ({ ok: true, sessionId: 'sess-b' }) };
      if (path.endsWith('/apps/import')) return { ok: true, json: async () => ({ ok: true, added: body.names, apps: body.names.map((_, i) => `imp${i}`) }) };
      if (path.endsWith('/apps/save')) return { ok: true, json: async () => ({ ok: true, app: { ...body.app, id: body.app.id ?? 'app-new', usedBy: body.bots ?? [] } }) };
      if (path.endsWith('/projects/save')) return { ok: true, json: async () => ({ ok: true, project: { ...PROJECTS[0], ...body.project, id: body.project.id ?? 'pjnew00001' } }) };
      if (path === '/__dsh_bots/save') return { ok: true, json: async () => ({ ok: true, bot: { ...BOTS[0], ...body.bot, id: body.bot.id ?? 'bot-new' } }) };
      if (path.endsWith('/needs/create')) return { ok: true, json: async () => ({ ok: true, ...needView('ntodo0001'), id: 'nnew00001', title: body.title, status: body.start ? 'working' : 'todo' }) };
      if (path.endsWith('/projects/delete')) return { ok: true, json: async () => ({ ok: true, cards: 2 }) };
      // A message on a card's page: to its one task at work (the request waiting for an answer), else to the dispatcher.
      const needMsg = /^\/__dsh_bots\/needs\/([^/]+)\/message$/.exec(path);
      if (needMsg) {
        const view = needView(decodeURIComponent(needMsg[1]));
        return { ok: true, json: async () => ({ ok: true, ...view, sentTo: view?.id === 'nwaiting1' ? { ticket: 'tquestion' } : { bot: 'bot-a' } }) };
      }
      const needAct = /^\/__dsh_bots\/needs\/([^/]+)\/(rename|drop|start|done|save)$/.exec(path);
      if (needAct) {
        const view = needView(decodeURIComponent(needAct[1]));
        const after = { drop: { status: 'stopped' }, rename: { title: body.title }, start: { status: 'working' }, done: { status: 'done' }, save: body };
        return { ok: true, json: async () => ({ ok: true, ...view, ...after[needAct[2]] }) };
      }
      const act = /^\/__dsh_bots\/tickets\/([^/]+)\/(stop|retry|close|message)$/.exec(path);
      if (act) {
        const view = ticketView(decodeURIComponent(act[1]));
        if (!view) return { ok: false, status: 404, json: async () => null };
        return { ok: true, json: async () => (act[2] === 'message' ? { ok: true } : { ...view, stage: TICKET_AFTER[act[2]] }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    }
    const history = /^\/__dsh_bots\/needs\/([^/?]+)\/history/.exec(path);
    if (history) return { ok: true, json: async () => ({ id: decodeURIComponent(history[1]), items: NEED_HISTORY[decodeURIComponent(history[1])] ?? [] }) };
    if (path.startsWith('/__dsh_bots/needs/')) {
      const view = needView(decodeURIComponent(path.slice('/__dsh_bots/needs/'.length).split('?')[0]));
      return view ? { ok: true, json: async () => view } : { ok: false, status: 404, json: async () => null };
    }
    if (path.startsWith('/__dsh_bots/needs')) return { ok: true, json: async () => ({ items: NEEDS, next_offset: null }) };
    if (path.startsWith('/__dsh_bots/projects/folder?')) {
      const name = new URL(path, 'http://x').searchParams.get('name');
      return { ok: true, json: async () => ({ ok: true, dir: `~/code/${name}`, exists: name === 'Docs' }) };
    }
    if (path.startsWith('/__dsh_bots/projects')) return { ok: true, json: async () => ({ items: PROJECTS, canBranch: CAN_BRANCH.on }) };
    if (path.startsWith('/__dsh_bots/tickets/')) {
      const view = ticketView(decodeURIComponent(path.slice('/__dsh_bots/tickets/'.length).split('?')[0]));
      return view ? { ok: true, json: async () => view } : { ok: false, status: 404, json: async () => null };
    }
    if (path.startsWith('/__dsh_bots/tickets')) {
      const q = new URL(path, 'http://x').searchParams;
      const items = TICKETS.filter((r) => !q.get('bot') || r.botId === q.get('bot'));
      return { ok: true, json: async () => ({ items, next_offset: null }) };
    }
    if (path.startsWith('/__dsh_bots/state')) return { ok: true, json: async () => STATE };
    if (path.startsWith('/__dsh_bots/catalog')) return { ok: true, json: async () => CATALOG };
    if (path.startsWith('/__dsh_bots/computer-use')) return { ok: true, json: async () => COMPUTER_USE };
    if (path.startsWith('/__dsh_bots/messages')) return { ok: true, json: async () => ({ items: MESSAGES }) };
    if (path.startsWith('/__dsh_bots/schedules')) return { ok: true, json: async () => ({ items: TASKS }) };
    if (path.startsWith('/__dsh_bots/teams')) return { ok: true, json: async () => TEAMS };
    if (path.startsWith('/__dsh_bots/sops')) return { ok: true, json: async () => ({ sops: SOPS, max: 20 }) };
    if (path.startsWith('/__dsh_bots/skills/local')) return { ok: true, json: async () => ({ places: [{ path: '/home/me/.claude/skills', label: '~/.claude/skills' }] }) };
    if (path.startsWith('/__dsh_bots/skills/magpie')) return { ok: true, json: async () => MAGPIE };
    if (path.startsWith('/__dsh_bots/skills/library')) return { ok: true, json: async () => LIBRARY };
    if (path.startsWith('/__dsh_bots/apps/external')) return { ok: true, json: async () => EXTERNAL };
    if (path.startsWith('/__dsh_bots/usage')) return { ok: true, json: async () => USAGE };
    if (path.startsWith('/__dsh_bots/memory/history')) return { ok: true, json: async () => ({ ok: true, ...NOTES_HISTORY }) };
    if (path.startsWith('/__dsh_bots/memory')) {
      const scope = new URL(path, 'http://x').searchParams.get('bot');
      if (scope?.startsWith('squad:')) return { ok: true, json: async () => ({ scope, notes: scope === 'squad:dev' ? [DEV_NOTE] : [], today: TEAM_MEMORY.today, tz: 0 }) };
      return { ok: true, json: async () => (scope === 'team' ? TEAM_MEMORY : scope?.startsWith('pj') ? PROJECT_MEMORY : BOT_MEMORY) };
    }
    if (path.startsWith('/__dsh_bots/models/sources')) return { ok: true, json: async () => SOURCES };
    if (path.startsWith('/__dsh_bots/settings')) return { ok: true, json: async () => ({ settings: SETTINGS }) };
    if (path.startsWith('/__dsh_bots/prices')) return { ok: true, json: async () => PRICES };
    return { ok: false, status: 404, json: async () => null };
  };
  return posts;
}

/** Render the panel until its fetches settle. */
async function renderSettled(component, props, hooks) {
  hooks.reset();
  component(props);
  for (let i = 0; i < 4; i += 1) {
    await flush();
    hooks.rewind();
    component(props);
  }
  await flush();
  hooks.rewind();
  return component(props);
}

test('the client registers its tool views, the panel, the badges and /bots', async () => {
  const { exports } = await loadClient();
  assert.deepEqual(exports.inject, ['slots', 'locale']);
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const names = seen.slots.map((s) => [s.options.name, s.options.key ?? s.options.id]);
  assert.deepEqual(names, [
    ['tool.call.toolview', 'bot_send_message'],
    ['tool.call.toolview', 'bot_create'],
    ['tool.call.toolview', 'bot_update'],
    ['tool.call.toolview', 'bot_delete'],
    ['tool.call.toolview', 'bot_list'],
    ['tool.call.toolview', 'bot_schedule'],
    ['sidebar.panellist', 'bots'],
    ['main', 'bots'],
    ['sidebar.footer.action', 'bots'],
    ['conversation.session.header.utilities', 'bots'],
    ['sidebar.session.row.leading', 'bots'],
  ]);
  const icon = seen.slots.find((s) => s.options.name === 'sidebar.panellist');
  assert.equal(icon.options.label(), 'Bots');
  assert.equal(icon.options.order, 31);
  assert.equal(icon.component({ size: 20, active: true }).props.width, 20);
  assert.equal(seen.locale.ns, 'bots');
  assert.deepEqual(Object.keys(seen.locale.dict.zh).sort(), Object.keys(seen.locale.dict.en).sort());
  assert.deepEqual(seen.injected, ['remote', 'remote.pluginManager', 'remoteAccess', 'layout', 'remote', 'remote.workspaceFiles', 'commandUi']);
  const [decoration] = seen.decorations;
  assert.equal(decoration.name, 'bots');
  assert.equal(decoration.available(), true);
  decoration.ui.run({});
  assert.deepEqual(seen.selected, ['bots']);
});

test('every literal t() key exists in both dictionaries', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const en = seen.locale.dict.en;
  const used = new Set([...source.matchAll(/\bt\('([A-Za-z_0-9]+)'/g)].map((m) => m[1]));
  for (const key of used) assert.ok(key in en, `missing ${key}`);
  for (const prefix of ['status_running', 'status_idle', 'status_offline', 'tab_chat', 'tab_apps', 'wd1', 'wd7', 'mode_cron', 'kind_reply', 'taskStatus_ended', 'personaText_coder']) assert.ok(prefix in en, prefix);
});

test('the panel lists bots, shows the dispatcher and the chat thread, and sends a message', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  const tree = await renderSettled(panel, {}, hooks);
  const text = collect(tree).join(' ');
  assert.match(text, /Ada/);
  assert.match(text, /@bob/);
  assert.match(text, /Dispatcher/);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-row']).length, 3);
  // The rail's head clears the window chrome Harness puts over the top-left corner when its sidebar is collapsed (#4).
  const [railHead] = findAll(tree, (n) => n.props['data-dsh-bots-rail-head']);
  assert.match(railHead.props.style.paddingTop, /var\(--dsh-frame-leading-clearance, 0px\)/);
  // Initials avatars: derived from the name, pinyin for a Chinese name; no emoji anywhere.
  const letters = findAll(tree, (n) => n.props['data-dsh-bots-initials']).map((n) => n.props['data-dsh-bots-initials']);
  assert.ok(letters.includes('AD'));
  assert.ok(letters.includes('YJ'));
  assert.doesNotMatch(collect(tree).join(' '), /\p{Extended_Pictographic}/u);
  // The primary bot is selected by default, on the Chat tab.
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-detail'] === 'bot-a').length === 1);
  assert.match(text, /Plan the launch/);
  assert.match(text, /Please write the code/);
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-msg'] === 'dm').length >= 1);
  // Running status dot.
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-status'] === 'running').length >= 1);
  // Uploaded image avatar.
  assert.ok(findAll(tree, (n) => n.type === 'img' && n.props.src === '/__dsh_bots/avatar/bot-b?v=1').length >= 1);

  // Type and press Enter.
  const [composer] = findAll(tree, (n) => n.props['data-dsh-bots-composer']);
  composer.props.onChange({ target: { value: 'hello ada' } });
  hooks.rewind();
  const typed = panel({});
  const [box] = findAll(typed, (n) => n.props['data-dsh-bots-composer']);
  let prevented = false;
  box.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => (prevented = true) });
  assert.equal(prevented, true);
  await flush();
  assert.deepEqual(posts.find((p) => p.path.endsWith('/send'))?.body, { to: 'bot-a', text: 'hello ada' });

  // Open conversation → POST open → uiWorkspace.openSession.
  hooks.rewind();
  const again = panel({});
  const [openBtn] = findAll(again, (n) => n.props['data-dsh-bots-open'] === 'bot-a');
  openBtn.props.onClick();
  await flush();
  await flush();
  assert.ok(posts.some((p) => p.path.endsWith('/open') && p.body.id === 'bot-a'));
  assert.deepEqual(seen.opened, ['sess-a']);
  hooks.runCleanups();
});

test('images (0.17): one attached is stored at once and the message names it; a message shows its images, which open large', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const base = globalThis.fetch;
  // The Host stores the image and answers with its id; the page reads the file and previews it.
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/images') && init?.method === 'POST') {
      const body = JSON.parse(init.body);
      posts.push({ path: String(url), body });
      return { ok: true, json: async () => ({ ok: true, image: { id: 'att000000001', url: '/__dsh_bots/image/att000000001', width: 800, height: 600, name: body.name } }) };
    }
    return base(url, init);
  };
  const saved = { FileReader: globalThis.FileReader, createObjectURL: URL.createObjectURL };
  globalThis.FileReader = class {
    readAsDataURL(file) {
      this.result = `data:${file.type};base64,iVBORw0KGgo=`;
      setTimeout(() => this.onload?.(), 0);
    }
  };
  URL.createObjectURL = () => 'blob:preview';
  MESSAGES.push({ id: 'm9', from: 'user', to: 'bot-a', text: '', at: Date.now() - 5_000, kind: 'user', images: [{ id: 'att000000009', url: '/__dsh_bots/image/att000000009', width: 1200, height: 900, name: 'error.png' }] });
  try {
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    let tree = await renderSettled(panel, {}, hooks);
    // A message of images alone shows them, without an empty bubble.
    const [thumb] = findAll(tree, (n) => n.props['data-dsh-bots-msg-image'] === 'att000000009');
    assert.ok(thumb, 'the image of the message');
    assert.equal(findAll(thumb, (n) => n.type === 'img')[0].props.src, '/__dsh_bots/image/att000000009');
    thumb.props.onClick({ stopPropagation() {} });
    hooks.rewind();
    tree = panel({});
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-lightbox'] === 'att000000009').length, 1, 'opened large');

    // Attach one: it is stored at once; the send button takes it without words.
    const file = { name: 'shot.png', type: 'image/png' };
    const [input] = findAll(tree, (n) => n.props['data-dsh-bots-attach-input'] === 'chat');
    input.props.onChange({ target: { files: [file, { name: 'notes.txt', type: 'text/plain' }] } });
    for (let i = 0; i < 3; i += 1) await flush();
    await new Promise((r) => setTimeout(r, 5));
    await flush();
    hooks.rewind();
    tree = panel({});
    const upload = posts.find((p) => p.path.endsWith('/images'));
    assert.deepEqual(upload.body, { mediaType: 'image/png', data: 'data:image/png;base64,iVBORw0KGgo=', name: 'shot.png' });
    assert.equal(posts.filter((p) => p.path.endsWith('/images')).length, 1, 'only the image');
    assert.deepEqual(findAll(tree, (n) => n.props['data-dsh-bots-attached-item']).map((n) => n.props['data-dsh-bots-attached-item']), ['ready']);
    const [sendBtn] = findAll(tree, (n) => n.props['data-dsh-bots-send']);
    assert.equal(sendBtn.props.disabled, false);
    sendBtn.props.onClick();
    await flush();
    assert.deepEqual(posts.find((p) => p.path.endsWith('/send'))?.body, { to: 'bot-a', text: '', images: ['att000000001'] });
    hooks.rewind();
    tree = panel({});
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-attached']).length, 0, 'the composer is clear again');

    // A pasted screenshot is attached too.
    const [box] = findAll(tree, (n) => n.props['data-dsh-bots-composer']);
    let prevented = false;
    box.props.onPaste({ clipboardData: { files: [{ name: 'image.png', type: 'image/png' }] }, preventDefault: () => (prevented = true) });
    assert.equal(prevented, true);
    await new Promise((r) => setTimeout(r, 5));
    await flush();
    hooks.rewind();
    tree = panel({});
    assert.deepEqual(findAll(tree, (n) => n.props['data-dsh-bots-attached-item']).map((n) => n.props['data-dsh-bots-attached-item']), ['ready']);
    assert.equal(posts.filter((p) => p.path.endsWith('/images')).at(-1).body.name, 'image.png');
    hooks.runCleanups();
  } finally {
    MESSAGES.pop();
    globalThis.FileReader = saved.FileReader;
    URL.createObjectURL = saved.createObjectURL;
    globalThis.fetch = base;
  }
});

test('files: one of the conversation\'s folder is picked in the composer, shown before sending and removable, and the message references it; images still drop in', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const base = globalThis.fetch;
  const asked = [];
  // The Host lists the files of the folder the conversation works in, and stores a dropped image.
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.startsWith('/__dsh_bots/files?')) {
      asked.push(path);
      const q = new URL(path, 'http://x').searchParams.get('q');
      const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
      const files = ['README.md', 'docs/plan.md', 'src/app.js'].filter((f) => words.every((w) => f.toLowerCase().includes(w)));
      return { ok: true, json: async () => ({ ok: true, root: '/Users/me/bots/workspace', files, truncated: false }) };
    }
    if (path.endsWith('/images') && init?.method === 'POST') {
      posts.push({ path, body: JSON.parse(init.body) });
      return { ok: true, json: async () => ({ ok: true, image: { id: 'att000000001', url: '/__dsh_bots/image/att000000001', width: 800, height: 600, name: 'shot.png' } }) };
    }
    return base(url, init);
  };
  const saved = { FileReader: globalThis.FileReader, createObjectURL: URL.createObjectURL };
  globalThis.FileReader = class {
    readAsDataURL(file) {
      this.result = `data:${file.type};base64,iVBORw0KGgo=`;
      setTimeout(() => this.onload?.(), 0);
    }
  };
  URL.createObjectURL = () => 'blob:preview';
  MESSAGES.push({ id: 'm8', from: 'user', to: 'bot-a', text: '', at: Date.now() - 5_000, kind: 'user', files: [{ path: '/Users/me/bots/workspace/docs/spec.md', name: 'docs/spec.md' }] });
  try {
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    const again = async (ms = 0) => {
      await new Promise((r) => setTimeout(r, ms));
      await flush();
      hooks.rewind();
      panel({});
      await flush();
      hooks.rewind();
      return panel({});
    };
    let tree = await renderSettled(panel, {}, hooks);
    // A message of references alone shows them: the file's name, its full path behind it.
    const [shown] = findAll(tree, (n) => n.props['data-dsh-bots-msg-file'] === 'docs/spec.md');
    assert.equal(shown.props.title, '/Users/me/bots/workspace/docs/spec.md');
    assert.deepEqual(collect(shown), ['spec.md']);

    // The button opens the picker, which starts in the folder the bot's conversation works in.
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-picker']).length, 0);
    findAll(tree, (n) => n.props['data-dsh-bots-file-button'] === 'chat')[0].props.onClick();
    tree = await again();
    assert.equal(asked[0], '/__dsh_bots/files?bot=bot-a&q=');
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-root'])[0].props['data-dsh-bots-file-root'], '/Users/me/bots/workspace');
    const options = (node) => findAll(node, (n) => n.props['data-dsh-bots-file-option']).map((n) => n.props['data-dsh-bots-file-option']);
    assert.deepEqual(options(tree), ['README.md', 'docs/plan.md', 'src/app.js']);
    // Typing searches by name or path.
    findAll(tree, (n) => n.props['data-dsh-bots-file-search'] === 'chat')[0].props.onChange({ target: { value: 'plan' } });
    hooks.rewind();
    panel({});
    tree = await again(230);
    assert.equal(asked.at(-1), '/__dsh_bots/files?bot=bot-a&q=plan');
    assert.deepEqual(options(tree), ['docs/plan.md']);

    // One click references the file: it shows above the box before sending, and can be removed.
    findAll(tree, (n) => n.props['data-dsh-bots-file-option'] === 'docs/plan.md')[0].props.onClick();
    hooks.rewind();
    tree = panel({});
    const chips = (node) => findAll(node, (n) => n.props['data-dsh-bots-file-ref']).map((n) => n.props['data-dsh-bots-file-ref']);
    assert.deepEqual(chips(tree), ['docs/plan.md']);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-option'] === 'docs/plan.md')[0].props.disabled, true, 'picked already');
    findAll(tree, (n) => n.props['data-dsh-bots-file-ref-remove'] === 'docs/plan.md')[0].props.onClick();
    hooks.rewind();
    tree = panel({});
    assert.deepEqual(chips(tree), []);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-send'])[0].props.disabled, true, 'nothing to send');
    findAll(tree, (n) => n.props['data-dsh-bots-file-option'] === 'docs/plan.md')[0].props.onClick();
    hooks.rewind();
    tree = panel({});

    // References alone are a message: it names the file by its path in the conversation's folder.
    const [sendBtn] = findAll(tree, (n) => n.props['data-dsh-bots-send']);
    assert.equal(sendBtn.props.disabled, false);
    sendBtn.props.onClick();
    await flush();
    assert.deepEqual(posts.find((p) => p.path.endsWith('/send'))?.body, { to: 'bot-a', text: '', files: ['docs/plan.md'] });
    hooks.rewind();
    tree = panel({});
    assert.deepEqual(chips(tree), [], 'the composer is clear again');
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-picker']).length, 0, 'and the picker closed');

    // An image dropped on the composer is still attached.
    const box = () => findAll(tree, (n) => n.props['data-dsh-bots-composer-box'])[0];
    const drop = (...files) => box().props.onDrop({ dataTransfer: { types: ['Files'], files }, preventDefault() {} });
    const search = () => findAll(tree, (n) => n.props['data-dsh-bots-file-search'] === 'chat')[0];
    drop({ name: 'shot.png', type: 'image/png' });
    tree = await again(5);
    assert.equal(posts.filter((p) => p.path.endsWith('/images')).length, 1);
    assert.deepEqual(findAll(tree, (n) => n.props['data-dsh-bots-attached-item']).map((n) => n.props['data-dsh-bots-attached-item']), ['ready']);
    assert.doesNotMatch(collect(tree).join('\n'), /can't tell where/);
    // A file that is no image, of which the page does not learn the path, opens the picker on its name: one click references it.
    drop({ name: 'plan.md', type: 'text/markdown' });
    tree = await again();
    assert.equal(posts.filter((p) => p.path.endsWith('/images')).length, 1, 'not uploaded');
    assert.match(collect(tree).join('\n'), /The panel can't tell where "plan\.md" is: click it in the list to reference it\./);
    assert.equal(search().props.value, 'plan.md');
    assert.equal(asked.at(-1), '/__dsh_bots/files?bot=bot-a&q=plan.md');
    assert.deepEqual(options(tree), ['docs/plan.md']);
    findAll(tree, (n) => n.props['data-dsh-bots-file-option'] === 'docs/plan.md')[0].props.onClick();
    hooks.rewind();
    tree = panel({});
    assert.deepEqual(chips(tree), ['docs/plan.md']);
    // Closed, the picker opens again on an empty search.
    findAll(tree, (n) => n.props['data-dsh-bots-file-picker-close'] === 'chat')[0].props.onClick();
    hooks.rewind();
    tree = panel({});
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-picker']).length, 0);
    findAll(tree, (n) => n.props['data-dsh-bots-file-button'] === 'chat')[0].props.onClick();
    tree = await again();
    assert.equal(search().props.value, '');
    findAll(tree, (n) => n.props['data-dsh-bots-file-picker-close'] === 'chat')[0].props.onClick();
    hooks.rewind();
    tree = panel({});
    // Images and files dropped together: the image is attached, and a file whose full path the desktop shell tells is referenced by it.
    drop({ name: 'chart.png', type: 'image/png' }, { name: 'report.pdf', type: 'application/pdf', path: '/Users/me/Desktop/report.pdf' });
    tree = await again(5);
    assert.equal(posts.filter((p) => p.path.endsWith('/images')).length, 2);
    assert.deepEqual(chips(tree), ['docs/plan.md', '/Users/me/Desktop/report.pdf']);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-picker']).length, 0, 'nothing to pick');
    // A message references ten files at most.
    drop(...Array.from({ length: 10 }, (_, i) => ({ name: `n${i}.txt`, type: 'text/plain', path: `/Users/me/notes/n${i}.txt` })));
    tree = await again();
    assert.equal(chips(tree).length, 10);
    assert.deepEqual(chips(tree).slice(0, 3), ['docs/plan.md', '/Users/me/Desktop/report.pdf', '/Users/me/notes/n0.txt']);
    assert.match(collect(tree).join('\n'), /A message references at most 10 files/);
    hooks.runCleanups();
  } finally {
    MESSAGES.pop();
    globalThis.FileReader = saved.FileReader;
    URL.createObjectURL = saved.createObjectURL;
    globalThis.fetch = base;
  }
});

test('files: a bot is not tied to its folder: a pasted full path or another folder is searched, and those files are referenced by their full paths', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const base = globalThis.fetch;
  const asked = [];
  // The Host answers for the conversation's folder, for a typed full path and for a chosen folder.
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (!path.startsWith('/__dsh_bots/files?')) return base(url, init);
    asked.push(path);
    const params = new URL(path, 'http://x').searchParams;
    const answer = params.get('q').startsWith('/')
      ? { root: '/Users/me/notes/', files: ['todo.md'], elsewhere: true }
      : params.get('dir')
        ? { root: params.get('dir'), files: ['docs/spec.md', 'README.md'], elsewhere: true }
        : { root: '/Users/me/bots/workspace', files: ['README.md'], elsewhere: false };
    return { ok: true, json: async () => ({ ok: true, truncated: false, ...answer }) };
  };
  let dialog = async () => '/Users/me/code/site';
  globalThis.__DSH_DIRECTORY_PICKER__ = { pick: () => dialog() };
  try {
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    const again = async (ms = 0) => {
      await new Promise((r) => setTimeout(r, ms));
      await flush();
      hooks.rewind();
      panel({});
      await flush();
      hooks.rewind();
      return panel({});
    };
    const one = (node, attr, value) => findAll(node, (n) => (value === undefined ? n.props[attr] : n.props[attr] === value))[0];
    const options = (node) => findAll(node, (n) => n.props['data-dsh-bots-file-option']).map((n) => n.props['data-dsh-bots-file-option']);
    const chips = (node) => findAll(node, (n) => n.props['data-dsh-bots-file-ref']).map((n) => n.props['data-dsh-bots-file-ref']);
    let tree = await renderSettled(panel, {}, hooks);
    one(tree, 'data-dsh-bots-file-button', 'chat').props.onClick();
    tree = await again();
    assert.equal(one(tree, 'data-dsh-bots-file-search', 'chat').props.placeholder, 'Search by file name, or paste a full path');
    assert.equal(one(tree, 'data-dsh-bots-file-root').props['data-elsewhere'], undefined);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-dir-reset']).length, 0, 'nothing to go back from');
    one(tree, 'data-dsh-bots-file-option', 'README.md').props.onClick();
    hooks.rewind();
    tree = panel({});
    assert.deepEqual(chips(tree), ['README.md']);

    // A full path pasted in the search box: the Host looks where it leads, and the file is referenced by its full path.
    one(tree, 'data-dsh-bots-file-search', 'chat').props.onChange({ target: { value: '/Users/me/notes/todo' } });
    hooks.rewind();
    panel({});
    tree = await again(230);
    assert.equal(asked.at(-1), `/__dsh_bots/files?bot=bot-a&q=${encodeURIComponent('/Users/me/notes/todo')}`);
    assert.equal(one(tree, 'data-dsh-bots-file-root').props['data-dsh-bots-file-root'], '/Users/me/notes/');
    assert.equal(one(tree, 'data-dsh-bots-file-root').props['data-elsewhere'], true);
    assert.equal(one(tree, 'data-dsh-bots-file-option', 'todo.md').props.title, '/Users/me/notes/todo.md');
    one(tree, 'data-dsh-bots-file-option', 'todo.md').props.onClick();
    hooks.rewind();
    tree = panel({});
    assert.deepEqual(chips(tree), ['README.md', '/Users/me/notes/todo.md']);
    assert.deepEqual(collect(one(tree, 'data-dsh-bots-file-ref', '/Users/me/notes/todo.md')), ['todo.md'], 'shown by its name, the full path behind it');
    assert.equal(one(tree, 'data-dsh-bots-file-option', 'todo.md').props.disabled, true, 'picked already');

    // "Another folder" opens the Host's folder dialog; the picker then searches that folder.
    one(tree, 'data-dsh-bots-file-dir', 'chat').props.onClick();
    tree = await again(5);
    assert.equal(asked.at(-1), `/__dsh_bots/files?bot=bot-a&q=&dir=${encodeURIComponent('/Users/me/code/site')}`);
    assert.equal(one(tree, 'data-dsh-bots-file-search', 'chat').props.value, '', 'the typed path is cleared');
    assert.deepEqual(options(tree), ['docs/spec.md', 'README.md']);
    assert.equal(one(tree, 'data-dsh-bots-file-option', 'README.md').props.disabled, false, 'another README than the one picked');
    one(tree, 'data-dsh-bots-file-option', 'docs/spec.md').props.onClick();
    hooks.rewind();
    tree = panel({});
    assert.deepEqual(chips(tree), ['README.md', '/Users/me/notes/todo.md', '/Users/me/code/site/docs/spec.md']);
    // A dialog closed without a choice changes nothing; one that fails says so.
    dialog = async () => null;
    one(tree, 'data-dsh-bots-file-dir', 'chat').props.onClick();
    tree = await again(5);
    assert.equal(one(tree, 'data-dsh-bots-file-root').props['data-dsh-bots-file-root'], '/Users/me/code/site');
    dialog = async () => {
      throw new Error('no dialog');
    };
    one(tree, 'data-dsh-bots-file-dir', 'chat').props.onClick();
    tree = await again(5);
    assert.match(collect(tree).join('\n'), /The folder dialog is unavailable here; type or paste the path instead\./);
    // Back to the conversation's folder.
    const calls = asked.length;
    one(tree, 'data-dsh-bots-file-dir-reset', 'chat').props.onClick();
    tree = await again(5);
    assert.equal(asked.length, calls + 1);
    assert.equal(asked.at(-1), '/__dsh_bots/files?bot=bot-a&q=');
    assert.equal(one(tree, 'data-dsh-bots-file-root').props['data-dsh-bots-file-root'], '/Users/me/bots/workspace');
    assert.equal(one(tree, 'data-dsh-bots-file-option', 'README.md').props.disabled, true);

    one(tree, 'data-dsh-bots-send').props.onClick();
    await flush();
    assert.deepEqual(posts.find((p) => p.path.endsWith('/send'))?.body, { to: 'bot-a', text: '', files: ['README.md', '/Users/me/notes/todo.md', '/Users/me/code/site/docs/spec.md'] });

    // Without a folder dialog (a Host that has none) the button is not offered: a path can still be pasted.
    delete globalThis.__DSH_DIRECTORY_PICKER__;
    hooks.rewind();
    tree = panel({});
    one(tree, 'data-dsh-bots-file-button', 'chat').props.onClick();
    tree = await again();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-picker']).length, 1);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-dir']).length, 0);
    hooks.runCleanups();
  } finally {
    delete globalThis.__DSH_DIRECTORY_PICKER__;
    globalThis.fetch = base;
  }
});

test('each tab renders: profile, skills, schedules, connections, and the activity view', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const tabTo = async (id) => {
    const [tab] = findAll(tree, (n) => n.props['data-dsh-bots-tab'] === id);
    tab.props.onClick();
    for (let i = 0; i < 3; i += 1) {
      hooks.rewind();
      tree = panel({});
      await flush();
    }
    hooks.rewind();
    tree = panel({});
    return collect(tree).join(' ');
  };

  let text = await tabTo('profile');
  assert.match(text, /Persona/);
  assert.match(text, /Abilities/);
  assert.match(text, /Advanced: per tool \(1 of 2 allowed\)/);
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-avatar-editor']).length === 1);
  const boxes = findAll(tree, (n) => n.type === 'input' && n.props.type === 'checkbox');
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0].props.checked, false); // bash denied

  text = await tabTo('skills');
  assert.match(text, /weekly/);
  assert.match(text, /Add from Harness/);
  assert.match(text, /Import from GitHub/);
  assert.match(text, /Let the bot write it/);
  assert.match(text, /Write by hand/);

  text = await tabTo('schedules');
  assert.match(text, /Morning brief/);
  assert.match(text, /Every day 09:00 \(Asia\/Singapore\)/);
  assert.match(text, /Weekdays 10:30 \(UTC\)/);
  assert.match(text, /Next in 1 h/);
  // Create a new schedule: weekly.
  const [add] = findAll(tree, (n) => n.props['data-dsh-bots-add-schedule']);
  add.props.onClick();
  hooks.rewind();
  tree = panel({});
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-schedule-editor']).length === 1);

  text = await tabTo('connections');
  assert.match(text, /Connections \(0\/20\)/);
  assert.match(text, /Not connected to any app yet/);
  assert.match(text, /The team’s apps this bot uses/);
  assert.doesNotMatch(text, /App gallery/, 'the library is on the Apps view');

  // Activity.
  const [act] = findAll(tree, (n) => n.props['data-dsh-bots-activity']);
  act.props.onClick();
  for (let i = 0; i < 3; i += 1) {
    hooks.rewind();
    tree = panel({});
    await flush();
  }
  hooks.rewind();
  tree = panel({});
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-timeline']).length === 1);
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-event']).length === 3);
  assert.equal(posts.length, 0);
  hooks.runCleanups();
});

test('tool views render with partial args, then with the result meta', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  mockFetch();
  const view = (key) => seen.slots.find((s) => s.options.name === 'tool.call.toolview' && s.options.key === key).component;

  hooks.reset();
  let tree = view('bot_send_message')({ phase: 'preparing', block: { callId: 'c1', argsRaw: '{"to":"@bob","text":"Write the co' } });
  let text = collect(tree).join(' ');
  assert.match(text, /preparing/);
  assert.match(text, /Write the co/);

  hooks.reset();
  tree = view('bot_send_message')({
    phase: 'result',
    block: { callId: 'c1', call: { argsRaw: '{"to":"@bob","text":"Write the code"}' }, content: [{ type: 'text', text: 'Delivered' }], isError: false, meta: { to: { id: 'bot-b', name: 'Bob', handle: 'bob', avatar: BOTS[1].avatar }, from: { id: 'bot-a', name: 'Ada', handle: 'ada', avatar: BOTS[0].avatar } } },
  });
  text = collect(tree).join(' ');
  assert.match(text, /Bob/);
  assert.match(text, /Ada/);
  assert.match(text, /Delivered/);

  for (const key of ['bot_create', 'bot_update', 'bot_delete']) {
    hooks.reset();
    tree = view(key)({ phase: 'running', block: { callId: 'x', argsRaw: '{"name":"Cleo","initials":"CL","bot":"@ada","bio":"x"' } });
    assert.ok(collect(tree).join(' ').length > 0);
    hooks.reset();
    tree = view(key)({ phase: 'result', block: { callId: 'x', argsRaw: '{}', isError: false, content: [], meta: { bot: { id: 'bot-z', name: 'Cleo', handle: 'cleo', avatar: { kind: 'initials', color: '#f00' }, role: 'bot' } } } });
    assert.match(collect(tree).join(' '), /Cleo/);
  }
  hooks.reset();
  tree = view('bot_list')({ phase: 'result', block: { callId: 'l', content: [], meta: { bots: [{ id: 'q', name: 'Quinn', handle: 'quinn', avatar: null, role: 'primary' }] } } });
  assert.match(collect(tree).join(' '), /Quinn/);

  hooks.reset();
  tree = view('bot_schedule')({ phase: 'running', block: { callId: 's', argsRaw: '{"action":"create","title":"Brief","kind":"weekly","time":"08:15","weekdays":[6,7],"time_zone":"UTC"}' } });
  text = collect(tree).join(' ');
  assert.match(text, /Brief/);
  assert.match(text, /Sat, Sun 08:15 \(UTC\)/);
  hooks.reset();
  tree = view('bot_schedule')({ phase: 'result', block: { callId: 's', isError: true, content: [{ type: 'text', text: 'no such task' }] } });
  assert.match(collect(tree).join(' '), /no such task/);
  hooks.runCleanups();
});

test('the header badge and the session row show the bot of a bot conversation', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  mockFetch();
  const badge = seen.slots.find((s) => s.options.name === 'conversation.session.header.utilities').component;
  const row = seen.slots.find((s) => s.options.name === 'sidebar.session.row.leading').component;
  hooks.reset();
  badge({ sessionId: 'sess-b' });
  await flush();
  await flush();
  hooks.rewind();
  const tree = badge({ sessionId: 'sess-b' });
  assert.ok(tree, 'a badge for a bot session');
  assert.equal(tree.props['data-dsh-bots-badge'], 'bot-b');
  assert.match(collect(tree).join(' '), /Bob/);
  tree.props.onClick();
  assert.deepEqual(seen.selected, ['bots']);
  hooks.reset();
  assert.equal(badge({ sessionId: 'other' }), null);
  hooks.reset();
  assert.equal(row({ sessionId: 'sess-a' }).props['data-dsh-bots-row-avatar'], 'bot-a');
  hooks.runCleanups();
});

test('the panel says so when the Host is unreachable', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => null });
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  const tree = await renderSettled(panel, {}, hooks);
  assert.match(collect(tree).join(' '), /not reachable/);
  hooks.runCleanups();
});

test('the client derives initials exactly like the Host, including pinyin', async () => {
  const { initialsOf } = await import('../lib/store.mjs');
  const start = source.indexOf('const PINYIN_BOUNDS');
  const end = source.indexOf('/** The letters an avatar shows');
  const clientInitials = new Function(`${source.slice(start, end)}; return initialsOf;`)();
  for (const name of ['研究员', '数据侠', '文书', '小研', 'Atlas 调度员', 'Data Scout', 'Atlas', 'DataBot', 'ada lovelace', 'x', '', 'Ölaf', '7up']) {
    assert.equal(clientInitials(name), initialsOf(name), name);
  }
  assert.equal(clientInitials('研究员'), 'YJ');
  assert.equal(clientInitials('Atlas 调度员'), 'AD');
});

test('no emoji in the client source', () => {
  const hits = [...source.matchAll(/\p{Extended_Pictographic}/gu)].map((m) => m[0]).filter((c) => c !== '↗'); // the text arrow on external links
  assert.deepEqual(hits, []);
  assert.doesNotMatch(source, /EMOJIS|TEMPLATE_ICONS|kind: 'emoji'/);
});

/** Render the panel, pick a bot and open a tab. */
async function openTab(id, botId = 'bot-b', services = {}) {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext({ services });
  exports.apply(ctx);
  const posts = mockFetch();
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const rerender = async (n = 3) => {
    for (let i = 0; i < n; i += 1) {
      hooks.rewind();
      tree = panel({});
      await flush();
    }
    hooks.rewind();
    tree = panel({});
    return tree;
  };
  findAll(tree, (n) => n.props['data-dsh-bots-row'] === botId)[0].props.onClick();
  await rerender();
  findAll(tree, (n) => n.props['data-dsh-bots-tab'] === id)[0].props.onClick();
  await rerender();
  return { hooks, posts, panel, get tree() { return tree; }, rerender };
}

/** Mount the panel and open the team's Apps view from the rail. */
async function openApps() {
  const v = await mountPanel();
  findAll(v.tree, (n) => n.props['data-dsh-bots-apps-entry'])[0].props.onClick();
  await v.rerender();
  return v;
}

test('0.23: the Apps view lists the team\'s apps once, with who uses each, above the library', async () => {
  const v = await openApps();
  const text = collect(v.tree).join(' ');
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-apps-view']).length === 1);
  assert.match(text, /Shared by the whole team/);
  assert.match(text, /Added \(2\)/);
  assert.match(text, /mcp__tavily__\*/);
  assert.match(text, /Tavily Search needs: API key/);
  assert.match(text, /Used by Bob/);
  assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-app-used'] !== undefined).map((n) => n.props['data-dsh-bots-app-used']), [1, 1]);
  // The library: Harness's Computer Use first, then Axline, then the featured apps and the categories.
  const [cu] = findAll(v.tree, (n) => n.props['data-dsh-bots-cu']);
  assert.equal(cu.props['data-dsh-bots-cu'], 'off');
  assert.match(collect(cu).join(' '), /Computer Use .*Not turned on/);
  const [ax] = findAll(v.tree, (n) => n.props['data-dsh-bots-axline']);
  const axText = collect(ax).join(' ');
  assert.match(axText, /Axline .*Featured .*Not installed/);
  assert.match(axText, /formerly Open Computer Use/);
  assert.match(axText, /Install Axline .*Install now/);
  assert.match(axText, /\/Users\/x\/\.local\/share\/axline\/axline/);
  assert.deepEqual(findAll(v.tree, (n) => n === cu || n === ax || n.props['data-dsh-bots-gallery-grid']).slice(0, 2), [cu, ax]);
  // Axline is not listed a second time among the featured apps or under its category.
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-template'] === 'open-computer-use').length, 1);
  assert.match(text, /App gallery/);
  assert.match(text, /Featured/);
  assert.match(text, /China/); // the region badge on Amap
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-cat'] === 'search').length === 1);
  // The team has Tavily: its card says so, and another one (another account) can still be added.
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-template-added'] === 'tavily').length >= 1);
  const [another] = findAll(v.tree, (n) => n.props['data-dsh-bots-add-app'] === 'tavily');
  assert.equal(another.props.disabled, false);
  assert.match(collect(another).join(' '), /Add another/);
  // The rail tile reads how many there are.
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-apps-entry'])[0].props.title, 'Apps · 2 added');
  v.hooks.runCleanups();
});

test('apps: installed rows show the setup issue; Configure opens a form built from fields, with the bots that use it', async () => {
  const v = await openApps();
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-app-issue'] === 'app2').length === 1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-configure'] === 'app2')[0].props.onClick();
  await v.rerender();
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-app-form'] === 'tavily').length === 1);
  let [key] = findAll(v.tree, (n) => n.props['data-dsh-bots-app-field'] === 'TAVILY_API_KEY');
  assert.equal(key.type, 'input');
  assert.equal(key.props.type, 'password');
  const text = collect(v.tree).join(' ');
  assert.match(text, /API key/);
  assert.match(text, /Connect to these bots/);
  assert.ok(findAll(v.tree, (n) => n.type === 'a' && n.props.href === 'https://app.tavily.com').length >= 1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-app-save'])[0].props.disabled, true);
  // Bob uses it; Ada is ticked too.
  const ticks = () => findAll(v.tree, (n) => n.props['data-dsh-bots-app-bot']).map((n) => [n.props['data-dsh-bots-app-bot'], n.props['data-active']]);
  assert.deepEqual(ticks(), [['bot-a', false], ['bot-b', true], ['bot-c', false]]);
  findAll(v.tree, (n) => n.props['data-dsh-bots-app-bot'] === 'bot-a')[0].props.onClick();
  await v.rerender(1);
  assert.deepEqual(ticks(), [['bot-a', true], ['bot-b', true], ['bot-c', false]]);
  findAll(v.tree, (n) => n.props['data-dsh-bots-eye'] === 'TAVILY_API_KEY')[0].props.onClick();
  await v.rerender(1);
  [key] = findAll(v.tree, (n) => n.props['data-dsh-bots-app-field'] === 'TAVILY_API_KEY');
  assert.equal(key.props.type, 'text');
  key.props.onChange({ target: { value: ' tvly-123 ' } });
  await v.rerender(1);
  const save = findAll(v.tree, (n) => n.props['data-dsh-bots-app-save'])[0];
  assert.equal(save.props.disabled, false);
  save.props.onClick();
  await flush();
  const post = v.posts.find((p) => p.path.endsWith('/apps/save'));
  assert.ok(post, 'saved');
  assert.deepEqual(post.body, { app: { id: 'app2', name: 'Tavily Search', serverName: 'tavily', values: { TAVILY_API_KEY: 'tvly-123' } }, bots: ['bot-b', 'bot-a'] });
  assert.equal(v.posts.filter((p) => p.path === '/__dsh_bots/save').length, 0, 'the bot is not saved for its apps');
  v.hooks.runCleanups();
});

test('apps: adding opens the form with defaults and no bot ticked; a taken server name gets a number; search finds one', async () => {
  const v = await openApps();
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-app'] === 'fetch')[0].props.onClick();
  await v.rerender(1);
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-app-form'] === 'fetch').length === 1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-app-bot'] === 'bot-c')[0].props.onClick();
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-app-save'])[0].props.onClick();
  await flush();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/apps/save')).body, { app: { template: 'fetch', name: 'Fetch', serverName: 'fetch', values: {} }, bots: ['bot-c'] });
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-app'] === 'filesystem')[0].props.onClick();
  await v.rerender(1);
  const [dirs] = findAll(v.tree, (n) => n.props['data-dsh-bots-app-field'] === 'dirs');
  assert.equal(dirs.type, 'textarea');
  assert.equal(dirs.props.value, '/Users/x/Documents');
  assert.match(collect(v.tree).join(' '), /Absolute paths\./);
  dirs.props.onChange({ target: { value: '/a\n\n /b ' } });
  await v.rerender(1);
  v.posts.length = 0;
  findAll(v.tree, (n) => n.props['data-dsh-bots-app-save'])[0].props.onClick();
  await flush();
  const added = v.posts.find((p) => p.path.endsWith('/apps/save')).body;
  assert.equal(added.app.template, 'filesystem');
  assert.equal(added.app.serverName, 'files-2'); // "files" is the custom app's
  assert.deepEqual(added.app.values, { dirs: '/a\n/b' });
  assert.deepEqual(added.bots, []);
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-app-search'])[0].props.onChange({ target: { value: 'amap' } });
  await v.rerender(1);
  const cards = findAll(v.tree, (n) => n.props['data-dsh-bots-template']).map((n) => n.props['data-dsh-bots-template']);
  assert.deepEqual(cards, ['amap']);
  v.hooks.runCleanups();
});

test('0.23: a bot\'s Connections lists the team\'s apps it uses; connecting picks from the rest, or adds a new one', async () => {
  const v = await openTab('connections', 'bot-b');
  let text = collect(v.tree).join(' ');
  assert.match(text, /Connections \(2\/20\)/);
  assert.match(text, /Tavily Search needs: API key/);
  assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-app']).map((n) => n.props['data-dsh-bots-app']), ['app1', 'app2']);
  assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-configure'] === 'app2')[0]).join(' '), /Fill in/);
  // Disconnecting an MCP app is one click.
  findAll(v.tree, (n) => n.props['data-dsh-bots-disconnect'] === 'app1')[0].props.onClick();
  await flush();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/apps/connect')).body, { botId: 'bot-b', appId: 'app1', on: false });
  // Bob has every app of the team: the picker says so and offers a new one.
  findAll(v.tree, (n) => n.props['data-dsh-bots-connect-app'])[0].props.onClick();
  await v.rerender(1);
  assert.match(collect(v.tree).join(' '), /This bot uses every app the team has/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-new-app'])[0].props.onClick();
  await v.rerender(1);
  text = collect(v.tree).join(' ');
  assert.match(text, /Add an app for Bob/);
  // Nothing to fill in: added and connected to Bob at once.
  v.posts.length = 0;
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-app'] === 'fetch')[0].props.onClick();
  await flush();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/apps/save')).body, { app: { template: 'fetch', name: 'Fetch', serverName: 'fetch', values: {} }, bots: ['bot-b'] });
  v.hooks.runCleanups();

  // Ada uses none: the picker lists both, and connecting posts each.
  const w = await openTab('connections', 'bot-a');
  assert.ok(findAll(w.tree, (n) => n.props['data-dsh-bots-no-connections']).length === 1);
  findAll(w.tree, (n) => n.props['data-dsh-bots-connect-app'])[0].props.onClick();
  await w.rerender(1);
  assert.deepEqual(findAll(w.tree, (n) => n.props['data-dsh-bots-connect-item']).map((n) => n.props['data-dsh-bots-connect-item']), ['app1', 'app2']);
  for (const id of ['app1', 'app2']) {
    findAll(findAll(w.tree, (n) => n.props['data-dsh-bots-connect-item'] === id)[0], (n) => n.type === 'input')[0].props.onChange();
    await w.rerender(1);
  }
  findAll(w.tree, (n) => n.props['data-dsh-bots-connect-go'])[0].props.onClick();
  for (let i = 0; i < 4; i += 1) await flush();
  assert.deepEqual(w.posts.filter((p) => p.path.endsWith('/apps/connect')).map((p) => p.body), [{ botId: 'bot-a', appId: 'app1' }, { botId: 'bot-a', appId: 'app2' }]);
  w.hooks.runCleanups();
});

test('apps: a custom server keeps the raw editor, with the bots that use it', async () => {
  const v = await openApps();
  findAll(v.tree, (n) => n.props['data-dsh-bots-configure'] === 'app1')[0].props.onClick();
  await v.rerender(1);
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-app-editor']).length === 1);
  assert.match(collect(v.tree).join(' '), /Command/);
  assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-app-bot'] && n.props['data-active']).map((n) => n.props['data-dsh-bots-app-bot']), ['bot-b']);
  v.hooks.runCleanups();
});

test('profile avatar: AI generation when imageGen, clearing an image, letters, and the hint without imageGen', async () => {
  let v = await openTab('profile');
  let text = collect(v.tree).join(' ');
  assert.match(text, /Upload image/);
  assert.match(text, /Generate with AI/);
  assert.match(text, /Use letters instead/);
  assert.doesNotMatch(text, /Install the Images plugin/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-avatar-clear'])[0].props.onClick();
  await flush();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/avatar/clear')).body, { id: 'bot-b' });
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-avatar-generate'])[0].props.onClick();
  await v.rerender(1);
  const [form] = findAll(v.tree, (n) => n.props['data-dsh-bots-generate-form']);
  findAll(form, (n) => n.type === 'input')[0].props.onChange({ target: { value: 'pixel art' } });
  await v.rerender(1);
  let release;
  const gate = new Promise((r) => (release = r));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/avatar/generate')) {
      v.posts.push({ path: String(url), body: JSON.parse(init.body) });
      await gate;
      return { ok: true, json: async () => ({ ok: true, bot: { ...BOTS[1], avatar: { kind: 'image', url: '/__dsh_bots/avatar/bot-b?v=2', color: '#3b82f6', source: 'ai' } } }) };
    }
    return realFetch(url, init);
  };
  findAll(v.tree, (n) => n.props['data-dsh-bots-generate-go'])[0].props.onClick();
  await flush();
  v.hooks.rewind();
  const busy = v.panel({});
  assert.match(collect(busy).join(' '), /Generating… \(up to a minute\)/);
  assert.equal(findAll(busy, (n) => n.props['data-dsh-bots-avatar-upload'])[0].props.disabled, true);
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/avatar/generate')).body, { id: 'bot-b', style: 'pixel art' });
  release();
  await v.rerender(2);
  assert.doesNotMatch(collect(v.tree).join(' '), /Generating…/);
  v.hooks.runCleanups();

  CATALOG.imageGen = false;
  try {
    v = await openTab('profile', 'bot-a');
    text = collect(v.tree).join(' ');
    assert.match(text, /Install the Images plugin to generate avatars with AI/);
    assert.doesNotMatch(text, /Generate with AI/);
    const [letters] = findAll(v.tree, (n) => n.props['data-dsh-bots-letters']);
    assert.equal(letters.props.placeholder, 'AD');
    letters.props.onChange({ target: { value: 'xq9' } });
    await v.rerender(1);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-letters'])[0].props.value, 'XQ');
    findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
    await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/save')).body.bot.avatar, { kind: 'initials', text: 'XQ', color: '#7c5cff' });
    v.hooks.runCleanups();
  } finally {
    CATALOG.imageGen = true;
  }
});

test('the zh dictionary has the Chinese persona templates and the imageGen hint', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { zh } = seen.locale.dict;
  assert.equal(zh.lang, 'zh');
  assert.equal(zh.imageGenMissing, '安装「图片」插件后可用 AI 生成头像（「应用」页的推荐里可以一键安装）');
  for (const id of ['researcher', 'coder', 'writer', 'analyst', 'ops']) assert.match(zh[`personaText_${id}`], /^你是/);
  assert.equal(zh.regionCn, '中国');
});

/** Render the panel with a different roster (restored afterwards). */
async function withRoster(bots, fn) {
  const saved = STATE.bots;
  const savedPrimary = STATE.primaryId;
  STATE.bots = bots;
  STATE.primaryId = bots.find((b) => b.role === 'primary')?.id ?? null;
  try {
    return await fn();
  } finally {
    STATE.bots = saved;
    STATE.primaryId = savedPrimary;
  }
}
async function mountPanel() {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const rerender = async (n = 3) => {
    for (let i = 0; i < n; i += 1) {
      hooks.rewind();
      tree = panel({});
      await flush();
    }
    hooks.rewind();
    tree = panel({});
    return tree;
  };
  return { hooks, posts, panel, get tree() { return tree; }, rerender };
}

test('the window can be moved by the top of every view; menus and dividers over it stay clickable', async () => {
  // Harness on macOS drags the window by the rows marked `data-window-drag`, and by nothing else.
  const v = await mountPanel();
  const rows = (tree) => findAll(tree, (n) => n.props['data-window-drag']);
  const main = () => findAll(v.tree, (n) => n.props.className === 'dshb-preview-main')[0];
  assert.ok(rows(v.tree).some((n) => n.props['data-dsh-bots-rail-head']));
  assert.ok(rows(v.tree).some((n) => n.props['data-dsh-bots-notices']));
  // The strip comes before the notices and the page: where they overlap, what those exclude wins.
  const [column] = findAll(v.tree, (n) => n.props.style?.container === 'dshb-content / inline-size');
  assert.ok(column.children[0].props['data-dsh-bots-drag-strip']);
  const header = () => rows(main());
  assert.equal(header().length, 1, 'bot');
  for (const [entry, title] of [['needs-entry', /Requests/], ['tasks-entry', /Tasks/], ['activity', /Activity/], ['office-entry', /Office/], ['usage-entry', /Usage/], ['memory-entry', /memory/i], ['apps-entry', /Apps/]]) {
    click(v.tree, `data-dsh-bots-${entry}`);
    await v.rerender();
    assert.equal(header().length, 1, entry);
    assert.match(collect(header()[0]).join(' '), title, entry);
  }
  for (const [entry, row, id] of [['needs-entry', 'data-dsh-bots-need', 'nwaiting1'], ['tasks-entry', 'data-dsh-bots-task', 'tquestion']]) {
    click(v.tree, `data-dsh-bots-${entry}`);
    await v.rerender();
    click(v.tree, row, id);
    await v.rerender();
    assert.deepEqual(header().map((n) => n.type), ['header'], id);
  }
  // The gallery scrolls under its own title, so only the strip moves the window there.
  click(v.tree, 'data-dsh-bots-teams-entry');
  await v.rerender();
  assert.deepEqual(header(), []);
  click(v.tree, 'data-dsh-bots-new');
  await v.rerender();
  const [menu] = findAll(v.tree, (n) => n.props.role === 'menu');
  assert.equal(menu.props['data-window-drag-exclude'], true);
  v.hooks.runCleanups();
});

test('teams: an (almost) empty roster shows the hero with team cards; details show skill chips and timing', async () => {
  await withRoster([BOTS[0]], async () => {
    const v = await mountPanel();
    let text = collect(v.tree).join(' ');
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-teams'] === 'hero').length === 1);
    assert.match(text, /Build your bot team/);
    assert.match(text, /One-person company/);
    assert.match(text, /2 bots · 3 skills · 2 scheduled tasks/);
    assert.match(text, /Growth & content/);
    // A team has no lead: no member wears the crown.
    assert.equal(findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-team'] === 'opc')[0], (n) => n.props.title === 'Dispatcher').length, 0);
    findAll(v.tree, (n) => n.props['data-dsh-bots-team-detail'] === 'opc')[0].props.onClick();
    await v.rerender(1);
    text = collect(v.tree).join(' ');
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-team-modal'] === 'opc').length === 1);
    // The dispatcher you have hands out the work and takes the routine.
    const desk = findAll(v.tree, (n) => n.props['data-dsh-bots-team-desk'] === 'bot-a')[0];
    assert.match(collect(desk).join(' '), /Ada .*Your dispatcher hands out this team's work.*Morning brief/);
    assert.match(text, /Weekdays 09:00/);
    assert.match(text, /Every Fri 17:30/);
    const morning = findAll(v.tree, (n) => n.props['data-dsh-bots-team-skill'] === 'morning')[0];
    assert.equal(morning.props['data-available'], false);
    assert.match(morning.props.title, /will be skipped/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-team-skill'] === 'webapp-testing')[0].props['data-source'], 'import');
    assert.match(text, /keys are filled in later/);
    v.hooks.runCleanups();
  });
});

test('teams: hiring posts {id, lang}, shows the result, and the kickoff goes to the dispatcher', async () => {
  await withRoster([{ ...BOTS[0], skills: [] }], async () => {
    const v = await mountPanel();
    findAll(v.tree, (n) => n.props['data-dsh-bots-hire'] === 'opc')[0].props.onClick();
    await v.rerender(3);
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/teams/hire')).body, { id: 'opc', lang: 'en' });
    const text = collect(v.tree).join(' ');
    assert.match(text, /One-person company is ready/);
    assert.match(text, /Hi, introduce the team\./);
    assert.match(text, /Tavily Search/); // Bob's app needs a key
    assert.match(text, /Skipped 1 items/);
    const kick = findAll(v.tree, (n) => n.props['data-dsh-bots-kickoff'] === 'bot-a')[0];
    assert.match(collect(kick).join(' '), /Send the kickoff to Ada/);
    kick.props.onClick();
    await v.rerender(2);
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/send')).body, { to: 'bot-a', text: 'Hi, introduce the team.' });
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-detail'] === 'bot-a').length === 1);
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-tab'] === 'chat' && n.props['data-active'] === true).length === 1);
    v.hooks.runCleanups();
  });
});

test('0.23: an app the team has already reads as added on the template; after hiring, Fill in opens its form on the Apps view', async () => {
  const forge = TEAMS[0].bots.find((b) => b.key === 'builder');
  const savedApps = forge.apps;
  forge.apps = [{ id: 'tavily', available: true, added: true }];
  try {
    await withRoster([{ ...BOTS[0], skills: [] }], async () => {
      const v = await mountPanel();
      findAll(v.tree, (n) => n.props['data-dsh-bots-team-detail'] === 'opc')[0].props.onClick();
      await v.rerender(1);
      const [chip] = findAll(v.tree, (n) => n.props['data-dsh-bots-team-app'] === 'tavily');
      assert.equal(chip.props['data-added'], true);
      assert.match(chip.props.title, /The team has it/);
      assert.doesNotMatch(collect(v.tree).join(' '), /keys are filled in later/);
      v.hooks.runCleanups();
    });
  } finally {
    forge.apps = savedApps;
  }
  await withRoster([{ ...BOTS[0], skills: [] }], async () => {
    const v = await mountPanel();
    findAll(v.tree, (n) => n.props['data-dsh-bots-hire'] === 'opc')[0].props.onClick();
    await v.rerender(3);
    // Each app that needs a key is listed once, with the bots it is connected to.
    const [fill] = findAll(v.tree, (n) => n.props['data-dsh-bots-fill-key'] === 'app2');
    assert.ok(fill, 'Tavily needs a key');
    fill.props.onClick();
    await v.rerender(3);
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-apps-view']).length === 1);
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-app-form'] === 'tavily').length === 1);
    v.hooks.runCleanups();
  });
});

test('teams: with a roster, the template list asks nothing about the dispatcher: the team joins the one you have', async () => {
  const v = await mountPanel();
  findAll(v.tree, (n) => n.props['data-dsh-bots-teams-entry'])[0].props.onClick();
  await v.rerender(1);
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-teams'] === 'list').length === 1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-hire'] === 'opc')[0].props.onClick();
  await v.rerender(1);
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-hire-go']).length === 1, 'a roster confirms first');
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-hire-primary']).length, 0);
  findAll(v.tree, (n) => n.props['data-dsh-bots-hire-go'])[0].props.onClick();
  await v.rerender(3);
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/teams/hire')).body, { id: 'opc', lang: 'en' });
  // Rail groups by team once a bot has one.
  v.hooks.runCleanups();
  await withRoster([{ ...BOTS[0], team: 'opc' }, { ...BOTS[1], team: 'opc' }, BOTS[2]], async () => {
    const w = await mountPanel();
    const groups = findAll(w.tree, (n) => n.props['data-dsh-bots-group']).map((n) => n.props['data-dsh-bots-group']);
    // The dispatcher sits on its own on top, even when it was hired with a team.
    assert.deepEqual(groups, ['desk', 'opc', 'other']);
    assert.match(collect(w.tree).join(' '), /One-person company/);
    w.hooks.runCleanups();
  });
});

test('0.16.1: a team folds to one line in the rail (its faces, who is at work, its questions); the bot you have open stays; this browser remembers', async () => {
  const kept = new Map();
  const shim = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)) };
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: shim, configurable: true, writable: true });
  const dee = { ...BOTS[2], id: 'bot-d', name: 'Dee', handle: 'dee', team: 'squad', asking: 2 };
  try {
    await withRoster([BOTS[0], { ...BOTS[1], team: 'opc' }, { ...BOTS[2], team: 'opc' }, dee], async () => {
      const v = await mountPanel();
      const rowIds = () => findAll(v.tree, (n) => n.props['data-dsh-bots-row']).map((n) => n.props['data-dsh-bots-row']);
      assert.deepEqual(rowIds(), ['bot-a', 'bot-b', 'bot-c', 'bot-d']);
      // The dispatcher's group has no fold.
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-group-toggle']).map((n) => n.props['data-dsh-bots-group-toggle']), ['opc', 'squad']);
      // Open Bob, then fold his team: he stays in sight, the rest of it folds into faces.
      click(v.tree, 'data-dsh-bots-row', 'bot-b');
      await v.rerender();
      click(v.tree, 'data-dsh-bots-group-toggle', 'opc');
      await v.rerender();
      assert.deepEqual(rowIds(), ['bot-a', 'bot-b', 'bot-d']);
      const opc = findAll(v.tree, (n) => n.props['data-dsh-bots-group'] === 'opc')[0];
      assert.equal(opc.props['data-folded'], true);
      assert.equal(findAll(opc, (n) => n.props['data-dsh-bots-group-faces'])[0].props['data-dsh-bots-group-faces'], 2);
      assert.equal(findAll(opc, (n) => n.props['aria-expanded'] === false).length, 1);
      // A folded team's questions show on its header.
      click(v.tree, 'data-dsh-bots-group-toggle', 'squad');
      await v.rerender();
      assert.deepEqual(rowIds(), ['bot-a', 'bot-b']);
      const [badge] = findAll(v.tree, (n) => n.props['data-dsh-bots-group-asking'] !== undefined);
      assert.equal(badge.props['data-dsh-bots-group-asking'], 2);
      assert.deepEqual(JSON.parse(kept.get('dsh-bots:rail-folded')), ['opc', 'squad']);
      v.hooks.runCleanups();
      // Opened again, the panel keeps both folded; unfolding one brings its rows back.
      const w = await mountPanel();
      assert.deepEqual(findAll(w.tree, (n) => n.props['data-folded']).map((n) => n.props['data-dsh-bots-group']), ['opc', 'squad']);
      click(w.tree, 'data-dsh-bots-group-toggle', 'squad');
      await w.rerender();
      assert.ok(findAll(w.tree, (n) => n.props['data-dsh-bots-row'] === 'bot-d').length === 1);
      assert.deepEqual(JSON.parse(kept.get('dsh-bots:rail-folded')), ['opc']);
      w.hooks.runCleanups();
    });
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  }
});

test('0.17: teams of your own — the rail shows them in their colour with an edit button, the New menu makes one, the gallery lists them, one of yours is deleted', async () => {
  const savedTeams = STATE.teams;
  STATE.teams = [
    { id: 'opc', name: { en: 'Amazon US', zh: 'Amazon US' }, tagline: { en: 'Runs the store', zh: 'Runs the store' }, color: '#10b981', template: 'opc', renamed: true, members: ['bot-b'], lead: null },
    { id: 'supply', name: { en: 'Supply', zh: 'Supply' }, tagline: { en: '', zh: '' }, color: '#64748b', custom: true, members: [], lead: null },
  ];
  try {
    await withRoster([BOTS[0], { ...BOTS[1], team: 'opc' }, BOTS[2]], async () => {
      const v = await mountPanel();
      // The rail: your name over the template's, its colour, and a team of yours with no bots yet.
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-group']).map((n) => n.props['data-dsh-bots-group']), ['desk', 'opc', 'supply', 'other']);
      const text = collect(v.tree).join(' ');
      assert.match(text, /Amazon US/);
      assert.doesNotMatch(text, /One-person company/);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-group-color'] === '#10b981').length, 1);
      // Renamed from the rail; a hired team has no Delete.
      click(v.tree, 'data-dsh-bots-team-edit', 'opc');
      await v.rerender();
      const nameField = () => findAll(v.tree, (n) => n.props['data-dsh-bots-field'] === 'team-name')[0];
      assert.equal(nameField().props.value, 'Amazon US');
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-team-delete']).length, 0);
      nameField().props.onChange({ target: { value: 'Amazon US store' } });
      await v.rerender();
      click(v.tree, 'data-dsh-bots-team-save', 'opc');
      await v.rerender();
      assert.deepEqual(v.posts.find((p) => p.path.endsWith('/teams/update')).body, { id: 'opc', name: 'Amazon US store', tagline: 'Runs the store', color: '#10b981' });
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-team-save']).length, 0, 'closed once saved');
      // A new team from the New menu: its name, a bot in it, and that bot as its lead.
      click(v.tree, 'data-dsh-bots-new');
      await v.rerender();
      findAll(v.tree, (n) => n.props.role === 'menuitem' && collect(n).join(' ').includes('New team'))[0].props.onClick();
      await v.rerender();
      nameField().props.onChange({ target: { value: 'Supply chain' } });
      await v.rerender();
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-team-member']).map((n) => n.props['data-dsh-bots-team-member']), ['bot-b', 'bot-c'], 'never the dispatcher');
      findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-team-member'] === 'bot-c')[0], (n) => n.props.type === 'checkbox')[0].props.onChange();
      await v.rerender();
      findAll(v.tree, (n) => n.props['data-dsh-bots-team-lead'])[0].props.onChange({ target: { value: 'bot-c' } });
      click(v.tree, 'data-dsh-bots-team-color', '#ef4444');
      await v.rerender();
      click(v.tree, 'data-dsh-bots-team-save', 'new');
      await v.rerender();
      assert.deepEqual(v.posts.find((p) => p.path.endsWith('/teams/create')).body, { name: 'Supply chain', tagline: '', color: '#ef4444', members: ['bot-c'], lead: 'bot-c' });
      // The gallery lists your teams above the templates; one of yours is deleted after a confirmation.
      click(v.tree, 'data-dsh-bots-teams-entry');
      await v.rerender();
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-your-team']).map((n) => n.props['data-dsh-bots-your-team']), ['opc', 'supply']);
      click(v.tree, 'data-dsh-bots-your-team-edit', 'supply');
      await v.rerender();
      click(v.tree, 'data-dsh-bots-team-delete', 'supply');
      await v.rerender();
      assert.match(collect(v.tree).join(' '), /squad notes will be deleted/);
      confirmButton(v.tree).props.onClick();
      await v.rerender();
      assert.deepEqual(v.posts.find((p) => p.path.endsWith('/teams/delete')).body, { id: 'supply' });
      v.hooks.runCleanups();
    });
  } finally {
    STATE.teams = savedTeams;
  }
});

/** Software, led by Bob, and Media, which has no lead, with an SOP each (#136). */
async function withSops(fn) {
  const savedTeams = STATE.teams;
  const team = (id, name, members, lead) => ({ id, name: { en: name, zh: name }, tagline: { en: '', zh: '' }, color: '#10b981', custom: true, members, lead });
  STATE.teams = [team('dev', 'Software', ['bot-b'], 'bot-b'), team('media', 'Media', ['bot-c'], null)];
  SOPS.push(
    { id: 'spfix00001', team: 'dev', name: 'Bug fix', when: 'Something is broken', steps: '1. Reproduce\n2. Fix' },
    { id: 'sppost0001', team: 'media', name: 'Post', when: '', steps: 'Write it.' },
  );
  try {
    return await withRoster([BOTS[0], { ...BOTS[1], team: 'dev', lead: true }, { ...BOTS[2], team: 'media' }], fn);
  } finally {
    STATE.teams = savedTeams;
    SOPS.length = 0;
  }
}
const sopField = (tree, name) => findAll(tree, (n) => n.props['data-dsh-bots-field'] === `sop-${name}`)[0];

test('SOPs of a team (#136): listed where the team is edited, with when each applies; added, changed and deleted there; a team without a lead says it needs one', async () => {
  await withSops(async () => {
    const v = await mountPanel();
    const listed = () => findAll(v.tree, (n) => n.props['data-dsh-bots-sop']).map((n) => n.props['data-dsh-bots-sop']);
    const posted = (path) => v.posts.filter((p) => p.path.endsWith(path)).at(-1)?.body;
    click(v.tree, 'data-dsh-bots-team-edit', 'dev');
    await v.rerender();
    assert.deepEqual(listed(), ['spfix00001'], 'its own only');
    assert.match(collect(v.tree).join(' '), /Bug fix Something is broken/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-sops-no-lead']).length, 0);
    // A new one: saved once it has a name and steps.
    click(v.tree, 'data-dsh-bots-sop-new', 'dev');
    await v.rerender();
    const save = (id) => findAll(v.tree, (n) => n.props['data-dsh-bots-sop-save'] === id)[0];
    assert.equal(save('new').props.disabled, true);
    for (const [name, value] of [['name', ' Release '], ['when', 'A version goes out'], ['steps', '1. Tag\n2. Announce\n']]) {
      sopField(v.tree, name).props.onChange({ target: { value } });
      await v.rerender(1);
    }
    assert.equal(save('new').props.disabled, false);
    save('new').props.onClick();
    await v.rerender();
    assert.deepEqual(posted('/sops/save'), { sop: { team: 'dev', name: 'Release', when: 'A version goes out', steps: '1. Tag\n2. Announce' } });
    assert.equal(sopField(v.tree, 'name'), undefined, 'closed once saved');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-field'] === 'team-name').length, 1, 'back at the team');
    // One there: changed by its id, or deleted after a confirmation.
    click(v.tree, 'data-dsh-bots-sop-edit', 'spfix00001');
    await v.rerender();
    assert.deepEqual(['name', 'when', 'steps'].map((k) => sopField(v.tree, k).props.value), ['Bug fix', 'Something is broken', '1. Reproduce\n2. Fix']);
    sopField(v.tree, 'steps').props.onChange({ target: { value: 'Just fix it.' } });
    await v.rerender(1);
    save('spfix00001').props.onClick();
    await v.rerender();
    assert.deepEqual(posted('/sops/save'), { sop: { id: 'spfix00001', name: 'Bug fix', when: 'Something is broken', steps: 'Just fix it.' } });
    click(v.tree, 'data-dsh-bots-sop-edit', 'spfix00001');
    await v.rerender();
    click(v.tree, 'data-dsh-bots-sop-delete', 'spfix00001');
    await v.rerender();
    assert.match(collect(v.tree).join(' '), /Delete “Bug fix”\?/);
    assert.equal(posted('/sops/delete'), undefined);
    SOPS.shift();
    confirmButton(v.tree).props.onClick();
    await v.rerender();
    assert.deepEqual(posted('/sops/delete'), { id: 'spfix00001' });
    assert.deepEqual(listed(), []);
    v.hooks.runCleanups();
    // The other team has no lead: it says one is needed; one left without a "when" says who picks it.
    const w = await mountPanel();
    click(w.tree, 'data-dsh-bots-team-edit', 'media');
    await w.rerender();
    assert.equal(findAll(w.tree, (n) => n.props['data-dsh-bots-sops-no-lead'] === 'media').length, 1);
    assert.match(collect(w.tree).join(' '), /Post Only when you choose it or name it/);
    w.hooks.runCleanups();
  });
});

test('SOPs (#136): a new card may be filed with one, by team; the lead takes it then; without SOPs the form has no such choice', async () => {
  const open = async () => {
    const v = await openView('data-dsh-bots-needs-entry');
    click(v.tree, 'data-dsh-bots-board-new');
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-card-text'])[0].props.onChange({ target: { value: 'The login page is down' } });
    await v.rerender(1);
    return v;
  };
  const picker = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-card-sop'])[0];
  const plain = await open();
  assert.equal(picker(plain), undefined);
  plain.hooks.runCleanups();
  await withSops(async () => {
    const v = await open();
    const who = () => findAll(v.tree, (n) => n.props['data-dsh-bots-card-assignee'])[0];
    assert.deepEqual(findAll(picker(v), (n) => n.type === 'optgroup').map((g) => [g.props.label, ...findAll(g, (n) => n.type === 'option').map((o) => [o.props.value, collect(o).join(''), o.props.disabled])]), [
      ['Software', ['spfix00001', 'Bug fix', false]],
      ['Media', ['sppost0001', 'Post (no lead)', true]],
    ]);
    who().props.onChange({ target: { value: 'bot-c' } });
    await v.rerender(1);
    picker(v).props.onChange({ target: { value: 'spfix00001' } });
    await v.rerender(1);
    assert.deepEqual([who().props.value, who().props.disabled], ['bot-b', true]);
    assert.match(collect(v.tree).join(' '), /Bob, the team’s lead, takes the card/);
    click(v.tree, 'data-dsh-bots-card-start');
    await v.rerender();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/create')).body, { title: 'The login page is down', description: '', projectId: '', assignee: '', start: true, sop: 'spfix00001' });
    v.hooks.runCleanups();
  });
});

test('SOPs (#136): the page of a card in To do changes its SOP and says what keeps it from starting; a card under way and its task say which they go by', async () => {
  await withSops(async () => {
    const saved = { ...NEED_DETAIL };
    const page = async (id, sop) => {
      NEED_DETAIL[id] = { ...saved[id], ...(sop ? { sop } : {}) };
      const v = await openView('data-dsh-bots-needs-entry');
      click(v.tree, 'data-dsh-bots-need', id);
      await v.rerender();
      return { v, one: (attr) => findAll(v.tree, (n) => n.props[`data-dsh-bots-need-${attr}`])[0] };
    };
    try {
      // None yet: choosing one saves it at once.
      let { v, one } = await page('ntodo0001');
      assert.deepEqual([one('sop').props.value, one('assignee').props.disabled], ['', false]);
      one('sop').props.onChange({ target: { value: 'spfix00001' } });
      await v.rerender();
      assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/ntodo0001/save')).body, { sop: 'spfix00001' });
      v.hooks.runCleanups();
      // With one: the lead takes it.
      ({ v, one } = await page('ntodo0001', { id: 'spfix00001', name: 'Bug fix', lead: 'bot-b' }));
      assert.deepEqual([one('sop').props.value, one('assignee').props.value, one('assignee').props.disabled, one('sop-problem')], ['spfix00001', 'bot-b', true, undefined]);
      one('sop').props.onChange({ target: { value: '' } });
      await v.rerender();
      assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/ntodo0001/save')).body, { sop: '' });
      v.hooks.runCleanups();
      // Its team lost its lead, or it was deleted.
      ({ v, one } = await page('ntodo0001', { id: 'sppost0001', name: 'Post', problem: 'noLead' }));
      assert.equal(collect(one('sop-problem')).join(''), 'The team of the SOP “Post” has no lead. Give it one, or choose no SOP, to start this card.');
      v.hooks.runCleanups();
      ({ v, one } = await page('ntodo0001', { id: 'spgone0001', name: 'Old way', problem: 'gone' }));
      assert.match(collect(one('sop-problem')).join(''), /The SOP “Old way” was deleted/);
      assert.equal(one('sop').props.value, 'spgone0001');
      assert.ok(findAll(one('sop'), (n) => n.type === 'option').some((o) => o.props.value === 'spgone0001' && o.props.disabled));
      v.hooks.runCleanups();
      // Under way: which it goes by, and no choice.
      ({ v, one } = await page('nwaiting1', { id: 'spfix00001', name: 'Bug fix' }));
      assert.deepEqual([collect(one('sop-used')).join(''), one('sop')], ['SOP: Bug fix', undefined]);
      v.hooks.runCleanups();
    } finally {
      for (const k of Object.keys(NEED_DETAIL)) delete NEED_DETAIL[k];
      Object.assign(NEED_DETAIL, saved);
    }
    const task = TICKET_DETAIL.tfailed01;
    TICKET_DETAIL.tfailed01 = { ...task, sop: { id: 'spfix00001', name: 'Bug fix', steps: '1. Reproduce it first' } };
    try {
      const v = await openView('data-dsh-bots-tasks-entry');
      click(v.tree, 'data-dsh-bots-task', 'tfailed01');
      await v.rerender();
      assert.match(collect(v.tree).join(' '), /SOP: Bug fix/);
      assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-sop'] === 'spfix00001')[0]).join(' '), /Reproduce it first/);
      v.hooks.runCleanups();
    } finally {
      TICKET_DETAIL.tfailed01 = task;
    }
  });
});

test('the words of SOPs: English and Chinese, in the client and in locale/ (#136)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  const keys = Object.keys(files.en).filter((k) => /^(sop|cardSop|needSop|taskSop)/.test(k));
  assert.equal(keys.length, 28);
  for (const k of [...keys, 'deleteTeamBody']) {
    assert.ok(en[k] && zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
    // A name in the text is the same one in both.
    assert.deepEqual(en[k].match(/\{\w+\}/g), zh[k].match(/\{\w+\}/g), k);
  }
  assert.match(en.deleteTeamBody, /SOPs/);
});

test('a new team that takes bots from other teams says which and from where first; cancelled, nothing moves and the form stays', async () => {
  const savedTeams = STATE.teams;
  STATE.teams = [{ id: 'opc', name: { en: 'Amazon US', zh: 'Amazon US' }, tagline: { en: '', zh: '' }, color: '#10b981', template: 'opc', renamed: true, members: ['bot-b'], lead: 'bot-b' }];
  try {
    await withRoster([BOTS[0], { ...BOTS[1], team: 'opc', lead: true }, BOTS[2]], async () => {
      const v = await mountPanel();
      click(v.tree, 'data-dsh-bots-new');
      await v.rerender();
      findAll(v.tree, (n) => n.props.role === 'menuitem' && collect(n).join(' ').includes('New team'))[0].props.onClick();
      await v.rerender();
      findAll(v.tree, (n) => n.props['data-dsh-bots-field'] === 'team-name')[0].props.onChange({ target: { value: 'Supply chain' } });
      const check = (id) => findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-team-member'] === id)[0], (n) => n.props.type === 'checkbox')[0].props.onChange();
      check('bot-b');
      check('bot-c');
      await v.rerender();
      // Picked from another team: the row says it moves, and that its team loses its lead.
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-team-member-moves']).map((n) => n.props['data-dsh-bots-team-member-moves']), ['bot-b']);
      assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-team-member-moves'])[0]).join(''), /without a lead/);
      click(v.tree, 'data-dsh-bots-team-save', 'new');
      await v.rerender();
      // Nothing is created yet: the bots that move, and where from, are listed.
      assert.equal(v.posts.filter((p) => p.path.endsWith('/teams/create')).length, 0);
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-team-move']).map((n) => [n.props['data-dsh-bots-team-move'], n.props['data-lead']]), [['bot-b', true]]);
      const said = collect(findAll(v.tree, (n) => n.props['data-dsh-bots-team-moves'])[0]).join(' ');
      assert.match(said, /Creating “Supply chain” moves them to it/);
      assert.match(said, /leads Amazon US now/);
      // Cancelled: back to the form as it was.
      findAll(v.tree, (n) => n.type === 'button' && collect(n).join('') === 'Cancel')[0].props.onClick();
      await v.rerender();
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-team-moves']).length, 0);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-field'] === 'team-name')[0].props.value, 'Supply chain');
      assert.equal(v.posts.filter((p) => p.path.endsWith('/teams/create')).length, 0);
      // Confirmed: created with both.
      click(v.tree, 'data-dsh-bots-team-save', 'new');
      await v.rerender();
      confirmButton(v.tree).props.onClick();
      await v.rerender(6);
      const created = v.posts.find((p) => p.path.endsWith('/teams/create'));
      assert.ok(created, 'created once confirmed');
      assert.deepEqual(created.body, { name: 'Supply chain', tagline: '', color: created.body.color, members: ['bot-b', 'bot-c'] });
      v.hooks.runCleanups();
    });
  } finally {
    STATE.teams = savedTeams;
  }
});

test('0.16.1: the rail\'s views are one-line tiles, two to a line, with their words as tooltips', async () => {
  await withTaskState({ state: { attention: ATTENTION, needs: { waiting: 0, working: 2 } }, ...TASK_COUNTS }, async () => {
    const v = await mountPanel();
    const nav = findAll(v.tree, (n) => n.props['data-dsh-bots-nav'])[0];
    assert.equal(nav.props.style.gridTemplateColumns, 'repeat(2, minmax(0, 1fr))');
    const tiles = findAll(nav, (n) => n.type === 'button');
    assert.deepEqual(tiles.map((n) => collect(n).join(' ').split(' ')[0]), ['Requests', 'Tasks', 'Activity', 'Office', 'Usage', 'Memory', 'Apps', 'Hire']);
    // Under way, not waiting for you: a plain count, no red badge.
    const requests = tiles[0];
    assert.equal(findAll(requests, (n) => n.props['data-dsh-bots-needs-badge'] !== undefined).length, 0);
    assert.equal(findAll(requests, (n) => n.props['data-dsh-bots-nav-count'])[0].props['data-dsh-bots-nav-count'], 2);
    assert.equal(requests.props.title, 'Requests · 2 in progress');
    v.hooks.runCleanups();
  });
});

test('the rail shows what needs you and what is in progress side by side, and counts no task twice (#86)', async () => {
  const railOf = async (patch) => {
    let out;
    await withTaskState(patch, async () => {
      const v = await mountPanel();
      const tile = (entry, badge) => {
        const [node] = findAll(v.tree, (n) => n.props[entry]);
        const numbers = findAll(node, (n) => n.props[badge] !== undefined || n.props['data-dsh-bots-nav-count'] !== undefined);
        return { title: node.props.title, numbers: numbers.map((n) => [n.props[badge] === undefined ? 'count' : 'badge', collect(n).join(''), n.props.title]) };
      };
      out = { requests: tile('data-dsh-bots-needs-entry', 'data-dsh-bots-needs-badge'), tasks: tile('data-dsh-bots-tasks-entry', 'data-dsh-bots-tasks-badge') };
      v.hooks.runCleanups();
    });
    return out;
  };
  // Four open tasks: the one asking and the stuck one are among the three that need you (a failed one is not open).
  assert.deepEqual(await railOf({ state: { attention: ATTENTION, needs: { waiting: 2, working: 120, review: 0 } }, ...TASK_COUNTS }), {
    requests: { title: 'Requests · 2 waiting for you · 120 in progress', numbers: [['badge', '2', '2 waiting for you'], ['count', '99+', '120 in progress']] },
    tasks: { title: 'Tasks · 3 need you · 2 in progress', numbers: [['badge', '3', '3 need you'], ['count', '2', '2 in progress']] },
  });
  // One at work whose conversation waits for your approval needs you; results to review do not hide what is in progress.
  const approval = TICKETS.filter((r) => r.stage === 'working').map((r) => ({ ...r, asking: true }));
  assert.equal(approval.length, 1);
  assert.deepEqual(await railOf({ state: { attention: approval, needs: { waiting: 0, working: 3, review: 1 } }, bots: [null, { tickets: { working: 1, question: 0, stalled: 0, queued: 0 } }] }), {
    requests: { title: 'Requests · 3 in progress · 1 to review', numbers: [['count', '3', '3 in progress']] },
    tasks: { title: 'Tasks · 1 need you', numbers: [['badge', '1', '1 need you']] },
  });
  // Nothing at all: the words say what the page is.
  assert.deepEqual(await railOf({ state: { attention: [], needs: { waiting: 0, working: 0, review: 0 } } }), {
    requests: { title: 'Requests · What you asked for', numbers: [] },
    tasks: { title: 'Tasks · Work handed to your bots', numbers: [] },
  });
});

test('0.16: a new bot joins a hired team; on its Profile it moves, and the lead switch follows the team chosen', async () => {
  await withRoster([BOTS[0], { ...BOTS[1], team: 'opc', lead: true }, BOTS[2]], async () => {
    const w = await mountPanel();
    findAll(w.tree, (n) => n.props['data-dsh-bots-new'])[0].props.onClick();
    await w.rerender(1);
    findAll(w.tree, (n) => n.props.role === 'menuitem')[0].props.onClick();
    await w.rerender(2);
    const pick = findAll(w.tree, (n) => n.props['data-dsh-bots-new-team'])[0];
    assert.deepEqual(findAll(pick, (n) => n.type === 'option').map((o) => [o.props.value, collect(o).join('')]), [['', 'No team'], ['opc', 'One-person company']]);
    findAll(w.tree, (n) => n.props['data-dsh-bots-field'] === 'new-name')[0].props.onChange({ target: { value: 'Pulse' } });
    await w.rerender(1);
    findAll(w.tree, (n) => n.props['data-dsh-bots-new-team'])[0].props.onChange({ target: { value: 'opc' } });
    await w.rerender(1);
    findAll(w.tree, (n) => n.props['data-dsh-bots-create'])[0].props.onClick();
    await flush();
    assert.equal(w.posts.find((p) => p.path.endsWith('/save')).body.bot.team, 'opc');
    w.hooks.runCleanups();

    // A bot of no team joins one on its Profile; Bob, its lead, moves out and no longer leads.
    let v = await openTab('profile', 'bot-c');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-lead']).length, 0);
    findAll(v.tree, (n) => n.props['data-dsh-bots-team-select'])[0].props.onChange({ target: { value: 'opc' } });
    await v.rerender(1);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-lead'] === 'opc').length, 1);
    assert.match(collect(v.tree).join(' '), /Bob leads One-person company now/);
    findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
    await flush();
    assert.deepEqual([v.posts.find((p) => p.path.endsWith('/save')).body.bot.team, v.posts.find((p) => p.path.endsWith('/save')).body.bot.lead], ['opc', false]);
    v.hooks.runCleanups();
    v = await openTab('profile', 'bot-b');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-team-select'])[0].props.value, 'opc');
    findAll(v.tree, (n) => n.props['data-dsh-bots-team-select'])[0].props.onChange({ target: { value: '' } });
    await v.rerender(1);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-lead']).length, 0);
    findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
    await flush();
    const body = v.posts.find((p) => p.path.endsWith('/save')).body.bot;
    assert.deepEqual([body.team, 'lead' in body], ['', false]);
    v.hooks.runCleanups();
    // The dispatcher has no team to pick.
    v = await openTab('profile', 'bot-a');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-team-select']).length, 0);
    v.hooks.runCleanups();
  });
});

test('skills: the Harness picker adds dsh skills by name; the GitHub picker imports items', async () => {
  let v = await openTab('skills', 'bot-a');
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-harness'])[0].props.onClick();
  await v.rerender(3);
  const weekly = findAll(v.tree, (n) => n.props['data-dsh-bots-harness-skill'] === 'weekly')[0];
  assert.equal(findAll(weekly, (n) => n.type === 'input')[0].props.disabled, true); // already added
  findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-harness-skill'] === 'deep-research')[0], (n) => n.type === 'input')[0].props.onChange();
  await v.rerender(1);
  findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-harness-skill'] === 'xlsx')[0], (n) => n.type === 'input')[0].props.onChange();
  await v.rerender(1);
  const add = findAll(v.tree, (n) => n.props['data-dsh-bots-harness-add'])[0];
  assert.match(collect(add).join(' '), /Add 2/);
  add.props.onClick();
  await flush();
  const saved = v.posts.find((p) => p.path.endsWith('/save')).body.bot;
  assert.equal(saved.id, 'bot-a');
  assert.deepEqual(saved.skills.slice(1), [
    { name: 'deep-research', source: 'dsh', enabled: true, description: 'Research a topic.' },
    { name: 'xlsx', source: 'dsh', enabled: true, description: 'Spreadsheets.' },
  ]);
  assert.equal(saved.skills[0].name, 'weekly');
  v.hooks.runCleanups();

  v = await openTab('skills', 'bot-b');
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-github'])[0].props.onClick();
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-skill-source-card'] === 'anthropics')[0].props.onClick();
  await v.rerender(3);
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/skills/github')).body, { repo: 'anthropics/skills/skills' });
  assert.match(collect(v.tree).join(' '), /mcp-builder/);
  findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-github-skill'] === 'skills/mcp-builder')[0], (n) => n.type === 'input')[0].props.onChange();
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-github-import'])[0].props.onClick();
  await flush();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/skills/import')).body, { botId: 'bot-b', items: [{ repo: 'anthropics/skills', ref: 'main', path: 'skills/mcp-builder' }] });
  v.hooks.runCleanups();
});

test('skills: past the limit on, the switch refuses and new ones come in off; past the limit kept, adding is refused', async () => {
  const keep = { limits: STATE.limits, skills: BOTS[0].skills };
  STATE.limits = { skills: 3, skillsOn: 1 };
  BOTS[0].skills = [...keep.skills, { id: 's2', name: 'idle', description: 'Off for now', content: '# x', enabled: false }];
  try {
    const v = await openTab('skills', 'bot-a');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-skills-on'] === 1).length, 1);
    assert.match(collect(v.tree).join(' '), /1\/1 on/);
    // One is on already: switching the other on is refused, nothing is saved.
    findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-skill'] === 's2')[0], (n) => n.props.role === 'switch')[0].props.onClick();
    await v.rerender(1);
    assert.equal(v.posts.filter((p) => p.path.endsWith('/save')).length, 0);
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-toast'] === 'error')[0]).join(' '), /At most 1 skills can be on/);

    // Two from Harness would make four, past three kept: refused.
    findAll(v.tree, (n) => n.props['data-dsh-bots-add-harness'])[0].props.onClick();
    await v.rerender(3);
    const tick = (name) => findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-harness-skill'] === name)[0], (n) => n.type === 'input')[0].props.onChange();
    tick('deep-research');
    await v.rerender(1);
    tick('xlsx');
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-harness-add'])[0].props.onClick();
    await flush();
    assert.equal(v.posts.filter((p) => p.path.endsWith('/save')).length, 0);
    // One fits, and comes in off.
    tick('xlsx');
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-harness-add'])[0].props.onClick();
    await flush();
    const saved = v.posts.find((p) => p.path.endsWith('/save')).body.bot;
    assert.deepEqual(saved.skills.at(-1), { name: 'deep-research', source: 'dsh', enabled: false, description: 'Research a topic.' });
    v.hooks.runCleanups();
  } finally {
    STATE.limits = keep.limits;
    BOTS[0].skills = keep.skills;
  }
});

test('skills: the Harness list scrolls by itself and its rows never shrink', async () => {
  const v = await openTab('skills', 'bot-a');
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-harness'])[0].props.onClick();
  await v.rerender(3);
  const list = findAll(v.tree, (n) => n.props['data-dsh-bots-harness-list'])[0];
  assert.match(list.props.className, /dshb-scroll/);
  assert.notEqual(list.props.style.overflow, 'hidden');
  assert.match(source, /function PickRow[\s\S]{0,400}flex: 'none'/);
  v.hooks.runCleanups();
});

test('skills: the local picker scans a folder, marks conflicts and links by path', async () => {
  const saved = STATE.bots;
  STATE.bots = BOTS.map((b) => (b.id === 'bot-b' ? { ...b, skills: [
    { id: 'k1', name: 'notes', source: 'import', description: '', content: '', enabled: true, origin: '/home/me/skills/notes' },
    { id: 'k2', name: 'Report', source: 'own', description: '', content: '# r', enabled: true },
  ] } : b));
  try {
    const v = await openTab('skills', 'bot-b');
    findAll(v.tree, (n) => n.props['data-dsh-bots-add-local'])[0].props.onClick();
    await v.rerender(3);
    // A known place scans in one click.
    findAll(v.tree, (n) => n.props['data-dsh-bots-local-place'] === '/home/me/.claude/skills')[0].props.onClick();
    await v.rerender(3);
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/skills/local')).body, { path: '/home/me/.claude/skills' });
    const row = (path) => findAll(v.tree, (n) => n.props['data-dsh-bots-local-skill'] === path)[0];
    const box = (path) => findAll(row(path), (n) => n.type === 'input')[0];
    assert.equal(row('/home/me/skills/fresh').props['data-state'], 'new');
    assert.equal(row('/home/me/skills/notes').props['data-state'], 'linked'); // already linked: read live, nothing to add again
    assert.equal(row('/home/me/skills/report').props['data-state'], 'taken'); // same name (any case), another source
    assert.equal(box('/home/me/skills/report').props.disabled, true);
    assert.equal(box('/home/me/skills/notes').props.disabled, true);
    // A linked skill shows its folder and has no editor: it is edited where it lives.
    const card = findAll(v.tree, (n) => n.props['data-dsh-bots-skill'] === 'k1')[0];
    assert.equal(findAll(card, (n) => n.props['data-dsh-bots-skill-origin'] === '/home/me/skills/notes').length, 1);
    assert.equal(findAll(card, (n) => n.props.title === 'Edit').length, 0);
    box('/home/me/skills/fresh').props.onChange();
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-local-import'])[0].props.onClick();
    await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/skills/import')).body, { botId: 'bot-b', items: [{ local: '/home/me/skills/fresh' }] });
    v.hooks.runCleanups();
  } finally {
    STATE.bots = saved;
  }
});

const MAGPIE_LIB = '/home/me/.config/magpie/library/skills';
const MAGPIE = {
  ok: true,
  root: MAGPIE_LIB,
  truncated: false,
  skills: [
    { name: 'review', description: 'Review a diff.', path: `${MAGPIE_LIB}/review`, files: 1, agents: ['claude', 'codex'] },
    { name: 'tts', description: 'Text to speech.', path: `${MAGPIE_LIB}/tts`, files: 2, agents: [] },
  ],
};

test('skills: Magpie\'s library is offered when there is one, lists who Magpie gives each skill to, and links by path', async () => {
  const saved = STATE.bots;
  STATE.bots = BOTS.map((b) => (b.id === 'bot-b' ? { ...b, skills: [{ id: 'k9', name: 'review', source: 'import', from: 'magpie', description: 'Review a diff.', content: '', enabled: true, origin: `${MAGPIE_LIB}/review` }] } : b));
  try {
    // No library on this machine: no button.
    let v = await openTab('skills', 'bot-b');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-add-magpie']).length, 0);
    v.hooks.runCleanups();
    CATALOG.magpie = { root: MAGPIE_LIB };
    v = await openTab('skills', 'bot-b');
    // A skill linked from Magpie says so, and is managed there.
    const card = findAll(v.tree, (n) => n.props['data-dsh-bots-skill'] === 'k9')[0];
    assert.match(collect(findAll(card, (n) => n.props['data-dsh-bots-skill-source'] === 'magpie')[0]).join(''), /Magpie/);
    assert.match(collect(findAll(card, (n) => n.props['data-dsh-bots-skill-origin'])[0]).join(''), /^Managed in Magpie$/);
    assert.equal(findAll(card, (n) => n.props.title === 'Edit').length, 0);
    findAll(v.tree, (n) => n.props['data-dsh-bots-add-magpie'])[0].props.onClick();
    await v.rerender(3);
    // Listed at once, no folder to type; what Magpie gives each to; the one the bot has is linked already.
    assert.match(collect(v.tree).join(' '), /Add skills from Magpie/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-local-path']).length, 0);
    const row = (path) => findAll(v.tree, (n) => n.props['data-dsh-bots-local-skill'] === path)[0];
    assert.equal(row(`${MAGPIE_LIB}/review`).props['data-state'], 'linked');
    assert.match(collect(row(`${MAGPIE_LIB}/review`)).join(' '), /Magpie gives it to: claude, codex/);
    assert.match(collect(row(`${MAGPIE_LIB}/tts`)).join(' '), /Magpie gives it to no agent yet/);
    findAll(row(`${MAGPIE_LIB}/tts`), (n) => n.type === 'input')[0].props.onChange();
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-local-import'])[0].props.onClick();
    await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/skills/import')).body, { botId: 'bot-b', items: [{ local: `${MAGPIE_LIB}/tts` }] });
    v.hooks.runCleanups();
  } finally {
    STATE.bots = saved;
    delete CATALOG.magpie;
  }
});

test('skills: a hand-written skill cannot take a name the bot already has', async () => {
  const v = await openTab('skills', 'bot-a');
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-skill'])[0].props.onClick();
  await v.rerender(1);
  const editor = () => findAll(v.tree, (n) => n.props['data-dsh-bots-skill-editor'])[0];
  findAll(editor(), (n) => n.type === 'input')[0].props.onChange({ target: { value: 'Weekly' } });
  await v.rerender(1);
  const before = v.posts.length;
  findAll(editor(), (n) => typeof n.props.onClick === 'function' && collect(n).join(' ').includes('Save'))[0].props.onClick();
  await flush();
  assert.equal(v.posts.filter((p) => p.path.endsWith('/save')).length, 0);
  assert.equal(v.posts.length, before);
  v.hooks.runCleanups();
});

test('skills: sources are badged, Harness skills are not editable, and "let the bot write it" switches to chat', async () => {
  const saved = BOTS[1].skills;
  BOTS[1].skills = [
    { id: 'k1', name: 'deep-research', source: 'dsh', description: 'Research', content: '', enabled: true },
    { id: 'k2', name: 'pdf', source: 'import', description: 'PDFs', content: '# pdf', enabled: true, origin: 'https://github.com/anthropics/skills/tree/main/skills/pdf' },
    { id: 'k3', name: 'mine', source: 'own', description: 'Mine', content: '# mine', enabled: true },
  ];
  try {
    const v = await openTab('skills', 'bot-b');
    const text = collect(v.tree).join(' ');
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-skill-source']).map((n) => n.props['data-dsh-bots-skill-source']), ['dsh', 'import', 'own']);
    assert.match(text, /Provided by the Harness, kept up to date/);
    assert.ok(findAll(v.tree, (n) => n.type === 'a' && n.props.href === 'https://github.com/anthropics/skills/tree/main/skills/pdf').length === 1);
    const dshCard = findAll(v.tree, (n) => n.props['data-dsh-bots-skill'] === 'k1')[0];
    assert.equal(findAll(dshCard, (n) => n.props.title === 'Edit').length, 0);
    findAll(v.tree, (n) => n.props['data-dsh-bots-add-write'])[0].props.onClick();
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-write-text'])[0].props.onChange({ target: { value: 'Weekly Stripe revenue table' } });
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-write-send'])[0].props.onClick();
    await v.rerender(2);
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/skills/write')).body, { botId: 'bot-b', text: 'Weekly Stripe revenue table' });
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-tab'] === 'chat' && n.props['data-active'] === true).length === 1);
    v.hooks.runCleanups();
  } finally {
    BOTS[1].skills = saved;
  }
});

test('profile abilities: only available ones show, and toggling rewrites the deny list', async () => {
  const v = await openTab('profile', 'bot-a'); // Ada denies bash
  const rows = findAll(v.tree, (n) => n.props['data-dsh-bots-ability']).map((n) => [n.props['data-dsh-bots-ability'], n.props['data-on']]);
  assert.deepEqual(rows, [['web', true], ['code', false], ['plugins', true]]); // images has no tools here
  assert.match(collect(v.tree).join(' '), /Use with care/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-ability-switch'] === 'web')[0].props.onClick({});
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-ability-switch'] === 'code')[0].props.onClick({});
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
  await flush();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/save')).body.bot.tools.deny, ['web_fetch', 'web_search']);
  v.hooks.runCleanups();
});

test('profile: approving tools automatically is off by default, warns when switched on, and is saved with the bot (#20)', async () => {
  const v = await openTab('profile', 'bot-a');
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-auto-approve'] !== undefined)[0];
  const note = () => collect(findAll(v.tree, (n) => n.props['data-dsh-bots-auto-approve-note'])[0]).join('');
  assert.equal(box().props['data-dsh-bots-auto-approve'], false);
  assert.match(note(), /^Off: each such tool call waits for you/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-auto-approve-switch'])[0].props.onClick({});
  await v.rerender(1);
  assert.equal(box().props['data-dsh-bots-auto-approve'], true);
  assert.match(note(), /runs without asking.*GitHub issues.*credentials/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
  await flush();
  assert.equal(v.posts.find((p) => p.path.endsWith('/save')).body.bot.autoApprove, true);
  v.hooks.runCleanups();
});

test('profile: a fallback model is picked from the same list, without the main one, and saved with the bot', async () => {
  const v = await openTab('profile', 'bot-a');
  const picker = () => findAll(v.tree, (n) => n.props['data-dsh-bots-fallback-model'])[0];
  const values = findAll(picker(), (n) => n.type === 'option').map((o) => o.props.value);
  const main = findAll(v.tree, (n) => n.props['data-dsh-bots-model'])[0].props.value;
  assert.equal(picker().props.value, '');
  assert.ok(values.length > 1 && (!main || !values.includes(main)));
  picker().props.onChange({ target: { value: values.at(-1) } });
  await v.rerender(1);
  assert.equal(picker().props.value, values.at(-1));
  findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
  await flush();
  const [provider, ...rest] = values.at(-1).split('::');
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/save')).body.bot.fallbackModel, { provider, model: rest.join('::') });
  v.hooks.runCleanups();
});

test('profile: models for tasks are listed with what each is for, and saved with the bot; not for the dispatcher (#131)', async () => {
  const saved = CATALOG.models;
  CATALOG.models = [...saved, { provider: 'q', model: 'flash', name: 'Flash', group: 'Q', efforts: [{ id: 'low', name: 'Low' }] }, { provider: 'claude-code', model: 'opus', name: 'Opus', source: 'agent' }];
  try {
    const v = await openTab('profile', 'bot-b'); // Bob runs on p::m
    const one = (attr) => findAll(v.tree, (n) => n.props[attr] !== undefined)[0];
    const offered = () => findAll(one('data-dsh-bots-task-model-add'), (n) => n.type === 'option').map((o) => o.props.value);
    assert.equal(one('data-dsh-bots-task-models').props['data-dsh-bots-task-models'], 0);
    assert.deepEqual(offered(), ['', 'q::flash'], 'neither its own model nor a program of this computer');
    one('data-dsh-bots-task-model-add').props.onChange({ target: { value: 'q::flash' } });
    await v.rerender(1);
    assert.deepEqual(offered(), ['']);
    one('data-dsh-bots-task-model-when').props.onChange({ target: { value: 'small fixes' } });
    await v.rerender(1);
    one('data-dsh-bots-task-model-effort').props.onChange({ target: { value: 'low' } });
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
    await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/save')).body.bot.taskModels, [{ provider: 'q', model: 'flash', reasoningEffort: 'low', when: 'small fixes' }]);
    one('data-dsh-bots-task-model-remove').props.onClick();
    await v.rerender(1);
    assert.equal(one('data-dsh-bots-task-models').props['data-dsh-bots-task-models'], 0);
    v.hooks.runCleanups();
    const w = await openTab('profile', 'bot-a');
    assert.equal(findAll(w.tree, (n) => n.props['data-dsh-bots-task-models'] !== undefined).length, 0);
    w.hooks.runCleanups();
  } finally {
    CATALOG.models = saved;
  }
});

test('tasks: the page says which model a task works on, and a retry may take another (#131)', async () => {
  const saved = { ...TICKET_DETAIL.tfailed01 };
  const flash = { provider: 'q', model: 'flash' };
  Object.assign(TICKET_DETAIL.tfailed01, { runsOn: flash, model: flash, taskModels: [{ ...flash, when: 'small fixes' }, { provider: 'p', model: 'huge', when: 'design' }] });
  try {
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext();
    exports.apply(ctx);
    const posts = mockFetch();
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    let tree = await renderSettled(panel, {}, hooks);
    const rerender = async (n = 3) => {
      for (let i = 0; i < n; i += 1) {
        hooks.rewind();
        tree = panel({});
        await flush();
      }
      hooks.rewind();
      tree = panel({});
    };
    click(tree, 'data-dsh-bots-tasks-entry');
    await rerender();
    click(tree, 'data-dsh-bots-task', 'tfailed01');
    await rerender();
    assert.equal(collect(findAll(tree, (n) => n.props['data-dsh-bots-ticket-fact'] === 'model')[0]).join(' '), 'Model flash, chosen for this task');
    const picker = () => findAll(tree, (n) => n.props['data-dsh-bots-ticket-retry-model'] === 'tfailed01')[0];
    assert.deepEqual([picker().props.value, findAll(picker(), (n) => n.type === 'option').map((o) => o.props.value)], ['q::flash', ['', 'q::flash', 'p::huge']]);
    const retry = async (...picks) => {
      for (const value of picks) {
        picker().props.onChange({ target: { value } });
        await rerender(1);
      }
      posts.length = 0;
      click(tree, 'data-dsh-bots-ticket-retry', 'tfailed01');
      await rerender();
      return posts.find((p) => p.path.endsWith('/tfailed01/retry')).body;
    };
    assert.deepEqual(await retry(), {}, 'left alone, the task keeps its model');
    assert.deepEqual(await retry('p::huge'), { model: 'p::huge' });
    assert.deepEqual(await retry('p::huge', 'q::flash'), {}, 'back to what it was');
    assert.deepEqual(await retry(''), { model: '' }, 'the bot\'s own');
    hooks.runCleanups();
  } finally {
    TICKET_DETAIL.tfailed01 = saved;
  }
});

test('the words of the models for tasks: English and Chinese, in the client and in locale/ (#131)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  for (const k of ['taskModels', 'taskModelsHint', 'taskModelAdd', 'taskModelWhen', 'taskModelRemove', 'taskModelOwn', 'taskModelRetry', 'taskModelChosen', 'importLeft_taskModel']) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});

test('apps: MCP servers from other agents import into the team by from/name; taken ones are disabled', async () => {
  const v = await openApps();
  assert.match(collect(v.tree).join(' '), /Found 3 MCP servers \(Codex, Claude Code\)/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-external-open'])[0].props.onClick();
  await v.rerender(1);
  assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-external-group']).map((n) => n.props['data-dsh-bots-external-group']), ['Codex', 'Claude Code']);
  const taken = findAll(v.tree, (n) => n.props['data-dsh-bots-external-item'] === 'Codex/files')[0];
  assert.equal(findAll(taken, (n) => n.type === 'input')[0].props.disabled, true);
  assert.match(collect(v.tree).join(' '), /LOGSEQ_API_TOKEN=lsq…/);
  for (const key of ['Codex/mcp-logseq', 'Claude Code/gh']) {
    findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-external-item'] === key)[0], (n) => n.type === 'input')[0].props.onChange();
    await v.rerender(1);
  }
  findAll(v.tree, (n) => n.props['data-dsh-bots-external-import'])[0].props.onClick();
  await flush();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/apps/import')).body, { names: ['Codex/mcp-logseq', 'Claude Code/gh'] });
  v.hooks.runCleanups();
});

test('chat: an empty thread shows the bio and suggestions that fill the composer', async () => {
  const saved = MESSAGES.splice(0);
  try {
    const v = await openTab('chat', 'bot-b');
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-chat-empty']).length === 1);
    assert.match(collect(v.tree).join(' '), /Codes/);
    findAll(v.tree, (n) => n.props['data-dsh-bots-suggestion'] === 'b1')[0].props.onClick();
    await v.rerender(1);
    assert.match(findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props.value, /^Introduce yourself/);
    v.hooks.runCleanups();
  } finally {
    MESSAGES.push(...saved);
  }
});

const TABLE_REPLY = [
  '现在一共 **2** 个 bot：',
  '',
  '| Bot | 角色 |',
  '|---|---|',
  '| **@atlas** Atlas | 拆周计划 |',
  '| `@forge` Forge | [GitHub](https://github.com) |',
  '',
  '- one',
  '- two',
  '',
  'Watch https://youtu.be/dQw4w9WgXcQ and https://x.com/jack/status/20.',
].join('\n');

async function chatWith(text, opts = {}) {
  const { exports, hooks } = await loadClient(opts);
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const base = globalThis.fetch;
  const unfurled = [];
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.startsWith('/__dsh_bots/messages')) return { ok: true, json: async () => ({ items: [{ id: 'r1', from: 'bot-a', to: 'user', text, at: Date.now(), kind: 'reply' }] }) };
    if (path.startsWith('/__dsh_bots/unfurl')) {
      const u = new URL(path, 'http://x').searchParams.get('url');
      unfurled.push(u);
      if (u.includes('youtu')) return { ok: true, json: async () => ({ ok: true, kind: 'youtube', url: u, videoId: 'dQw4w9WgXcQ', title: 'Never Gonna', author: 'Rick', image: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' }) };
      if (u.includes('x.com')) return { ok: true, json: async () => ({ ok: true, kind: 'x', url: u, text: 'just setting up my twttr', author: { name: 'jack', handle: 'jack', avatar: '' }, media: [], likes: 3 }) };
      return { ok: true, json: async () => ({ ok: true, kind: 'page', url: u, title: 'GitHub', description: 'Code', site: 'GitHub', image: '' }) };
    }
    return base(url, init);
  };
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  for (let i = 0; i < 3; i += 1) {
    await flush();
    hooks.rewind();
    tree = panel({});
  }
  return { tree, unfurled, posts, hooks };
}

test('bot replies render Markdown: tables, bold, code, lists and links (built-in renderer)', async () => {
  const { tree } = await chatWith(TABLE_REPLY);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-md'] === 'builtin').length, 1);
  const [table] = findAll(tree, (n) => n.type === 'table');
  assert.ok(table, 'a table');
  assert.deepEqual(findAll(table, (n) => n.type === 'th').map((n) => collect(n).join('')), ['Bot', '角色']);
  assert.equal(findAll(table, (n) => n.type === 'tr').length, 3);
  assert.ok(findAll(table, (n) => n.type === 'strong' && collect(n).join('') === '@atlas').length === 1);
  assert.ok(findAll(table, (n) => n.type === 'code' && collect(n).join('') === '@forge').length === 1);
  assert.ok(findAll(table, (n) => n.type === 'a' && n.props.href === 'https://github.com').length === 1);
  assert.equal(findAll(tree, (n) => n.type === 'ul')[0]?.children.length, 2);
  const text = collect(tree).join('');
  assert.doesNotMatch(text, /\|---|\*\*@atlas\*\*/);
});

test('with the shell renderer available, bot replies use its MarkdownText', async () => {
  const seenProps = [];
  const MarkdownText = (props) => (seenProps.push(props), { type: 'md', props, children: [props.text] });
  const { tree } = await chatWith(TABLE_REPLY, { primitives: { MarkdownText } });
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-md'] === 'harness').length, 1);
  assert.equal(seenProps.at(-1).text, TABLE_REPLY);
  assert.equal(seenProps.at(-1).labels.code.copyLabel, 'Copy');
  // A reply to you reads as the main conversation does (its body text, not the muted compact one).
  assert.equal(seenProps.at(-1).variant, 'body');
  // One labels object across renders, so the renderer keeps its parse.
  assert.equal(new Set(seenProps.map((p) => p.labels)).size, 1);
});

test('amounts in a reply are not read as math by the shell renderer', async () => {
  const seenProps = [];
  const MarkdownText = (props) => (seenProps.push(props), { type: 'md', props, children: [props.text] });
  await chatWith('Ledger created the $9 monthly / $90 annual prices. Code stays: `$9`, and so does $x^2$.', { primitives: { MarkdownText } });
  assert.equal(seenProps.at(-1).text, 'Ledger created the \\$9 monthly / \\$90 annual prices. Code stays: `$9`, and so does $x^2$.');
});

test('links in a message get rich cards: a playable YouTube video and an X post', async () => {
  const { tree, unfurled } = await chatWith(TABLE_REPLY);
  assert.deepEqual(unfurled.sort(), ['https://github.com/', 'https://x.com/jack/status/20', 'https://youtu.be/dQw4w9WgXcQ'].sort());
  const [yt] = findAll(tree, (n) => n.props['data-dsh-bots-card'] === 'youtube');
  assert.ok(yt);
  assert.match(collect(yt).join(' '), /Never Gonna/);
  assert.ok(findAll(yt, (n) => n.type === 'img' && /hqdefault/.test(n.props.src)).length === 1);
  assert.equal(findAll(yt, (n) => n.type === 'iframe').length, 0);
  const [x] = findAll(tree, (n) => n.props['data-dsh-bots-card'] === 'x');
  assert.match(collect(x).join(' '), /just setting up my twttr/);
  assert.match(collect(x).join(' '), /@jack/);
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-card'] === 'page').length === 1);
});

test('the user bubble links its URLs and a pasted link previews above the composer', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  mockFetch();
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const [composer] = findAll(tree, (n) => n.props['data-dsh-bots-composer']);
  composer.props.onChange({ target: { value: 'look https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
  hooks.rewind();
  panel({});
  await new Promise((r) => setTimeout(r, 450));
  hooks.rewind();
  tree = panel({});
  await flush();
  hooks.rewind();
  tree = panel({});
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-composer-preview']).length, 1);
});

// --- chat channels ---------------------------------------------------------------------------

const TG_ENTRY = {
  id: 'telegram', kind: 'channel', channel: 'telegram', name: { en: 'Telegram', zh: 'Telegram' }, description: { en: 'Message your bot team from Telegram.', zh: '在 Telegram 里给 Bot 团队发消息。' },
  category: 'computer', icon: 'TG', color: '#229ED9', serverName: 'telegram', homepage: 'https://core.telegram.org/bots', keyUrl: 'https://t.me/BotFather', featured: true,
  fields: [{ key: 'token', kind: 'secret', required: true, label: { en: 'Bot token', zh: 'Bot Token' }, help: { en: 'Message @BotFather, send /newbot.', zh: '找 @BotFather，发送 /newbot。' } }],
};
const DC_ENTRY = { ...TG_ENTRY, id: 'discord', channel: 'discord', name: { en: 'Discord', zh: 'Discord' }, icon: 'DC', color: '#5865F2', serverName: 'discord', keyUrl: 'https://discord.com/developers/applications', featured: false };

/** Run `fn` with the shared fixtures changed, then put them back. */
async function withFixtures(change, fn) {
  const saved = { templates: CATALOG.templates.slice(), apps: BOTS.map((b) => b.apps), channels: BOTS.map((b) => b.channels), messages: MESSAGES.slice(), team: STATE.apps };
  change();
  try {
    await fn();
  } finally {
    CATALOG.templates.splice(0, CATALOG.templates.length, ...saved.templates);
    BOTS.forEach((b, i) => {
      b.apps = saved.apps[i];
      if (saved.channels[i] === undefined) delete b.channels;
      else b.channels = saved.channels[i];
    });
    MESSAGES.splice(0, MESSAGES.length, ...saved.messages);
    STATE.apps = saved.team;
  }
}

const IMAGES_ENTRY = {
  id: 'dsh-images', package: '@kadaliao/dsh-images', ability: 'images', tool: 'generate_image', name: { en: 'Images', zh: '图片 AI 作图' }, description: { en: 'Draw pictures and posters.', zh: '画图、海报。' },
  category: 'search', icon: 'IM', color: '#db2777', runtime: 'plugin', homepage: 'https://github.com/kadaliao/dsh-images', featured: true,
  installed: false, enabled: false, ready: false, version: '', canInstall: true,
};

/** A bot's Connections, then the library from its picker ("Add a new app"). */
async function openBotGallery(botId) {
  const v = await openTab('connections', botId);
  findAll(v.tree, (n) => n.props['data-dsh-bots-connect-app'])[0].props.onClick();
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-add-new-app'])[0].props.onClick();
  await v.rerender(1);
  return v;
}

test('apps: Computer Use of Harness is featured first; its card says what is missing, turns it on and asks macOS for a permission', async () => {
  const fetchWas = globalThis.fetch;
  const card = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-cu'])[0];
  const show = async (state) => {
    COMPUTER_USE = { ...COMPUTER_USE_ENTRY, ...state };
    const v = await openApps();
    return v;
  };
  try {
    // In this Harness and switched off: one click asks the Host to turn it on. It is no app to add.
    let v = await openApps();
    assert.equal(card(v).props['data-dsh-bots-cu'], 'off');
    let text = collect(card(v)).join(' ');
    assert.match(text, /Featured/);
    assert.match(text, /Harness plugin/);
    assert.match(text, /Turn on Computer Use in Harness/);
    assert.match(text, /downloads nothing/);
    assert.match(text, /DSH Computer Use\.app two things: Accessibility and Screen Recording/);
    assert.equal(findAll(card(v), (n) => n.props['data-dsh-bots-add-app']).length, 0);
    const inner = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (init?.method === 'POST' && String(url).endsWith('/computer-use/enable')) {
        v.posts.push({ path: String(url), body: JSON.parse(init.body) });
        COMPUTER_USE = { ...COMPUTER_USE_ENTRY, enabled: true, loaded: true, permissions: { accessibility: true, screenRecording: false } };
        return { ok: true, json: async () => ({ ok: true, application: 'applied' }) };
      }
      if (init?.method === 'POST' && String(url).endsWith('/computer-use/permission')) {
        v.posts.push({ path: String(url), body: JSON.parse(init.body) });
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return inner(url, init);
    };
    findAll(card(v), (n) => n.props['data-dsh-bots-cu-enable'])[0].props.onClick();
    await flush();
    await v.rerender();
    assert.equal(v.posts.filter((p) => p.path.endsWith('/computer-use/enable')).length, 1);
    // On, and macOS has not allowed the helper one of its two permissions: the card names it and asks for it.
    assert.equal(card(v).props['data-dsh-bots-cu'], 'permissions');
    text = collect(card(v)).join(' ');
    assert.match(text, /Needs permission/);
    assert.match(text, /Switch on DSH Computer Use\.app in the privacy settings of macOS/);
    assert.match(text, /Accessibility .*Allowed/);
    assert.match(text, /Screen Recording .*Not allowed/);
    assert.deepEqual(findAll(card(v), (n) => n.props['data-dsh-bots-cu-ask']).map((n) => n.props['data-dsh-bots-cu-ask']), ['screenRecording']);
    findAll(card(v), (n) => n.props['data-dsh-bots-cu-ask'])[0].props.onClick();
    await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/computer-use/permission')).body, { permission: 'screenRecording', lang: 'en' });
    // Searching finds it like any app: by its name, its package or the helper's name.
    for (const [q, found] of [['computer use', true], ['dsh-cua-bundle', true], ['DSH Computer Use.app', true], ['电脑操控', true], ['tavily', false]]) {
      findAll(v.tree, (n) => n.props['data-dsh-bots-app-search'])[0].props.onChange({ target: { value: q } });
      await v.rerender(1);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-cu']).length, found ? 1 : 0, q);
    }
    // Axline is found by its name and by its former one, beside Computer Use.
    for (const q of ['axline', 'open computer', 'ocu']) {
      findAll(v.tree, (n) => n.props['data-dsh-bots-app-search'])[0].props.onChange({ target: { value: q } });
      await v.rerender(1);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-axline']).length, 1, q);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-template'] === 'open-computer-use').length, 1, q);
    }
    v.hooks.runCleanups();
    globalThis.fetch = inner;

    // The permissions could not be read: both are asked about, as unknown.
    v = await show({ enabled: true, loaded: true, permissions: null });
    assert.equal(card(v).props['data-dsh-bots-cu'], 'permissions');
    assert.match(collect(card(v)).join(' '), /could not be read/);
    assert.equal(findAll(card(v), (n) => n.props['data-dsh-bots-cu-ask']).length, 2);
    v.hooks.runCleanups();
    // Switched on in a Harness that loads plugins only at its start.
    v = await show({ enabled: true, loaded: false });
    assert.equal(card(v).props['data-dsh-bots-cu'], 'restart');
    assert.match(collect(card(v)).join(' '), /Restart DeepSeek Harness to load it/);
    v.hooks.runCleanups();
    // Everything granted, and new conversations start in another mode than the one that has it.
    const granted = { enabled: true, loaded: true, permissions: { accessibility: true, screenRecording: true } };
    v = await show({ ...granted, mode: 'standard' });
    assert.equal(card(v).props['data-dsh-bots-cu'], 'mode');
    text = collect(card(v)).join(' ');
    assert.match(text, /Needs PTC mode/);
    assert.match(text, /New conversations start in “standard” mode; Computer Use works only in PTC mode/);
    assert.match(text, /Set to PTC/);
    v.hooks.runCleanups();
    v = await show({ ...granted, mode: 'ptc' });
    assert.equal(card(v).props['data-dsh-bots-cu'], 'ready');
    assert.match(collect(card(v)).join(' '), /Ready .*DSH Computer Use\.app has both permissions/);
    v.hooks.runCleanups();
    // A Harness without it says so; one that is no Mac shows no card. No plugin manager: the card says where to turn it on.
    v = await show({ offered: false });
    assert.equal(card(v).props['data-dsh-bots-cu'], 'missing');
    assert.match(collect(card(v)).join(' '), /update Harness/);
    v.hooks.runCleanups();
    for (const offered of [true, false]) {
      v = await show({ offered, canEnable: false });
      assert.equal(card(v).props['data-dsh-bots-cu'], 'off');
      assert.equal(findAll(card(v), (n) => n.props['data-dsh-bots-cu-enable']).length, 0);
      assert.match(collect(card(v)).join(' '), /No plugin manager is at hand here\. In Harness, open Plugins → More → Experimental/);
      v.hooks.runCleanups();
    }
    v = await show({ supported: false });
    assert.equal(card(v), undefined);
    v.hooks.runCleanups();
    // It is in a bot's library too, with nothing to add there either.
    COMPUTER_USE = { ...COMPUTER_USE_ENTRY };
    v = await openBotGallery('bot-b');
    assert.equal(card(v).props['data-dsh-bots-cu'], 'off');
    v.hooks.runCleanups();
  } finally {
    COMPUTER_USE = { ...COMPUTER_USE_ENTRY };
    globalThis.fetch = fetchWas;
  }
});

test('apps: Axline installs in one click; an app added as Open Computer Use reads as Axline, with no warning', async () => {
  const appsWas = STATE.apps;
  const fetchWas = globalThis.fetch;
  try {
    STATE.apps = [...TEAM_APPS, { id: 'app-ocu', template: 'open-computer-use', name: '', serverName: 'ocu', values: {}, issue: '', usedBy: ['bot-b'] }];
    let v = await openApps();
    const [row] = findAll(v.tree, (n) => n.props['data-dsh-bots-app'] === 'app-ocu');
    assert.match(collect(row).join(' '), /Axline .*mcp__ocu__\*/);
    // Added already: its card says the program is still missing.
    let [ax] = findAll(v.tree, (n) => n.props['data-dsh-bots-axline']);
    assert.match(collect(ax).join(' '), /Added, but the program is not installed yet/);
    const inner = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (init?.method === 'POST' && String(url).endsWith('/axline/install')) {
        v.posts.push({ path: String(url), body: JSON.parse(init.body) });
        CATALOG.axline = { installed: true, path: '/Users/x/.local/share/axline/axline' };
        return { ok: true, json: async () => ({ ok: true, version: 'v0.9.1', path: CATALOG.axline.path }) };
      }
      return inner(url, init);
    };
    findAll(ax, (n) => n.props['data-dsh-bots-axline-install'])[0].props.onClick();
    await flush();
    await v.rerender();
    assert.equal(v.posts.filter((p) => p.path.endsWith('/axline/install')).length, 1);
    [ax] = findAll(v.tree, (n) => n.props['data-dsh-bots-axline']);
    assert.match(collect(ax).join(' '), /Installed at \/Users\/x\/\.local\/share\/axline\/axline/);
    v.hooks.runCleanups();
  } finally {
    STATE.apps = appsWas;
    CATALOG.axline = { installed: false, path: '/Users/x/.local/share/axline/axline' };
    globalThis.fetch = fetchWas;
  }
});

test('apps: Images is featured beside Computer Use and Axline, installs in one click, and Add turns drawing on for a bot', async () => {
  const savedTools = BOTS[1].tools;
  const fetchWas = globalThis.fetch;
  try {
    // Not in this Harness yet: the card offers the install, and no Add.
    CATALOG.images = { ...IMAGES_ENTRY };
    let v = await openApps();
    let [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-images']);
    assert.equal(card.props['data-dsh-bots-images'], 'missing');
    // It stands right after the Computer Use and Axline cards, above the other featured apps.
    const [cu] = findAll(v.tree, (n) => n.props['data-dsh-bots-cu']);
    const [ax] = findAll(v.tree, (n) => n.props['data-dsh-bots-axline']);
    const order = findAll(v.tree, (n) => n === cu || n === ax || n === card || n.props['data-dsh-bots-gallery-grid']);
    assert.deepEqual(order.slice(0, 3), [cu, ax, card]);
    let text = collect(card).join(' ');
    assert.match(text, /Images/);
    assert.match(text, /Featured/);
    assert.match(text, /Not installed/);
    assert.match(text, /Harness plugin/);
    assert.match(text, /Harness plugin @kadaliao\/dsh-images: one install serves every bot/);
    assert.match(text, /@kadaliao\/dsh-images/);
    assert.equal(findAll(card, (n) => n.props['data-dsh-bots-add-app'] === 'dsh-images').length, 0);
    // One click asks the Host, which installs it through Harness's plugin manager.
    const inner = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith('/images/install')) {
        v.posts.push({ path: String(url), body: JSON.parse(init.body) });
        CATALOG.images = { ...IMAGES_ENTRY, installed: true, enabled: true, ready: true, version: '0.6.1' };
        return { ok: true, json: async () => ({ ok: true, application: 'applied', version: '0.6.1' }) };
      }
      return inner(url, init);
    };
    findAll(card, (n) => n.props['data-dsh-bots-images-install'])[0].props.onClick();
    await flush();
    await v.rerender();
    assert.equal(v.posts.filter((p) => p.path.endsWith('/images/install')).length, 1);
    [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-images']);
    assert.equal(card.props['data-dsh-bots-images'], 'ready');
    text = collect(card).join(' ');
    assert.match(text, /Installed/);
    assert.match(text, /Every bot can draw now/);
    // Drawing is each bot's: the team's view has no Add.
    assert.equal(findAll(card, (n) => n.props['data-dsh-bots-add-app'] === 'dsh-images').length, 0);
    // Searching finds it like any app, by its name or its package.
    for (const [q, found] of [['dsh-images', true], ['图片', true], ['tavily', false]]) {
      findAll(v.tree, (n) => n.props['data-dsh-bots-app-search'])[0].props.onChange({ target: { value: q } });
      await v.rerender(1);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-images']).length, found ? 1 : 0, q);
    }
    v.hooks.runCleanups();

    // On for a bot that does not deny its tool: nothing to add.
    v = await openBotGallery('bot-b');
    [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-images']);
    let [add] = findAll(card, (n) => n.props['data-dsh-bots-add-app'] === 'dsh-images');
    assert.equal(add.props.disabled, true);
    assert.match(collect(add).join(' '), /Added/);
    v.hooks.runCleanups();

    // A bot with drawing turned off: Add takes the tool off its deny list.
    BOTS[1].tools = { deny: ['bash', 'generate_image'] };
    v = await openBotGallery('bot-b');
    [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-images']);
    assert.match(collect(card).join(' '), /drawing is off for this bot/);
    [add] = findAll(card, (n) => n.props['data-dsh-bots-add-app'] === 'dsh-images');
    assert.equal(add.props.disabled, false);
    add.props.onClick();
    await flush();
    const saved = v.posts.find((p) => p.path.endsWith('/save')).body.bot;
    assert.equal(saved.id, 'bot-b');
    assert.deepEqual(saved.tools, { deny: ['bash'], routerAllow: [] });
    v.hooks.runCleanups();

    // Installed but switched off in Harness, or waiting for a restart.
    CATALOG.images = { ...IMAGES_ENTRY, installed: true, enabled: false };
    v = await openApps();
    [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-images']);
    assert.equal(card.props['data-dsh-bots-images'], 'off');
    assert.match(collect(card).join(' '), /Turn on/);
    v.hooks.runCleanups();
    CATALOG.images = { ...IMAGES_ENTRY, installed: true, enabled: true };
    v = await openApps();
    [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-images']);
    assert.equal(card.props['data-dsh-bots-images'], 'restart');
    assert.match(collect(card).join(' '), /Restart DeepSeek Harness to load it/);
    assert.equal(findAll(card, (n) => n.props['data-dsh-bots-images-install']).length, 0);
    v.hooks.runCleanups();
  } finally {
    delete CATALOG.images;
    BOTS[1].tools = savedTools;
    globalThis.fetch = fetchWas;
  }
});

test('channels: the gallery offers Telegram as a chat app; its form has the token, no server name, and one bot', async () => {
  await withFixtures(() => CATALOG.templates.push(TG_ENTRY), async () => {
    const v = await openApps();
    const [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-template'] === 'telegram');
    assert.ok(card, 'a Telegram card');
    const cardText = collect(card).join(' ');
    assert.match(cardText, /chat app/);
    assert.match(cardText, /Create a bot/);
    assert.ok(findAll(card, (n) => n.type === 'a' && n.props.href === 'https://t.me/BotFather').length === 1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-add-app'] === 'telegram')[0].props.onClick();
    await v.rerender(1);
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-app-form'] === 'telegram').length === 1);
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-channel-how'] === 'telegram').length === 1);
    const text = collect(v.tree).join(' ');
    assert.doesNotMatch(text, /Server name/);
    assert.match(text, /It goes online as soon as you save/);
    assert.match(text, /BotFather, send \/newbot/);
    assert.match(text, /Connect to this bot \(a chat app is one bot\)/);
    // Ticking another bot moves it there: one bot at a time.
    for (const id of ['bot-a', 'bot-b']) {
      findAll(v.tree, (n) => n.props['data-dsh-bots-app-bot'] === id)[0].props.onClick();
      await v.rerender(1);
    }
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-app-bot'] && n.props['data-active']).map((n) => n.props['data-dsh-bots-app-bot']), ['bot-b']);
    const [token] = findAll(v.tree, (n) => n.props['data-dsh-bots-app-field'] === 'token');
    assert.equal(token.props.type, 'password');
    token.props.onChange({ target: { value: ' 123456:AAtoken ' } });
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-app-save'])[0].props.onClick();
    await flush();
    const added = v.posts.find((p) => p.path.endsWith('/apps/save')).body;
    assert.equal(added.app.template, 'telegram');
    assert.equal(added.app.serverName, 'telegram');
    assert.deepEqual(added.app.values, { token: '123456:AAtoken' });
    assert.deepEqual(added.bots, ['bot-b']);
    v.hooks.runCleanups();
  });
});

const WX_ENTRY = {
  ...TG_ENTRY, id: 'weixin', channel: 'weixin', login: 'qr', name: { en: 'WeChat', zh: '微信' }, icon: 'WX', color: '#07C160', serverName: 'weixin', keyUrl: undefined,
  fields: [{ key: 'token', kind: 'secret', required: true, hidden: true, label: { en: 'a scan of its QR code', zh: '扫码连接' } }, { key: 'userId', kind: 'text', hidden: true, label: { en: 'Person', zh: '用户' } }],
};
/** Answer `channels/login` from `steps`: one for each time the page asks where the scan stands, the last one again and again. */
function mockScan(v, steps) {
  const was = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (!path.includes('/channels/login')) return was(url, init);
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body);
      v.posts.push({ path, body });
      if (!body.stop && body.code === undefined) n += 1;
      return { ok: true, json: async () => ({ ok: true, try: `try-${n}` }) };
    }
    return { ok: true, json: async () => (steps.length > 1 ? steps.shift() : steps[0]) };
  };
  return () => (globalThis.fetch = was);
}
const scanPosts = (v) => v.posts.filter((p) => p.path.endsWith('/channels/login')).map((p) => p.body);

test('WeChat: nothing to type in its form; the code to scan comes right after adding it', async () => {
  await withFixtures(() => CATALOG.templates.push(WX_ENTRY), async () => {
    const v = await openApps();
    const back = mockScan(v, [{ step: 'scan', svg: '<svg id="code"></svg>' }]);
    try {
      findAll(v.tree, (n) => n.props['data-dsh-bots-add-app'] === 'weixin')[0].props.onClick();
      await v.rerender(1);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-app-field']).length, 0);
      const text = collect(v.tree).join(' ');
      assert.match(text, /scan a QR code with the WeChat you use/);
      assert.match(text, /Next: scan/);
      assert.doesNotMatch(text, /one-time code on the dispatcher|No settings/);
      findAll(v.tree, (n) => n.props['data-dsh-bots-app-save'])[0].props.onClick();
      await flush();
      await v.rerender(3);
      const { body } = v.posts.find((p) => p.path.endsWith('/apps/save'));
      assert.deepEqual(body.app.values, {});
      assert.deepEqual(body.bots, ['bot-a'], 'the dispatcher, unless another bot is ticked');
      assert.deepEqual(scanPosts(v)[0], { appId: 'app-new' });
      const [step] = findAll(v.tree, (n) => n.props['data-dsh-bots-scan-step']);
      assert.equal(step.props['data-dsh-bots-scan-step'], 'scan');
      assert.equal(findAll(step, (n) => n.props['data-dsh-bots-scan-code'])[0].props.dangerouslySetInnerHTML.__html, '<svg id="code"></svg>');
      assert.match(collect(step).join(' '), /Scan this with WeChat on your phone/);
      v.hooks.runCleanups();
      await flush();
      assert.deepEqual(scanPosts(v).at(-1), { appId: 'app-new', stop: true, try: 'try-1' }, 'closing ends the try');
    } finally {
      back();
    }
  });
});

test('WeChat: the number the phone shows, a try that failed, and being connected', async () => {
  const app = { id: 'wx1', template: 'weixin', name: 'WeChat', serverName: 'weixin', enabled: true, values: {}, config: {} };
  await withFixtures(() => {
    CATALOG.templates.push(WX_ENTRY);
    BOTS[0].apps = [app];
    BOTS[0].channels = { wx1: { kind: 'weixin', state: 'missing', login: 'qr', waiting: 0, account: null, paired: [], code: null, scheduleReplies: true, ignored: { count: 0 } } };
  }, async () => {
    for (const [answer, text, button] of [
      [{ step: 'code', wrong: true }, /That number did not fit/, null],
      [{ step: 'failed', why: 'network', detail: 'could not get a QR code from WeChat (ENOTFOUND)' }, /Could not reach WeChat.*ENOTFOUND/, 'data-dsh-bots-scan-retry'],
      [{ step: 'done' }, /Connected\. Write to the new chat in WeChat.*about 10 messages/, null],
    ]) {
      const v = await openTab('connections', 'bot-a');
      const back = mockScan(v, [answer]);
      try {
        const [panel] = findAll(v.tree, (n) => n.props['data-dsh-bots-channel'] === 'wx1');
        assert.match(collect(panel).join(' '), /Not connected yet: scan a QR code with WeChat/);
        findAll(panel, (n) => n.props['data-dsh-bots-scan'] === 'wx1')[0].props.onClick();
        await v.rerender(3);
        const [step] = findAll(v.tree, (n) => n.props['data-dsh-bots-scan-step']);
        assert.equal(step.props['data-dsh-bots-scan-step'], answer.step);
        assert.match(collect(step).join(' '), text);
        if (answer.step === 'code') {
          findAll(step, (n) => n.props['data-dsh-bots-scan-number'])[0].props.onChange({ target: { value: ' 42 ' } });
          await v.rerender(1);
          findAll(v.tree, (n) => n.props['data-dsh-bots-scan-number'])[0].props.onKeyDown({ key: 'Enter' });
          await flush();
          assert.deepEqual(scanPosts(v).at(-1), { appId: 'wx1', code: '42' });
        }
        if (button) {
          findAll(step, (n) => n.props[button])[0].props.onClick();
          await v.rerender(2);
          assert.equal(scanPosts(v).filter((b) => !b.stop).length, 2, 'it starts again');
        }
      } finally {
        v.hooks.runCleanups();
        await flush();
        back();
      }
    }
  });
});

test('WeChat: a connected one shows no codes and no people; waiting messages and an ended session say what to do', async () => {
  const at = { kind: 'weixin', state: 'connected', login: 'qr', waiting: 3, account: null, paired: [{ id: 'u@im.wechat', name: 'Owner', at: Date.now(), direct: true }], code: null, scheduleReplies: true, ignored: { count: 0 } };
  const row = async () => {
    const v = await openTab('connections', 'bot-a');
    const [panel] = findAll(v.tree, (n) => n.props['data-dsh-bots-channel'] === 'wx1');
    const text = collect(panel).join(' ');
    v.hooks.runCleanups();
    return { panel, text };
  };
  await withFixtures(() => {
    CATALOG.templates.push(WX_ENTRY);
    BOTS[0].apps = [{ id: 'wx1', template: 'weixin', name: 'WeChat', serverName: 'weixin', enabled: true, values: { token: '••••••••' }, config: {} }];
    BOTS[0].channels = { wx1: at };
  }, async () => {
    let { panel, text } = await row();
    assert.match(text, /Online as WeChat/);
    assert.match(text, /3 messages are waiting: write anything to the bot there/);
    assert.match(text, /Only the WeChat account that scanned the code can talk to it/);
    assert.match(text, /results of scheduled tasks to WeChat/);
    assert.doesNotMatch(text, /Paired people|Owner|Pair /);
    assert.equal(findAll(panel, (n) => n.props['data-dsh-bots-new-code'] || n.props['data-dsh-bots-unpair']).length, 0);
    BOTS[0].channels = { wx1: { ...at, waiting: 0, state: 'error', hint: 'scan', detail: 'WeChat ended this connection (-14).' } };
    ({ panel, text } = await row());
    assert.match(text, /WeChat ended this connection\. Scan a new QR code\./);
    assert.match(findAll(panel, (n) => n.type === 'button' && n.props['data-dsh-bots-scan'])[0].props.className, /primary/);
  });
});

test('channels: a connected chat app shows it online, the pairing code and paired people; disconnecting asks first', async () => {
  const view = {
    kind: 'telegram', state: 'connected', account: { username: 'acme_team_bot', name: 'Acme' },
    paired: [{ id: '42', name: 'Kada', at: Date.now() - 86_400_000, direct: true }],
    code: { code: 'ABC234', expiresAt: Date.now() + 9 * 60_000 }, link: 'https://t.me/acme_team_bot?start=ABC234',
    scheduleReplies: true, ignored: { count: 2, lastName: 'Mallory' },
  };
  await withFixtures(() => {
    CATALOG.templates.push(TG_ENTRY, DC_ENTRY);
    BOTS[0].apps = [{ id: 'tg1', template: 'telegram', name: 'Telegram', serverName: 'telegram', enabled: true, values: { token: '••••••••' }, config: {} }];
    BOTS[0].channels = { tg1: view };
    STATE.apps = [...TEAM_APPS, { ...BOTS[0].apps[0], enabled: undefined, issue: '', usedBy: ['bot-a'] }];
  }, async () => {
    const v = await openTab('connections', 'bot-a');
    const [panel] = findAll(v.tree, (n) => n.props['data-dsh-bots-channel'] === 'tg1');
    assert.ok(panel, 'the channel panel');
    const text = collect(panel).join(' ');
    assert.match(text, /Online as @acme_team_bot/);
    assert.match(text, /Paired people \(1\)/);
    assert.match(text, /Kada/);
    assert.match(text, /gets scheduled reports/);
    assert.match(text, /expires in 9 min/);
    assert.match(text, /Ignored 2 messages from people who are not paired \(last: Mallory\)/);
    assert.match(text, /Only paired people reach the team/);
    assert.equal(findAll(panel, (n) => n.props['data-dsh-bots-pair-code'])[0].props['data-dsh-bots-pair-code'], 'ABC234');
    assert.equal(findAll(panel, (n) => n.props['data-dsh-bots-pair-link'])[0].props.href, 'https://t.me/acme_team_bot?start=ABC234');
    const row = findAll(v.tree, (n) => n.props['data-dsh-bots-app'] === 'tg1')[0];
    assert.match(collect(row).join(' '), /chat app/);
    assert.doesNotMatch(collect(row).join(' '), /mcp__telegram__/);

    findAll(panel, (n) => n.props['data-dsh-bots-new-code'] === 'tg1')[0].props.onClick();
    await flush();
    findAll(panel, (n) => n.props['data-dsh-bots-unpair'] === '42')[0].props.onClick();
    await flush();
    findAll(panel, (n) => n.props['data-dsh-bots-channel-schedules'] === 'tg1')[0].props.onClick({});
    await flush();
    const bodies = Object.fromEntries(v.posts.filter((p) => p.path.includes('/channels/')).map((p) => [p.path.split('/__dsh_bots/')[1], p.body]));
    assert.deepEqual(bodies['channels/code'], { botId: 'bot-a', appId: 'tg1' });
    assert.deepEqual(bodies['channels/unpair'], { botId: 'bot-a', appId: 'tg1', userId: '42' });
    assert.deepEqual(bodies['channels/options'], { botId: 'bot-a', appId: 'tg1', scheduleReplies: false });
    // Disconnecting a chat app ends its pairings: it asks first; the app and its token stay the team's.
    findAll(v.tree, (n) => n.props['data-dsh-bots-disconnect'] === 'tg1')[0].props.onClick();
    await v.rerender(1);
    assert.equal(v.posts.filter((p) => p.path.endsWith('/apps/connect')).length, 0);
    assert.match(collect(v.tree).join(' '), /When it is connected again, people pair again/);
    confirmButton(v.tree).props.onClick();
    for (let i = 0; i < 3; i += 1) await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/apps/connect')).body, { botId: 'bot-a', appId: 'tg1', on: false });
    v.hooks.runCleanups();
  });
});

test('channels: a Discord error reads as what to do; nobody paired offers to pair once connected', async () => {
  await withFixtures(() => {
    CATALOG.templates.push(TG_ENTRY, DC_ENTRY);
    BOTS[0].apps = [
      { id: 'dc1', template: 'discord', name: 'Discord', serverName: 'discord', enabled: true, values: { token: '••••••••' }, config: {} },
      { id: 'tg1', template: 'telegram', name: 'Telegram', serverName: 'telegram', enabled: true, values: { token: '••••••••' }, config: {} },
    ];
    BOTS[0].channels = {
      dc1: { kind: 'discord', state: 'error', hint: 'intent', detail: 'Discord refused the Message Content intent (close 4014).', fatal: true, account: null, paired: [], code: null, link: null, invite: null, scheduleReplies: true, ignored: { count: 0 } },
      tg1: { kind: 'telegram', state: 'connected', account: { username: 'acme_team_bot' }, paired: [], code: null, link: null, scheduleReplies: true, ignored: { count: 0 } },
    };
  }, async () => {
    const v = await openTab('connections', 'bot-a');
    const [dc] = findAll(v.tree, (n) => n.props['data-dsh-bots-channel'] === 'dc1');
    const dcText = collect(dc).join(' ');
    assert.match(dcText, /Turn on Message Content Intent/);
    assert.match(dcText, /close 4014/);
    findAll(dc, (n) => n.props['data-dsh-bots-channel-reconnect'] === 'dc1')[0].props.onClick();
    await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/channels/reconnect')).body, { botId: 'bot-a', appId: 'dc1' });
    const [tg] = findAll(v.tree, (n) => n.props['data-dsh-bots-channel'] === 'tg1');
    assert.match(collect(tg).join(' '), /Nobody yet/);
    const [pair] = findAll(tg, (n) => n.props['data-dsh-bots-new-code'] === 'tg1');
    assert.match(collect(pair).join(' '), /Pair yourself/);
    assert.equal(pair.props.disabled, false);
    v.hooks.runCleanups();
  });
});

test('channels: messages from and to a chat app are marked in the thread and the activity view', async () => {
  await withFixtures(() => {
    MESSAGES.push(
      { id: 'm4', from: 'user', to: 'bot-a', text: 'From my phone', at: Date.now() - 5_000, kind: 'user', via: 'telegram', who: 'Kada' },
      { id: 'm5', from: 'bot-a', to: 'user', text: 'On it.', at: Date.now() - 1_000, kind: 'reply', via: 'telegram' },
    );
  }, async () => {
    const v = await openTab('chat', 'bot-a');
    const marks = findAll(v.tree, (n) => n.props['data-dsh-bots-via'] === 'telegram').map((n) => collect(n).join(''));
    assert.deepEqual(marks, ['Telegram · Kada', '→ Telegram']);
    v.hooks.runCleanups();
  });
  const { exports, seen } = await (async () => {
    const loaded = await loadClient();
    const c = fakeContext();
    loaded.exports.apply(c.ctx);
    return { ...loaded, seen: c.seen };
  })();
  void exports;
  const en = seen.locale.dict.en;
  const zh = seen.locale.dict.zh;
  for (const hint of ['token', 'intent', 'conflict', 'duplicate']) assert.ok(en[`channelHint_${hint}`] && zh[`channelHint_${hint}`], hint);
});


// --- usage, memory, topics, settings, model sources ------------------------------------------

async function openView(attr, services = {}) {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext({ services });
  exports.apply(ctx);
  const posts = mockFetch();
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const rerender = async (n = 3) => {
    for (let i = 0; i < n; i += 1) {
      hooks.rewind();
      tree = panel({});
      await flush();
    }
    hooks.rewind();
    tree = panel({});
    return tree;
  };
  findAll(tree, (n) => n.props[attr])[0].props.onClick();
  await rerender();
  return { hooks, posts, panel, seen, get tree() { return tree; }, rerender };
}

test('usage: tiles, a stacked chart with legend and hover, tables by bot, model, kind, schedule and recent tasks', async () => {
  const v = await openView('data-dsh-bots-usage-entry');
  const text = collect(v.tree).join(' ');
  assert.match(text, /1\.3M/);
  assert.match(text, /95% of input from cache/);
  assert.match(text, /\$1\.23/);
  assert.match(text, /3\.0K tokens have no price/);
  assert.match(text, /\+25% vs the period before/);
  assert.match(text, /Tokens by bot/);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-usage-col'] !== undefined).length, 7);
  assert.match(text, /Conversations/);
  assert.match(text, /Memory summaries/);
  assert.match(text, /Morning brief/);
  assert.match(text, /From Telegram/);
  assert.match(text, /Running/);
  assert.match(text, /Set price/, 'an unpriced model offers to set a price');
  // Hovering a column shows its breakdown.
  findAll(v.tree, (n) => n.props['data-dsh-bots-usage-col'] === 6)[0].props.onMouseEnter();
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-usage-tip']).length, 1);
  // The range switch asks the Host again.
  findAll(v.tree, (n) => n.props['data-dsh-bots-range'] === '30d')[0].props.onClick();
  await v.rerender();
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-range'] === '30d')[0].props['aria-selected']);
  // Prices.
  findAll(v.tree, (n) => n.props['data-dsh-bots-prices'])[0].props.onClick();
  await v.rerender();
  const prices = collect(v.tree).join(' ');
  assert.match(prices, /Model prices/);
  assert.match(prices, /LiteLLM’s public price list \(1800 models/);
  assert.match(prices, /No price/);
  v.hooks.runCleanups();
});

/** The prices dialog with `m` priced by the user, and what its form can do. */
async function openPrices(price) {
  const before = PRICES.models[0].price;
  PRICES.models[0].price = price;
  const v = await openView('data-dsh-bots-usage-entry');
  click(v.tree, 'data-dsh-bots-prices');
  await v.rerender();
  const press = async (attr, value) => (click(v.tree, attr, value), v.rerender());
  const field = (part, i) => findAll(v.tree, (n) => n.props[`data-dsh-bots-price-window-${part}`] === i)[0].props;
  const fill = async (part, i, value) => (field(part, i).onChange({ target: { value } }), v.rerender(1));
  const save = () => findAll(v.tree, (n) => n.props['data-dsh-bots-price-save'])[0].props;
  const problem = () => collect(findAll(v.tree, (n) => n.props['data-dsh-bots-price-problem'])).join('');
  const form = () => findAll(v.tree, (n) => n.props['data-dsh-bots-price-form'])[0]?.props['data-dsh-bots-price-form'];
  const saved = () => v.posts.filter((p) => p.path.endsWith('/prices')).map((p) => p.body);
  const close = () => {
    PRICES.models[0].price = before;
    v.hooks.runCleanups();
  };
  return { v, press, field, fill, save, problem, form, saved, close };
}
const OWN_PRICE = {
  input: 1, output: 4, cacheRead: 0.1, currency: 'CNY', source: 'user', timeZone: 'Asia/Shanghai',
  windows: [{ start: '09:00', end: '12:00', days: [1, 2, 3, 4, 5], input: 2, output: 8, cacheRead: 0.2, cacheWrite: 3 }],
};

test('prices: a model takes prices by time of day, filled in again when it is edited; a bad period is said, not saved (#126)', async () => {
  const p = await openPrices(OWN_PRICE);
  try {
    assert.match(collect(p.v.tree).join(' '), /Your price · periods: 1/);
    await p.press('data-dsh-bots-price-set', 'm');
    // What is saved is all there, so saving again loses nothing.
    assert.deepEqual(['start', 'end', 'input', 'cacheRead', 'output'].map((k) => p.field(k, 0).value), ['09:00', '12:00', '2', '0.2', '8']);
    assert.equal(findAll(p.v.tree, (n) => n.props['data-dsh-bots-price-zone'])[0].props.value, 'Asia/Shanghai');
    // A second one takes over the days and prices, and needs its hours.
    await p.press('data-dsh-bots-price-window-add');
    assert.deepEqual(['start', 'end', 'input', 'output'].map((k) => p.field(k, 1).value), ['', '', '2', '8']);
    assert.equal(p.save().disabled, true);
    await p.fill('start', 1, '11:00');
    await p.fill('end', 1, '18:00');
    assert.equal(p.problem(), '11:00–18:00 overlaps 09:00–12:00.');
    assert.equal(p.save().disabled, true);
    await p.fill('end', 1, '11:00');
    assert.match(p.problem(), /cannot end when it starts/);
    await p.fill('start', 1, '14:00');
    await p.fill('end', 1, '18:00');
    await p.press('data-dsh-bots-price-window-day', '1-6');
    assert.equal(p.problem(), '');
    p.save().onClick();
    await p.v.rerender();
    const { source, ...own } = OWN_PRICE;
    assert.deepEqual(p.saved(), [{ model: 'm', price: { ...own, windows: [...own.windows, { ...own.windows[0], start: '14:00', end: '18:00', days: [1, 2, 3, 4, 5, 6] }] } }]);
    assert.equal(p.form(), undefined);
  } finally {
    p.close();
  }
});

test('prices: a new period is for every day, in this computer\'s zone; with the last one removed the price is a plain one (#126)', async () => {
  const p = await openPrices({ input: 1, output: 2, currency: 'USD', source: 'catalog' });
  try {
    await p.press('data-dsh-bots-price-set', 'm');
    await p.press('data-dsh-bots-price-window-add');
    for (const [part, value] of [['start', '22:00'], ['end', '06:00'], ['input', '0.5'], ['output', '1']]) await p.fill(part, 0, value);
    const [zone] = findAll(p.v.tree, (n) => n.props['data-dsh-bots-price-zone']);
    zone.props.onChange({ target: { value: 'Mars/Base' } });
    await p.v.rerender(1);
    assert.match(p.problem(), /Enter a time zone/);
    findAll(p.v.tree, (n) => n.props['data-dsh-bots-price-zone'])[0].props.onChange({ target: { value: zone.props.value } });
    await p.v.rerender(1);
    p.save().onClick();
    await p.v.rerender();
    await p.press('data-dsh-bots-price-set', 'm');
    await p.press('data-dsh-bots-price-window-add');
    await p.press('data-dsh-bots-price-window-remove', 0);
    p.save().onClick();
    await p.v.rerender();
    const plain = { input: 1, output: 2, currency: 'USD' };
    assert.deepEqual(p.saved().map((b) => b.price), [{ ...plain, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', windows: [{ start: '22:00', end: '06:00', input: 0.5, output: 1 }] }, plain]);
  } finally {
    p.close();
  }
});

test('prices: "Use the price list" resets the model it stands by, with no form open and with another model\'s (#126)', async () => {
  const p = await openPrices(OWN_PRICE);
  try {
    await p.press('data-dsh-bots-price-reset', 'm');
    assert.deepEqual(p.saved(), [{ model: 'm', price: null }]);
    await p.press('data-dsh-bots-price-set', 'mystery-1');
    await p.press('data-dsh-bots-price-reset', 'm');
    assert.deepEqual(p.saved()[1], { model: 'm', price: null });
    assert.equal(p.form(), 'mystery-1', 'the form of the other model stays open');
  } finally {
    p.close();
  }
});

test('the words of prices by time of day: English and Chinese, in the client and in locale/ (#126)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  for (const k of ['priceWindows', 'priceWindowsHint', 'priceWindowsCount', 'priceWindowAdd', 'priceWindowStart', 'priceWindowEnd', 'priceWindowEmpty', 'priceWindowNoDays', 'priceWindowOverlap', 'priceZoneBad']) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});

const NOTES_HISTORY = {
  scope: 'bot-a',
  history: [
    { id: 'h-2', at: 1_790_000_100_000, reason: 'undo', of: 'h-1', undone: false, changes: [{ before: null, after: { id: 'n-9', text: 'Invoices go out monthly.', kind: 'fact' } }] },
    {
      id: 'h-1', at: 1_790_000_000_000, reason: 'schedule', undone: true,
      changes: [
        { before: { id: 'n-9', text: 'Invoices go out monthly.', kind: 'fact' }, after: null },
        { before: { id: 'n-8', text: 'The fair is in May.', kind: 'fact', until: '2026-05-31' }, after: null, expired: true },
      ],
    },
    { id: 'h-0', at: 1_789_000_000_000, reason: 'manual', undone: false, changes: [{ before: { id: 'n-1', text: 'Likes tea.', kind: 'fact' }, after: { id: 'n-1', text: 'Likes green tea.', kind: 'fact' } }] },
  ],
};
test('memory tab: what the consolidations changed, and taking one back', async () => {
  const v = await openTab('memory', 'bot-a');
  findAll(v.tree, (n) => n.props['data-dsh-bots-notes-history'] === 'bot-a')[0].props.onClick();
  await v.rerender();
  const cards = findAll(v.tree, (n) => n.props['data-dsh-bots-history']);
  assert.deepEqual(cards.map((n) => n.props['data-dsh-bots-history']), ['h-2', 'h-1', 'h-0']);
  assert.match(collect(cards[1]).join(' '), /Undone.*Removed.*Invoices go out monthly\..*The fair is in May\..*past its day, does not come back/s);
  assert.match(collect(cards[2]).join(' '), /Before.*Likes tea\..*After.*Likes green tea\./s);
  // One already undone offers no button; the undoing itself does.
  assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-history-undo']).map((n) => n.props['data-dsh-bots-history-undo']).filter((x, i, a) => a.indexOf(x) === i), ['h-2', 'h-0']);
  findAll(v.tree, (n) => n.props['data-dsh-bots-history-undo'] === 'h-0')[0].props.onClick();
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/memory/undo')).body, { scope: 'bot-a', id: 'h-0' });
  v.hooks.runCleanups();
});

test('memory tab: notes with pin and delete, recent work, topics and a new-topic button', async () => {
  const v = await openTab('memory', 'bot-a');
  const text = collect(v.tree).join(' ');
  assert.match(text, /What Ada remembers/);
  assert.match(text, /Kada prefers short answers/);
  assert.match(text, /after a task/);
  assert.match(text, /Sent the morning brief with three items/);
  assert.match(text, /runs: 3/);
  assert.match(text, /after a quiet spell/);
  assert.match(text, /Plan the launch · Weekly review/);
  assert.match(text, /Memory work runs on each bot’s own model/);
  // Pinned notes sort first.
  const notes = findAll(v.tree, (n) => n.props['data-dsh-bots-note']).map((n) => n.props['data-dsh-bots-note']);
  assert.deepEqual(notes, ['n-2', 'n-1']);
  findAll(v.tree, (n) => n.props['data-dsh-bots-note-pin'] === 'n-1')[0].props.onClick();
  findAll(v.tree, (n) => n.props['data-dsh-bots-note-delete'] === 'n-2')[0].props.onClick();
  findAll(v.tree, (n) => n.props['data-dsh-bots-new-topic'] === 'memory')[0].props.onClick();
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/memory/put')).body, { scope: 'bot-a', note: { id: 'n-1', pinned: true } });
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/memory/delete')).body, { scope: 'bot-a', id: 'n-2' });
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/topic/new')).body, { id: 'bot-a' });
  v.hooks.runCleanups();
});

test('team memory: shared notes, digests, journal, and consolidating now', async () => {
  const v = await openView('data-dsh-bots-memory-entry');
  const text = collect(v.tree).join(' ');
  assert.match(text, /Team memory/);
  // 0.16: a note's last day, and the projects' memory with their own notes.
  assert.match(text, /until 2999-01-01/);
  assert.match(text, /past its day \(2001-01-01\)/);
  assert.match(text, /Project memory/);
  const pick = findAll(v.tree, (n) => n.props['data-dsh-bots-project-memory-pick'])[0];
  assert.deepEqual(findAll(pick, (n) => n.type === 'option').map((o) => collect(o).join('')), ['OPC · One-person company (1)', 'WEB · Website']);
  assert.match(text, /Pricing is in USD only/);
  assert.match(text, /Global shared notes/);
  const notes = findAll(v.tree, (n) => n.props['data-dsh-bots-notes'] === 'pjopc00001')[0];
  findAll(notes, (n) => n.props['data-dsh-bots-note-input'])[0].props.onChange({ target: { value: 'Launch is on 12/1.' } });
  await v.rerender(1);
  const notes2 = findAll(v.tree, (n) => n.props['data-dsh-bots-notes'] === 'pjopc00001')[0];
  findAll(notes2, (n) => n.props['data-dsh-bots-note-until'])[0].props.onChange({ target: { value: '2026-12-01' } });
  await v.rerender(1);
  findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-notes'] === 'pjopc00001')[0], (n) => n.props['data-dsh-bots-note-add'])[0].props.onClick();
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/memory/put')).body, { scope: 'pjopc00001', note: { text: 'Launch is on 12/1.', kind: 'fact', until: '2026-12-01' } });
  assert.match(text, /The company is called Acme/);
  assert.match(text, /2026-11-15/);
  assert.match(text, /Last consolidated/);
  assert.match(text, /every day at 03:00/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-dream'])[0].props.onClick();
  await v.rerender();
  assert.ok(v.posts.some((p) => p.path.endsWith('/memory/dream')));
  v.hooks.runCleanups();
});

test('squad memory edits the selected template or custom team and isolates drafts and late reads', async () => {
  const v = await openView('data-dsh-bots-memory-entry');
  const picker = () => findAll(v.tree, (n) => n.props['data-dsh-bots-squad-memory-pick'])[0];
  const editor = (scope) => findAll(v.tree, (n) => n.props['data-dsh-bots-notes'] === scope)[0];
  const input = (scope) => findAll(editor(scope), (n) => n.props['data-dsh-bots-note-input'])[0];
  const change = (node, value) => node.props.onChange({ target: { value } });
  const dev = 'squad:dev';
  const supply = 'squad:supply';
  assert.deepEqual(findAll(picker(), (n) => n.type === 'option').map((n) => collect(n).join('')), ['Software squad (1)', 'Supply chain']);
  change(input('team'), 'A global draft');
  change(input(dev), 'A development draft');
  findAll(editor(dev), (n) => n.type === 'span' && n.children.includes(DEV_NOTE.text))[0].props.onClick();
  await v.rerender(1);
  change(findAll(editor(dev), (n) => n.type === 'input' && n.props.value === DEV_NOTE.text)[0], 'Review before release.');
  await v.rerender(1);
  click(editor(dev), 'data-dsh-bots-note-save', DEV_NOTE.id);
  await v.rerender();

  // Leave the reload after pinning pending until the custom team has its own draft.
  const fetch = globalThis.fetch;
  let finishRead;
  globalThis.fetch = (url, init) => String(url).endsWith(`bot=${encodeURIComponent(dev)}`)
    ? new Promise((resolve) => { finishRead = () => resolve(fetch(url, init)); })
    : fetch(url, init);
  click(editor(dev), 'data-dsh-bots-note-pin', DEV_NOTE.id);
  await flush();
  assert.ok(finishRead);
  change(picker(), 'supply');
  await v.rerender();
  assert.equal(input(supply).props.value, '');
  assert.equal(input('team').props.value, 'A global draft');
  assert.equal(editor(dev), undefined);
  change(input(supply), 'Check shipping times.');
  finishRead();
  globalThis.fetch = fetch;
  await v.rerender();
  assert.equal(input(supply).props.value, 'Check shipping times.');
  assert.doesNotMatch(collect(editor(supply)).join(' '), /Ask a teammate/);
  // An add that finishes after switching back must not clear the next editor's input.
  let finishAdd;
  globalThis.fetch = (url, init) => String(url).endsWith('/memory/put')
    ? new Promise((resolve) => { finishAdd = () => resolve(fetch(url, init)); })
    : fetch(url, init);
  click(editor(supply), 'data-dsh-bots-note-add');
  change(picker(), 'dev');
  await v.rerender();
  assert.equal(input(dev).props.value, '');
  change(input(dev), 'A new development draft');
  finishAdd();
  globalThis.fetch = fetch;
  await v.rerender();
  assert.equal(input(dev).props.value, 'A new development draft');
  assert.match(collect(v.tree).join(' '), /Supply chain · Note saved/);
  click(editor(dev), 'data-dsh-bots-note-delete', DEV_NOTE.id);
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.includes('/memory/')).map((p) => p.body), [
    { scope: dev, note: { id: DEV_NOTE.id, text: 'Review before release.', until: '' } },
    { scope: dev, note: { id: DEV_NOTE.id, pinned: true } },
    { scope: supply, note: { text: 'Check shipping times.', kind: 'fact' } },
    { scope: dev, id: DEV_NOTE.id },
  ]);
});

test('team memory without squads still shows global and project notes', async () => {
  const squads = TEAM_MEMORY.squads;
  try {
    delete TEAM_MEMORY.squads;
    const v = await openView('data-dsh-bots-memory-entry');
    assert.match(collect(v.tree).join(' '), /Hire a team or create one/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-squad-memory-pick']).length, 0);
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-notes']).map((n) => n.props['data-dsh-bots-notes']), ['team', PROJECT_MEMORY.scope]);
  } finally {
    TEAM_MEMORY.squads = squads;
  }
});

test('settings: topics and memory controls save as one patch', async () => {
  const v = await openView('data-dsh-bots-settings');
  const text = collect(v.tree).join(' ');
  assert.match(text, /Bots settings/);
  assert.match(text, /New topic after this many quiet hours/);
  assert.match(text, /Model for memory work/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-setting'] === 'idleHours')[0].props.onChange({ target: { value: '3' } });
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-settings-save'])[0].props.onClick();
  await v.rerender();
  const post = v.posts.find((p) => p.path.endsWith('/settings'));
  assert.deepEqual(post.body.patch.topics, { idleHours: 3, maxContextK: 128 });
  assert.equal(post.body.patch.memory.dreamTime, '03:00');
  v.hooks.runCleanups();
});

test('chat: a topic divider and a new-topic button; the profile groups models and offers model sources', async () => {
  MESSAGES.push({ id: 'm4', from: 'system', to: 'bot-a', text: 'context', at: Date.now(), kind: 'topic' });
  BOTS[0].topic = { startedAt: Date.now() - 60_000, tasks: 2, context: 12_000 };
  try {
    const v = await openTab('chat', 'bot-a');
    let text = collect(v.tree).join(' ');
    assert.match(text, /New topic · the conversation grew large/);
    // The thread keeps itself at the bottom: it follows its own scrolling and holds what it observes.
    const [box] = findAll(v.tree, (n) => n.props['data-dsh-bots-thread'] === 'bot-a');
    assert.equal(typeof box.props.onScroll, 'function');
    assert.ok(box.props.ref && box.children[0].props.ref, 'the box and its content are both referenced');
    assert.match(text, /This topic: 12K context · runs: 2/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-new-topic'] === 'chat')[0].props.disabled, true, 'not while the bot is running');
    const p = await openTab('profile', 'bot-b');
    text = collect(p.tree).join(' ');
    assert.match(text, /Model sources/);
    findAll(p.tree, (n) => n.props['data-dsh-bots-model-sources'])[0].props.onClick();
    await p.rerender();
    text = collect(p.tree).join(' ');
    assert.match(text, /Your endpoints/);
    assert.match(text, /Local/);
    assert.match(text, /Codex CLI · ChatGPT/);
    assert.match(text, /k@example\.com · pro/);
    // Claude Code is one card, among the agents: its login is not also listed as one that is not lent.
    assert.equal(findAll(p.tree, (n) => n.props['data-dsh-bots-login'] === 'claude-code').length, 0);
    assert.equal(findAll(p.tree, (n) => n.props['data-dsh-bots-agent'] === 'claude-code').length, 1);
    // Agent programs on this computer: the installed one can be turned on, the other says what is missing.
    assert.match(text, /Agents on this computer/);
    assert.match(text, /Claude Code itself runs the bot/);
    assert.match(text, /Not installed: no “agy” command was found/);
    assert.equal(findAll(p.tree, (n) => n.props['data-dsh-bots-agent-connect'] === 'antigravity').length, 0);
    findAll(p.tree, (n) => n.props['data-dsh-bots-agent-connect'] === 'claude-code')[0].props.onClick();
    assert.deepEqual(p.posts.find((x) => x.path.endsWith('/models/cli/connect')).body, { id: 'claude-code' });
    findAll(p.tree, (n) => n.props['data-dsh-bots-login-connect'] === 'codex')[0].props.onClick();
    findAll(p.tree, (n) => n.props['data-dsh-bots-add-endpoint'])[0].props.onClick();
    await p.rerender();
    assert.equal(findAll(p.tree, (n) => n.props['data-dsh-bots-endpoint-form'] === 'new').length, 1);
    assert.deepEqual(p.posts.find((x) => x.path.endsWith('/models/login/connect')).body, { id: 'codex' });
    p.hooks.runCleanups();
    v.hooks.runCleanups();
  } finally {
    MESSAGES.pop();
    delete BOTS[0].topic;
  }
});

test('the model picker groups by provider and shows the thinking levels of the chosen model', async () => {
  const saved = CATALOG.models;
  CATALOG.models = [
    { provider: 'p', model: 'm', label: 'P · M', group: 'P', name: 'M', efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'high', context: 1_000_000 },
    { provider: 'bots-local', model: 'qwen', label: 'Local · qwen', group: 'Local', name: 'qwen', source: 'custom' },
  ];
  CATALOG.defaultModel = { provider: 'p', model: 'm' };
  try {
    const v = await openTab('profile', 'bot-b');
    const groupsOf = (attr) => findAll(findAll(v.tree, (n) => n.props[attr])[0], (n) => n.type === 'optgroup').map((n) => n.props.label);
    assert.deepEqual(groupsOf('data-dsh-bots-model'), ['P', 'Local · your endpoint']);
    const text = collect(v.tree).join(' ');
    assert.match(text, /Harness default \(m\)/);
    assert.match(text, /P · context window 1\.0M tokens/);
    const effort = findAll(v.tree, (n) => n.props['data-dsh-bots-effort'])[0];
    assert.ok(effort);
    effort.props.onChange({ target: { value: 'low' } });
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-save'])[0].props.onClick();
    await v.rerender();
    assert.deepEqual(v.posts.find((x) => x.path.endsWith('/save')).body.bot.model, { provider: 'p', model: 'm', reasoningEffort: 'low' });
    v.hooks.runCleanups();
  } finally {
    CATALOG.models = saved;
    delete CATALOG.defaultModel;
  }
});

// --- tasks, the dispatcher's mode, the router notice ------------------------------------------

/** Run `fn` with extra fields on the shared fixtures, put back afterwards. */
async function withTaskState(patch, fn) {
  const saved = { state: { ...STATE }, bots: BOTS.map((b) => ({ tickets: b.tickets, tools: b.tools })) };
  Object.assign(STATE, patch.state ?? {});
  (patch.bots ?? []).forEach((p, i) => p && Object.assign(BOTS[i], p));
  try {
    await fn();
  } finally {
    for (const k of Object.keys(STATE)) if (!(k in saved.state)) delete STATE[k];
    Object.assign(STATE, saved.state);
    BOTS.forEach((b, i) => {
      if (saved.bots[i].tickets === undefined) delete b.tickets;
      else b.tickets = saved.bots[i].tickets;
      b.tools = saved.bots[i].tools;
    });
  }
}
const ATTENTION = TICKETS.filter((r) => ['question', 'failed', 'stalled'].includes(r.stage));
const TASK_COUNTS = { bots: [null, { tickets: { working: 1, question: 1, stalled: 0, queued: 0 } }, { tickets: { working: 0, question: 0, stalled: 1, queued: 1 } }] };
const click = (tree, attr, value = true) => {
  const [node] = findAll(tree, (n) => (value === true ? Boolean(n.props[attr]) : n.props[attr] === value));
  assert.ok(node, `${attr}=${value}`);
  node.props.onClick?.({ stopPropagation() {} });
};
const confirmButton = (tree) => findAll(tree, (n) => n.type === 'button' && n.props.className === 'dshb-btn dshb-btn-primary dshb-btn-danger')[0];

test('a task that waits for a time says when it looks again: in the list of tasks and on its card on the board', async (t) => {
  const at = Date.now() + 30 * 60_000;
  const i = NEEDS.findIndex((r) => r.id === 'nworking1');
  const row = NEEDS[i];
  const task = TICKETS.find((r) => r.id === 'tworking1');
  t.after(() => {
    NEEDS[i] = row;
    delete task.waitsUntil;
  });
  NEEDS[i] = { ...row, waitsUntil: at };
  task.waitsUntil = at;
  const board = await openView('data-dsh-bots-needs-entry');
  const marks = findAll(board.tree, (n) => n.props['data-dsh-bots-need-waits'] !== undefined);
  assert.equal(marks.length, 1);
  assert.match(collect(marks[0]).join(''), /^Waiting, looks again around \S/);
  click(board.tree, 'data-dsh-bots-need', 'nworking1');
  await board.rerender();
  const page = findAll(board.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'nworking1')[0];
  assert.equal(findAll(page, (n) => n.props['data-dsh-bots-need-waits'] !== undefined).length, 1, 'and on the card’s page');
  board.hooks.runCleanups();
  const list = await openView('data-dsh-bots-tasks-entry');
  const chip = findAll(list.tree, (n) => n.props['data-dsh-bots-task-waits'] === 'tworking1');
  assert.equal(chip.length, 1);
  assert.match(collect(chip[0]).join(''), /^Waiting, looks again around \S/);
  list.hooks.runCleanups();
});

test('tasks: one whose trouble the bot that asked deals with is in progress, and says so (#68)', async () => {
  const rows = [ticketRow('ttriage01', 'bot-b', 'failed', 'Deploy the site', { triage: true })];
  await withTaskState({ state: { attention: rows } }, async () => {
    const v = await openView('data-dsh-bots-tasks-entry');
    const inGroup = (id) => findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-task-group'] === id)[0], (n) => n.props['data-dsh-bots-task'] === 'ttriage01').length;
    assert.deepEqual([inGroup('needs'), inGroup('progress')], [0, 1]);
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-task-triage'] === 'ttriage01')[0]).join(''), /Bot on it/);
  });
});

test('tasks: one that failed for a request that is over is listed with the finished ones, as failed (#78)', async () => {
  const rows = [ticketRow('tmoot0001', 'bot-b', 'failed', 'Deploy the site', { moot: true, updatedAt: Date.now() })];
  TICKETS.push(...rows);
  try {
    const v = await openView('data-dsh-bots-tasks-entry');
    const inGroup = (id) => findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-task-group'] === id)[0], (n) => n.props['data-dsh-bots-task'] === 'tmoot0001');
    assert.deepEqual([inGroup('needs').length, inGroup('progress').length, inGroup('done').length], [0, 0, 1]);
    assert.match(collect(inGroup('done')[0]).join(' '), /Failed/);
  } finally {
    TICKETS.splice(TICKETS.length - rows.length);
  }
});

test('tasks: the rail badge counts what needs you; the view groups needs you, in progress and recently done', async () => {
  await withTaskState({ state: { attention: ATTENTION }, ...TASK_COUNTS }, async () => {
    const v = await openView('data-dsh-bots-tasks-entry');
    const [badge] = findAll(v.tree, (n) => n.props['data-dsh-bots-tasks-badge'] !== undefined);
    assert.equal(badge.props['data-dsh-bots-tasks-badge'], 3);
    assert.equal(collect(badge).join(''), '3');
    assert.equal(badge.props['aria-label'], '3 need you');
    const groups = findAll(v.tree, (n) => n.props['data-dsh-bots-task-group']).map((n) => [n.props['data-dsh-bots-task-group'], findAll(n, (x) => x.props['data-dsh-bots-task']).map((x) => x.props['data-dsh-bots-task'])]);
    assert.deepEqual(groups, [
      ['needs', ['tquestion', 'tfailed01', 'tstalled1']],
      ['progress', ['tqueued01', 'tworking1']],
      ['done', ['tdone0001', 'tstopped1']],
    ]);
    const row = findAll(v.tree, (n) => n.props['data-dsh-bots-task'] === 'tquestion')[0];
    const text = collect(row).join(' ');
    assert.match(text, /Which logo do you prefer\?/);
    assert.match(text, /Needs your answer/);
    assert.match(text, /Bob/);
    assert.match(text, /asked by Ada/);
    assert.match(text, /Telegram/);
    assert.match(text, /2 min ago/);
    assert.match(text, /Blue or green\?/);
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-task'] === 'tstalled1')[0]).join(' '), /asked by you .*Panel/);
    // Filtering by bot asks the Host for that bot's tasks.
    const fetched = [];
    const inner = globalThis.fetch;
    globalThis.fetch = (url, init) => (fetched.push(String(url)), inner(url, init));
    findAll(v.tree, (n) => n.props['data-dsh-bots-tasks-bot'])[0].props.onChange({ target: { value: 'bot-c' } });
    await v.rerender();
    assert.ok(fetched.includes('/__dsh_bots/tickets?limit=200&bot=bot-c'), fetched.join(', '));
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-task']).map((n) => n.props['data-dsh-bots-task']), ['tstalled1', 'tqueued01', 'tstopped1']);
    v.hooks.runCleanups();
  });
  // No tasks at all: one empty state; per-section words when only some are empty.
  const saved = TICKETS.splice(0);
  try {
    const v = await openView('data-dsh-bots-tasks-entry');
    const text = collect(v.tree).join(' ');
    assert.match(text, /No tasks yet/);
    assert.match(text, /hands work to a teammate/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-tasks-badge'] !== undefined).length, 0);
    // The rail's tile says it in its tooltip (0.16.1).
    assert.match(findAll(v.tree, (n) => n.props['data-dsh-bots-tasks-entry'])[0].props.title, /Work handed to your bots/);
    v.hooks.runCleanups();
    TICKETS.push(saved.find((r) => r.id === 'tdone0001'));
    const w = await openView('data-dsh-bots-tasks-entry');
    const words = collect(w.tree).join(' ');
    assert.match(words, /Nothing needs you right now\./);
    assert.match(words, /Nothing is in progress\./);
    assert.match(words, /Weekly numbers/);
    w.hooks.runCleanups();
  } finally {
    TICKETS.splice(0, TICKETS.length, ...saved);
  }
});

test('tasks: where a task came from is said in the reader\'s language, and a stand-in for a name is left out (0.29)', async () => {
  const saved = { origin: TICKET_DETAIL.tquestion.origin, threads: TICKET_DETAIL.tquestion.threads };
  const from = async (origin) => {
    Object.assign(TICKET_DETAIL.tquestion, { origin, threads: [{ key: origin.threadKey, kind: origin.via, label: origin.label }] });
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext();
    exports.apply(ctx);
    Object.assign(seen.locale.dict.en, seen.locale.dict.zh);
    mockFetch();
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    let tree = await renderSettled(panel, {}, hooks);
    for (const [attr, value] of [['data-dsh-bots-tasks-entry'], ['data-dsh-bots-task', 'tquestion']]) {
      click(tree, attr, value);
      for (let i = 0; i < 4; i += 1) {
        hooks.rewind();
        tree = panel({});
        await flush();
      }
    }
    hooks.runCleanups();
    return collect(findAll(tree, (n) => n.props['data-dsh-bots-ticket-fact'] === 'from')[0]).join(' ');
  };
  try {
    assert.match(await from({ threadKey: 'feishu:a/b:oc_1', via: 'feishu', who: 'Kada', label: 'Feishu · Kada' }), /^来源 飞书 · Kada$/);
    assert.match(await from({ threadKey: 'feishu:a/b:oc_1', via: 'feishu', who: 'user bcb1ef', label: 'Feishu · user bcb1ef' }), /^来源 飞书$/);
    assert.match(await from({ threadKey: 'feishu:a/b:oc_2:om_1', via: 'feishu', who: 'Kada', label: 'Feishu · Launch · thread' }), /^来源 飞书 · Launch · 讨论串 .*Kada$/);
  } finally {
    Object.assign(TICKET_DETAIL.tquestion, saved);
  }
});

test('tasks: the detail shows who, where from, the reports and usage; each action posts to its route', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const posts = mockFetch();
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const rerender = async (n = 3) => {
    for (let i = 0; i < n; i += 1) {
      hooks.rewind();
      tree = panel({});
      await flush();
    }
    hooks.rewind();
    tree = panel({});
    return tree;
  };
  click(tree, 'data-dsh-bots-tasks-entry');
  await rerender();
  click(tree, 'data-dsh-bots-task', 'tquestion');
  await rerender();
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-ticket'] === 'tquestion').length, 1);
  let text = collect(tree).join(' ');
  assert.match(text, /Which logo do you prefer\?/);
  assert.match(text, /Needs your answer/);
  const fact = (name) => collect(findAll(tree, (n) => n.props['data-dsh-bots-ticket-fact'] === name)[0]).join(' ');
  assert.match(fact('bot'), /Bob/);
  assert.equal(fact('branch'), 'Branch OPC-1-tquestion');
  assert.match(fact('requester'), /Ada/);
  assert.match(fact('from'), /Telegram · Kada/);
  assert.doesNotMatch(fact('from'), /Kada .*Kada/, 'who is not repeated when the label has it');
  assert.match(text, /Draw two logo options/);
  // Reports newest first, rendered like bot replies (Markdown).
  assert.deepEqual(findAll(tree, (n) => n.props['data-dsh-bots-report-item']).map((n) => n.props['data-dsh-bots-report-item']), ['question', 'progress']);
  // The question that waits is above the message box too.
  assert.ok(findAll(tree, (n) => n.type === 'strong' && collect(n).join('') === 'Blue').length === 2);
  // Usage: the Host's totals, and the number of runs.
  const tile = (attr) => collect(findAll(tree, (n) => n.props['data-dsh-bots-tile'] === attr)[0]).join(' ');
  assert.match(tile('ticket-tokens'), /Tokens 16K/);
  assert.match(tile('ticket-cost'), /\$0\.030/);
  assert.match(tile('ticket-runs'), /Runs 2/);
  // The parent shows as a card with its title; the sub-tasks open from the header, listed as a request's tasks are.
  assert.match(collect(findAll(tree, (n) => n.props['data-dsh-bots-ticket-parent'] === 'tworking1')[0]).join(' '), /Fix the login bug/);
  const subtasks = () => findAll(tree, (n) => n.props['data-dsh-bots-ticket-tasks-popover'] === 'tquestion')[0];
  assert.equal(subtasks(), undefined, 'not measured: closed, as on a narrow page');
  assert.match(collect(findAll(tree, (n) => n.props['data-dsh-bots-ticket-tasks-toggle'] === 'tquestion')[0]).join(' '), /Sub-tasks 1/);
  click(tree, 'data-dsh-bots-ticket-tasks-toggle', 'tquestion');
  await rerender();
  assert.match(collect(subtasks()).join(' '), /Sub-tasks \(1\) .*Translate the docs .*Queued/);
  click(tree, 'data-dsh-bots-ticket-tasks-close', 'tquestion');
  await rerender();
  assert.equal(subtasks(), undefined);
  // A question asks for an answer; no Retry for an open question.
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-ticket-composer'])[0].props.placeholder, 'Answer Bob…');
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-ticket-retry']).length, 0);

  // Open conversation: the task's own Harness session.
  click(tree, 'data-dsh-bots-ticket-open', 'tquestion');
  assert.deepEqual(seen.opened, ['ticket-tquestion']);

  // Stop and Close ask first, then post.
  click(tree, 'data-dsh-bots-ticket-stop', 'tquestion');
  await rerender(1);
  assert.match(collect(tree).join(' '), /Stop “Which logo do you prefer\?”\?/);
  assert.equal(posts.length, 0, 'nothing posted before confirming');
  confirmButton(tree).props.onClick();
  await rerender();
  assert.ok(posts.some((p) => p.path === '/__dsh_bots/tickets/tquestion/stop'));
  assert.match(collect(tree).join(' '), /Task stopped\./);
  click(tree, 'data-dsh-bots-ticket-close', 'tquestion');
  await rerender(1);
  assert.match(collect(tree).join(' '), /Mark “Which logo do you prefer\?” done\?/);
  confirmButton(tree).props.onClick();
  await rerender();
  assert.ok(posts.some((p) => p.path === '/__dsh_bots/tickets/tquestion/close'));

  // A message to the task: Enter sends it.
  const [box] = findAll(tree, (n) => n.props['data-dsh-bots-ticket-composer'] === 'tquestion');
  box.props.onChange({ target: { value: 'Blue, please' } });
  await rerender(1);
  let prevented = false;
  findAll(tree, (n) => n.props['data-dsh-bots-ticket-composer'] === 'tquestion')[0].props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => (prevented = true) });
  await rerender();
  assert.equal(prevented, true);
  assert.deepEqual(posts.find((p) => p.path === '/__dsh_bots/tickets/tquestion/message').body, { text: 'Blue, please', answers: TICKET_DETAIL.tquestion.reports[0].at });
  // A file is referenced from the folder the task works in: the picker asks for the task's files.
  const gets = [];
  const plain = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('/__dsh_bots/files?')) return plain(url, init);
    gets.push(String(url));
    return { ok: true, json: async () => ({ ok: true, root: '/Users/me/opc', files: ['docs/plan.md'], truncated: false }) };
  };
  click(tree, 'data-dsh-bots-file-button', 'ticket');
  await rerender();
  assert.deepEqual(gets, ['/__dsh_bots/files?ticket=tquestion&q=']);
  click(tree, 'data-dsh-bots-file-option', 'docs/plan.md');
  await rerender(1);
  click(tree, 'data-dsh-bots-ticket-send', 'tquestion');
  await rerender();
  assert.deepEqual(posts.filter((p) => p.path === '/__dsh_bots/tickets/tquestion/message').at(-1).body, { text: '', answers: TICKET_DETAIL.tquestion.reports[0].at, files: ['docs/plan.md'] });
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-file-ref']).length, 0, 'sent: the composer is clear');
  globalThis.fetch = plain;

  // Back to the list, then a failed task: its error, and Retry without asking.
  click(tree, 'data-dsh-bots-tasks-back');
  await rerender();
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-tasks']).length === 1);
  click(tree, 'data-dsh-bots-task', 'tfailed01');
  await rerender();
  text = collect(tree).join(' ');
  assert.match(text, /Connection refused \(3 tries\)\./);
  assert.equal(fact('from'), 'From The Bots panel', 'the panel in words of the page, not the Host');
  assert.doesNotMatch(text, /the user/);
  assert.match(text, /No model calls yet\./);
  assert.match(text, /No report yet\. Bob reports when it is done, stuck, or has a question\./);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-ticket-stop']).length, 0, 'a failed task that ended cannot be stopped');
  click(tree, 'data-dsh-bots-ticket-retry', 'tfailed01');
  await rerender();
  assert.ok(posts.some((p) => p.path === '/__dsh_bots/tickets/tfailed01/retry'));
  hooks.runCleanups();
});

test('tasks: a bot page lists its open tasks and links to all of them', async () => {
  await withTaskState(TASK_COUNTS, async () => {
    const v = await openTab('tasks', 'bot-b');
    const tab = findAll(v.tree, (n) => n.props['data-dsh-bots-tab'] === 'tasks')[0];
    assert.match(collect(tab).join(' '), /Tasks 2/);
    const [list] = findAll(v.tree, (n) => n.props['data-dsh-bots-bot-tasks'] === 'bot-b');
    const ids = findAll(list, (n) => n.props['data-dsh-bots-task']).map((n) => n.props['data-dsh-bots-task']);
    assert.deepEqual(ids, ['tquestion', 'tworking1', 'tfailed01', 'tdone0001']);
    assert.match(collect(list).join(' '), /What Bob is working on/);
    findAll(v.tree, (n) => n.props['data-dsh-bots-bot-tasks-all'] === 'bot-b')[0].props.onClick();
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-tasks-bot'])[0].props.value, 'bot-b');
    // A row opens its task.
    click(v.tree, 'data-dsh-bots-task', 'tworking1');
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tworking1').length, 1);
    v.hooks.runCleanups();
  });
});

test('requests: the rail counts what waits for you; the board groups the person\'s requests and keeps dropped ones folded', async () => {
  await withTaskState({ state: { needs: { waiting: 1, working: 1 } } }, async () => {
    const v = await openView('data-dsh-bots-needs-entry');
    const entry = findAll(v.tree, (n) => n.props['data-dsh-bots-needs-entry'])[0];
    // A one-line tile: its name and the red count; the words are its tooltip (0.16.1).
    assert.equal(entry.props.title, 'Requests · 1 waiting for you · 1 in progress');
    assert.match(collect(entry).join(' '), /Requests .*1/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-needs-badge'] !== undefined)[0].props['data-dsh-bots-needs-badge'], 1);
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-needs']).length === 1, 'the board is shown');
    const groups = findAll(v.tree, (n) => n.props['data-dsh-bots-need-group']).map((n) => [n.props['data-dsh-bots-need-group'], findAll(n, (x) => x.props['data-dsh-bots-need']).map((x) => x.props['data-dsh-bots-need'])]);
    assert.deepEqual(groups, [
      ['todo', ['ntodo0001']],
      ['working', ['nworking1']],
      ['needs', ['nwaiting1']],
      ['done', ['ndone0001']],
      ['stopped', []],
    ]);
    const text = collect(v.tree).join(' ');
    assert.equal(collect(findAll(v.tree, (n) => n.props["data-dsh-bots-needs-week"])[0]).join(""), "This week: 4 requests · 1 done · 1 in progress · 1 waiting for you");
    const waiting = collect(findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'nwaiting1')[0]).join(' ');
    assert.match(waiting, /A logo for the launch/);
    assert.match(waiting, /Waiting for you/);
    assert.match(waiting, /Telegram · Kada/);
    assert.match(waiting, /Blue or green\?/);
    const working = collect(findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'nworking1')[0]).join(' ');
    assert.match(working, /1\/3 done/);
    assert.match(working, /^OPC-1 1\/3 done Q3 competitor pricing table/, 'a card leads with its reference');
    assert.match(findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'nworking1')[0], (n) => n.props['data-dsh-bots-need-bots'] === 2)[0].props.title, /^Bob、/);
    assert.match(working, /1 of its tasks did not get done/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-stalled'] !== undefined).length, 0, 'nothing stuck here');
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'ndone0001')[0]).join(' '), /delivered 1 h ago/);
    // Dropped ones fold away until asked for.
    click(v.tree, 'data-dsh-bots-needs-stopped');
    await v.rerender(1);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'nstopped1').length, 1);
    // The tasks stay one click away.
    click(v.tree, 'data-dsh-bots-needs-tasks');
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-tasks']).length, 1);
    v.hooks.runCleanups();
  });
});

test('requests: one request shows your words, the question waiting for you, what was delivered and its tasks; rename and drop post to their routes', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  click(v.tree, 'data-dsh-bots-need', 'nwaiting1');
  await v.rerender();
  const detail = () => findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'nwaiting1')[0];
  assert.ok(detail());
  const text = collect(detail()).join(' ');
  assert.match(text, /A logo for the launch/);
  assert.match(text, /Titled with your own words/);
  assert.match(text, /What you said .*Make us a logo .*Something calm, please/);
  assert.match(text, /Bob asks:/);
  assert.match(text, /Nothing delivered yet\./);
  // Tasks behind it open in a floating popover anchored to the header.
  assert.equal(findAll(detail(), (n) => n.props['data-dsh-bots-need-tasks-popover'] === 'nwaiting1').length, 0);
  click(v.tree, 'data-dsh-bots-need-tasks-toggle', 'nwaiting1');
  await v.rerender(1);
  const tasksPop = findAll(detail(), (n) => n.props['data-dsh-bots-need-tasks-popover'] === 'nwaiting1')[0];
  assert.ok(tasksPop);
  assert.match(collect(tasksPop).join(' '), /The tasks behind it \(1\)/);
  assert.equal(findAll(tasksPop, (n) => n.props['data-dsh-bots-task'] === 'tquestion').length, 1);
  click(v.tree, 'data-dsh-bots-need-tasks-close', 'nwaiting1');
  await v.rerender(1);
  assert.equal(findAll(detail(), (n) => n.props['data-dsh-bots-need-tasks-popover'] === 'nwaiting1').length, 0);
  // Rename: an input, then the route.
  click(v.tree, 'data-dsh-bots-need-rename', 'nwaiting1');
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-need-title-input'])[0].props.onChange({ target: { value: 'Launch logo, calm colours' } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-need-title-save');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/nwaiting1/rename')).body, { title: 'Launch logo, calm colours' });
  // Drop: confirmed first.
  click(v.tree, 'data-dsh-bots-need-drop', 'nwaiting1');
  await v.rerender(1);
  assert.match(collect(v.tree).join(' '), /Drop “A logo for the launch”\?/);
  confirmButton(v.tree).props.onClick();
  await v.rerender();
  assert.ok(v.posts.some((p) => p.path.endsWith('/needs/nwaiting1/drop')));
  // Answer: to the task that asks, in the Tasks view.
  click(v.tree, 'data-dsh-bots-need-answer', 'tquestion');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tquestion').length, 1);
  v.hooks.runCleanups();
  // A delivered one shows the result.
  const w = await openView('data-dsh-bots-needs-entry');
  click(w.tree, 'data-dsh-bots-need', 'ndone0001');
  await w.rerender();
  assert.match(collect(w.tree).join(' '), /What was delivered .*Bob/);
  assert.equal(findAll(w.tree, (n) => n.props['data-dsh-bots-need-results'] === 1).length, 1);
  assert.equal(findAll(w.tree, (n) => n.props['data-dsh-bots-need-drop'] !== undefined).length, 0, 'nothing to drop once delivered');
  w.hooks.runCleanups();
});

test('requests and tasks: with room for it the list of tasks stands beside the page, open until closed; narrower, it floats (#69)', async (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  globalThis.ResizeObserver = class {
    constructor(measure) { this.measure = measure; }
    observe(el) {
      el.resize = (width) => this.measure([{ contentRect: { width } }]);
      el.resize(el.width);
    }
    disconnect() {}
  };
  t.after(() => old ? Object.defineProperty(globalThis, 'ResizeObserver', old) : delete globalThis.ResizeObserver);
  for (const [entry, row, kind, id, task] of [
    ['data-dsh-bots-needs-entry', 'data-dsh-bots-need', 'need', 'nwaiting1', 'tquestion'],
    ['data-dsh-bots-tasks-entry', 'data-dsh-bots-task', 'ticket', 'tquestion', 'tqueued01'],
  ]) {
    const v = await openView(entry);
    click(v.tree, row, id);
    await v.rerender();
    const shown = (how) => findAll(v.tree, (n) => n.props[`data-dsh-bots-${kind}-tasks-${how}`] === id)[0];
    const toggle = async () => (click(v.tree, `data-dsh-bots-${kind}-tasks-toggle`, id), v.rerender());
    const page = { width: 1200 };
    const resize = async (width) => (page.resize(width), v.rerender());
    findAll(v.tree, (n) => n.props.className === 'dshb-taskwrap')[0].props.ref(page);
    await v.rerender();
    // Wide: open from the start, beside the page, with the same rows as anywhere else.
    assert.ok(shown('dock'), kind);
    assert.equal(shown('popover'), undefined);
    assert.equal(findAll(shown('dock'), (n) => n.props['data-dsh-bots-task'] === task).length, 1);
    assert.equal(shown('toggle').props['aria-expanded'], 'true');
    // Closed by the person: it stays closed as the page is read again.
    click(v.tree, `data-dsh-bots-${kind}-tasks-close`, id);
    await v.rerender(6);
    assert.equal(shown('dock'), undefined);
    await toggle();
    assert.ok(shown('dock'));
    // Too narrow for both (a pane opened, a smaller window): away, and the button floats it over the page.
    await resize(700);
    assert.equal(shown('dock'), undefined);
    assert.equal(shown('popover'), undefined);
    await toggle();
    assert.ok(shown('popover'));
    // Room again: back beside the page; the floating one is not left behind.
    await resize(1200);
    assert.ok(shown('dock'));
    await resize(700);
    assert.equal(shown('popover'), undefined);
    v.hooks.runCleanups();
  }
});

/** A `localStorage` for one test; `broken` throws on every use, as a browser that blocks it does. */
function withStorage(t, { broken = false } = {}) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const kept = new Map();
  const use = (fn) => (...args) => {
    if (broken) throw new Error('blocked');
    return fn(...args);
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: use((k) => kept.get(k) ?? null), setItem: use((k, v) => void kept.set(k, String(v))), removeItem: use((k) => void kept.delete(k)) } });
  t.after(() => (old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage));
  return kept;
}

test('drafts: what was typed is there after a reload, each chat with its own, and gone once sent', async (t) => {
  const kept = withStorage(t);
  const box = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props;
  const type = async (v, text) => {
    box(v).onChange({ target: { value: text, selectionStart: text.length, selectionEnd: text.length }, nativeEvent: {} });
    await v.rerender(1);
  };
  const first = await openTab('chat', 'bot-a');
  await type(first, 'Half a thought');
  first.hooks.runCleanups();
  assert.equal(JSON.parse(kept.get('dsh-bots:draft:chat:bot-a')).text, 'Half a thought');
  const other = await openTab('chat', 'bot-b');
  assert.equal(box(other).value, '');
  other.hooks.runCleanups();
  const back = await openTab('chat', 'bot-a');
  assert.equal(box(back).value, 'Half a thought');
  box(back).onKeyDown({ key: 'Enter', preventDefault() {} });
  assert.equal(kept.has('dsh-bots:draft:chat:bot-a'), false, 'gone at once, not at the next render');
  await back.rerender(1);
  assert.equal(box(back).value, '');
  back.hooks.runCleanups();
});

test('drafts: a browser that keeps nothing still lets one type', async (t) => {
  withStorage(t, { broken: true });
  const v = await openTab('chat', 'bot-a');
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props;
  box().onChange({ target: { value: 'Hi', selectionStart: 2, selectionEnd: 2 }, nativeEvent: {} });
  await v.rerender(1);
  assert.equal(box().value, 'Hi');
  v.hooks.runCleanups();
});

test('desktop notifications: only when switched on and Harness is in the background; a click opens what it is about', async (t) => {
  const kept = withStorage(t);
  const shown = [];
  class FakeNotification {
    static permission = 'granted';
    constructor(title, options) {
      shown.push(Object.assign(this, { title, ...options }));
    }
    close() {}
  }
  const doc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  let focused = false;
  globalThis.Notification = FakeNotification;
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible', hasFocus: () => focused } });
  t.after(() => {
    delete globalThis.Notification;
    if (doc) Object.defineProperty(globalThis, 'document', doc);
    else delete globalThis.document;
  });
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  mockFetch();
  const base = globalThis.fetch;
  const news = [];
  const asked = [];
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('/notices?')) return base(url, init);
    const q = new URL(url, 'http://x').searchParams;
    asked.push(q.get('run'));
    return { ok: true, json: async () => ({ ok: true, run: 'r1', seq: news.length, items: q.get('run') === 'r1' ? news.slice(Number(q.get('since'))) : [] }) };
  };
  const add = (title, to) => news.push({ seq: news.length + 1, en: { title, body: 'b' }, zh: { title, body: 'b' }, ...to });
  t.mock.timers.enable({ apis: ['setInterval'] });
  const tick = async () => {
    t.mock.timers.tick(5_000);
    await flush();
  };
  exports.apply(ctx);
  await tick();
  assert.deepEqual(asked, [], 'off: nothing is asked for');
  add('Old', { kind: 'message', bot: 'bot-a' });
  kept.set('dsh-bots:desktop-notifications', '1');
  await tick();
  assert.equal(shown.length, 0, 'what came before it was on is not told');
  add('Ada needs your approval', { kind: 'ask', bot: 'bot-a', task: 'tworking1' });
  await tick();
  assert.deepEqual(shown.map((n) => [n.title, n.body]), [['Ada needs your approval', 'b']]);
  shown[0].onclick();
  assert.deepEqual(seen.selected, ['bots']);
  focused = true;
  add('Seen on screen', { kind: 'message', bot: 'bot-a' });
  await tick();
  focused = false;
  await tick();
  assert.equal(shown.length, 1, 'on screen when it came: not told then, nor later');
  kept.set('dsh-bots:desktop-notifications', '0');
  await tick();
  add('While off', { kind: 'message', bot: 'bot-a' });
  kept.set('dsh-bots:desktop-notifications', '1');
  await tick();
  assert.equal(shown.length, 1);
  hooks.runCleanups();
});

test('bots as a file: choose, save, and look at a file before anything is made', async (t) => {
  const saved = [];
  const old = { doc: Object.getOwnPropertyDescriptor(globalThis, 'document'), make: URL.createObjectURL, drop: URL.revokeObjectURL };
  URL.createObjectURL = (blob) => (saved.push(blob), 'blob:x');
  URL.revokeObjectURL = () => {};
  const link = { click() {}, remove() {} };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => link, body: { appendChild() {} }, visibilityState: 'visible', hasFocus: () => true } });
  t.after(() => {
    URL.createObjectURL = old.make;
    URL.revokeObjectURL = old.drop;
    if (old.doc) Object.defineProperty(globalThis, 'document', old.doc);
    else delete globalThis.document;
  });
  const v = await openTab('chat', 'bot-b');
  const base = globalThis.fetch;
  const sent = [];
  const answers = {
    export: { ok: true, removed: 2, left: [], file: { format: 'dsh-bots', version: 1, bots: [] } },
    preview: { ok: true, bots: [{ name: 'Ada', handle: 'ada-2', was: 'ada', avatar: { kind: 'initials', color: '#112233' }, bio: '', persona: 'P', team: 'Studio', skills: [{ name: 'x', missing: true }], schedules: [{ title: 'Morning' }], notes: 1, apps: ['Mail'] }, { name: 'Bo', handle: 'bo-9', avatar: {}, bio: '', persona: '', team: '', skills: [], schedules: [], notes: 0, apps: [] }] },
    import: { ok: true, bots: [{ id: 'bot-b' }], schedules: 1, skipped: [{ bot: 'ada-2', kind: 'app', name: 'Mail' }] },
  };
  globalThis.fetch = async (url, init) => {
    const what = /\/bots\/(export|import)$/.exec(String(url))?.[1];
    if (!what) return base(url, init);
    const body = JSON.parse(init.body);
    sent.push([what, body]);
    return { ok: true, json: async () => answers[body.preview ? 'preview' : what] };
  };
  const by = (key) => findAll(v.tree, (n) => n.props?.[key] !== undefined);
  const textOf = (n) => collect(n).join('');
  const menu = async (label) => {
    by('data-dsh-bots-new')[0].props.onClick();
    await v.rerender(1);
    findAll(v.tree, (n) => typeof n.props?.onClick === 'function' && textOf(n) === label).at(-1).props.onClick({ stopPropagation() {} });
    await v.rerender(1);
  };
  await menu('Export bots');
  const n = by('data-dsh-bots-export-bot').length;
  assert.ok(n > 1);
  by('data-dsh-bots-export-all')[0].props.onClick();
  await v.rerender(1);
  assert.equal(by('data-dsh-bots-export-go')[0].props.disabled, true);
  const box = findAll(by('data-dsh-bots-export-bot')[1], (x) => x.props.type === 'checkbox')[0];
  box.props.onChange();
  await v.rerender(1);
  by('data-dsh-bots-export-go')[0].props.onClick();
  await v.rerender();
  assert.deepEqual([sent[0][0], sent[0][1].bots.length, sent[0][1].notes], ['export', 1, false]);
  assert.match(await saved[0].text(), /"format": "dsh-bots"/);
  assert.match(link.download, /\.dshbots\.json$/);

  await menu('Import bots');
  by('data-dsh-bots-import-file')[0].props.onChange({ target: { files: [{ text: async () => 'FILE' }] } });
  await v.rerender();
  assert.deepEqual(sent[1], ['import', { file: 'FILE', preview: true }]);
  const shown = textOf(by('data-dsh-bots-import-bot')[0]);
  for (const words of ['@ada-2', '@ada is taken here', 'Studio', 'x (not installed here)', 'Morning', 'Mail']) assert.ok(shown.includes(words), words);
  findAll(by('data-dsh-bots-import-bot')[1], (x) => x.props.type === 'checkbox')[0].props.onChange();
  await v.rerender(1);
  by('data-dsh-bots-import-go')[0].props.onClick();
  await v.rerender();
  assert.deepEqual(sent[2], ['import', { file: 'FILE', pick: [0] }]);
  assert.match(textOf(by('data-dsh-bots-import-skipped')[0]), /Connect the app Mail/);
  v.hooks.runCleanups();
});

/** A task as a request's page lists it, started `minutes` ago. */
const startedAgo = (id, minutes, extra = {}) => ({ ...TICKETS.find((r) => r.id === id), createdAt: Date.now() - minutes * MIN, ...extra });
/** The request `nworking1` with two tasks of its own and sub-tasks two levels down, one of them with a parent that is gone. */
function withSubtasks(t, subtasks = [
  startedAgo('tqueued01', 40, { parentId: 'tworking1' }),
  startedAgo('tfailed01', 30, { parentId: 'tgone0001' }),
  startedAgo('tstalled1', 20, { parentId: 'tqueued01' }),
]) {
  const old = NEED_DETAIL.nworking1;
  NEED_DETAIL.nworking1 = { tickets: [startedAgo('tworking1', 50), startedAgo('tdone0001', 10)], ...(subtasks ? { subtasks } : {}) };
  t.after(() => (old ? (NEED_DETAIL.nworking1 = old) : delete NEED_DETAIL.nworking1));
}
async function openNeedTasks(id) {
  const v = await openView('data-dsh-bots-needs-entry');
  click(v.tree, 'data-dsh-bots-need', id);
  await v.rerender();
  click(v.tree, 'data-dsh-bots-need-tasks-toggle', id);
  await v.rerender(1);
  // Not measured, as on a narrow page: the card floating over it.
  return { v, card: () => findAll(v.tree, (n) => n.props['data-dsh-bots-need-tasks-popover'] === id)[0] };
}

test('requests: the list of tasks shows every sub-task too, named with the task that handed it on (#80)', async (t) => {
  withStorage(t);
  withSubtasks(t);
  const { v, card } = await openNeedTasks('nworking1');
  assert.match(collect(card()).join(' '), /The tasks behind it \(5\)/);
  assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-need-tasks-toggle'] === 'nworking1')[0]).join(' '), /Tasks 5/);
  const rows = findAll(card(), (n) => n.props['data-dsh-bots-task']);
  assert.deepEqual(rows.map((n) => n.props['data-dsh-bots-task']), ['tstalled1', 'tfailed01', 'tqueued01', 'tworking1', 'tdone0001']);
  assert.deepEqual(
    rows.map((n) => findAll(n, (x) => x.props['data-dsh-bots-task-parent']).map((x) => collect(x).join(''))[0]),
    ['Sub-task of “Translate the docs”', undefined, 'Sub-task of “Fix the login bug”', undefined, undefined],
  );
  click(v.tree, 'data-dsh-bots-task', 'tstalled1');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tstalled1').length, 1);
  v.hooks.runCleanups();
});

/** The tree of tasks as nested ids: each node's own, then those under it. */
function treeOf(tree) {
  const branch = (ul) => ul.children.map((li) => [findAll(li.children[0], (n) => n.props['data-dsh-bots-task-node'])[0].props['data-dsh-bots-task-node'], ...li.children.slice(1).map(branch)]);
  return branch(tree.children.find((n) => n.type === 'ul'));
}

test('requests: the tasks also show as a tree of who handed what to whom, remembered in this browser; a node opens its task (#80)', async (t) => {
  const kept = withStorage(t);
  withSubtasks(t);
  let { v, card } = await openNeedTasks('nworking1');
  const active = () => findAll(card(), (n) => n.props['data-dsh-bots-tasks-view'] && n.props['aria-checked']).map((n) => n.props['data-dsh-bots-tasks-view']);
  assert.deepEqual(active(), ['list']);
  click(v.tree, 'data-dsh-bots-tasks-view', 'tree');
  await v.rerender(1);
  assert.deepEqual(active(), ['tree']);
  assert.equal(kept.get('dsh-bots:need-tasks-view'), 'tree');
  assert.equal(findAll(card(), (n) => n.props['data-dsh-bots-task']).length, 0, 'the tree in place of the list');
  // The request on top, each sub-task inside the task that handed it on, one whose parent is gone beside the request's own.
  const [tree] = findAll(card(), (n) => n.props['data-dsh-bots-task-tree'] === 'nworking1');
  assert.match(collect(tree).join(' '), /^OPC-1 · Q3 competitor pricing table .*Lines show who handed work to whom, not the order it runs in\.$/);
  assert.deepEqual(treeOf(tree), [['tfailed01'], ['tworking1', [['tqueued01', [['tstalled1']]]]], ['tdone0001']]);
  const node = findAll(tree, (n) => n.props['data-dsh-bots-task-node'] === 'tqueued01')[0];
  assert.match(collect(node).join(' '), /Translate the docs .*Queued/);
  // From the card floating over a narrow page, opening a task leaves for its page.
  node.props.onClick();
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tqueued01').length, 1);
  v.hooks.runCleanups();
  // The next request opens as it was left; the list is one click away again.
  ({ v, card } = await openNeedTasks('nwaiting1'));
  assert.deepEqual(active(), ['tree']);
  assert.equal(findAll(card(), (n) => n.props['data-dsh-bots-task-node']).length, 1, 'without sub-tasks: the request and its task');
  click(v.tree, 'data-dsh-bots-tasks-view', 'list');
  await v.rerender(1);
  assert.equal(kept.get('dsh-bots:need-tasks-view'), 'list');
  assert.equal(findAll(card(), (n) => n.props['data-dsh-bots-task'] === 'tquestion').length, 1);
  v.hooks.runCleanups();
});

test('requests: the tasks come active first, or by when they started, in the list and level by level in the tree; the order is remembered (#112)', async (t) => {
  const kept = withStorage(t);
  // A finished task whose sub-task waits for you, and one at work with a stopped sub-task newer than its queued one.
  withSubtasks(t, [
    startedAgo('tqueued01', 40, { parentId: 'tworking1' }),
    startedAgo('tstopped1', 30, { parentId: 'tworking1' }),
    startedAgo('tquestion', 20, { parentId: 'tdone0001' }),
  ]);
  let { v, card } = await openNeedTasks('nworking1');
  const picker = () => findAll(card(), (n) => n.props['data-dsh-bots-tasks-sort'])[0];
  const list = () => findAll(card(), (n) => n.props['data-dsh-bots-task']).map((n) => n.props['data-dsh-bots-task']);
  const tree = () => treeOf(findAll(card(), (n) => n.props['data-dsh-bots-task-tree'])[0]);
  const sort = async (value) => (picker().props.onChange({ target: { value } }), v.rerender(1));
  const view = async (value) => (click(v.tree, 'data-dsh-bots-tasks-view', value), v.rerender(1));
  assert.equal(picker().props.value, 'active');
  assert.equal(picker().props['aria-label'], 'Order of the tasks');
  assert.deepEqual(picker().children.map((o) => [o.props.value, collect(o).join('')]), [['active', 'Active first'], ['newest', 'Newest first'], ['oldest', 'Oldest first']]);
  assert.deepEqual(list(), ['tquestion', 'tqueued01', 'tworking1', 'tdone0001', 'tstopped1'], 'what needs you, what is moving, what is over; the newest first in each');
  await view('tree');
  assert.deepEqual(tree(), [['tdone0001', [['tquestion']]], ['tworking1', [['tqueued01'], ['tstopped1']]]], 'a branch is as active as the most active task in it');
  await sort('newest');
  assert.deepEqual(tree(), [['tdone0001', [['tquestion']]], ['tworking1', [['tstopped1'], ['tqueued01']]]]);
  await view('list');
  assert.deepEqual(list(), ['tdone0001', 'tquestion', 'tstopped1', 'tqueued01', 'tworking1']);
  await sort('oldest');
  assert.deepEqual(list(), ['tworking1', 'tqueued01', 'tstopped1', 'tquestion', 'tdone0001']);
  await view('tree');
  assert.deepEqual(tree(), [['tworking1', [['tqueued01'], ['tstopped1']]], ['tdone0001', [['tquestion']]]]);
  assert.equal(kept.get('dsh-bots:need-tasks-sort'), 'oldest');
  v.hooks.runCleanups();
  ({ v, card } = await openNeedTasks('nworking1'));
  assert.equal(picker().props.value, 'oldest');
  v.hooks.runCleanups();
  // Anything else kept there is the default again.
  kept.set('dsh-bots:need-tasks-sort', 'sideways');
  ({ v, card } = await openNeedTasks('nworking1'));
  assert.equal(picker().props.value, 'active');
  v.hooks.runCleanups();
});

test('requests: a task in the tree opens its own conversation from beside its node, and the page stays (#112)', async (t) => {
  withStorage(t).set('dsh-bots:need-tasks-view', 'tree');
  withSubtasks(t, [startedAgo('tqueued01', 40, { parentId: 'tworking1', sessionId: 'ticket-tqueued01' })]);
  const { v, card } = await openNeedTasks('nworking1');
  assert.deepEqual(attrs(card(), 'data-dsh-bots-task-open'), ['tqueued01'], 'a task without a conversation has no button');
  const beside = findAll(card(), (n) => n.props.className === 'dshb-taskopen')[0];
  assert.equal(beside.children[0].props['data-dsh-bots-task-node'], 'tqueued01');
  click(card(), 'data-dsh-bots-task-open', 'tqueued01');
  await v.rerender(1);
  assert.deepEqual(v.seen.opened, ['ticket-tqueued01']);
  assert.ok(card(), 'still on the request');
  v.hooks.runCleanups();
});

test('requests and tasks: the list beside the page is resized by its divider, one remembered width for both (#112)', async (t) => {
  const kept = withStorage(t);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  globalThis.ResizeObserver = class {
    constructor(measure) { this.measure = measure; }
    observe(el) { (el.measures ??= []).push(() => this.measure([{ contentRect: { width: el.clientWidth } }])); el.measures.at(-1)(); }
    disconnect() {}
  };
  t.after(() => old ? Object.defineProperty(globalThis, 'ResizeObserver', old) : delete globalThis.ResizeObserver);
  const openDock = async (entry, row, kind, id) => {
    const v = await openView(entry);
    click(v.tree, row, id);
    await v.rerender();
    const page = { clientWidth: 1200 };
    const dock = () => findAll(v.tree, (n) => n.props[`data-dsh-bots-${kind}-tasks-dock`] === id)[0];
    const divider = () => findAll(v.tree, (n) => n.props['data-dsh-bots-resize'] === 'tasks')[0]?.props;
    findAll(v.tree, (n) => n.props.className === 'dshb-taskwrap')[0].props.ref(page);
    await v.rerender();
    dock().props.ref({ parentElement: page });
    await v.rerender();
    const resize = async (width) => {
      page.clientWidth = width;
      for (const measure of page.measures) measure();
      await v.rerender();
    };
    return { v, dock, divider, resize };
  };
  const { v, dock, divider, resize } = await openDock('data-dsh-bots-needs-entry', 'data-dsh-bots-need', 'need', 'nwaiting1');
  assert.equal(divider()['aria-label'], 'Resize the tasks');
  assert.equal(divider()['aria-controls'], dock().props.id);
  assert.equal(divider()['aria-valuenow'], 320);
  const pointer = (x) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, currentTarget: { setPointerCapture() {} } });
  divider().onPointerDown(pointer(800));
  divider().onPointerMove(pointer(600));
  await v.rerender(1);
  assert.equal(dock().props.style['--dshb-pane-width'], '520px', 'to the left: wider');
  divider().onPointerUp(pointer(600));
  await v.rerender(1);
  assert.equal(kept.get('dsh-bots:width:tasks'), '520');
  // The narrowest page that holds both leaves room for it; the width picked comes back with the room.
  await resize(860);
  assert.equal(divider()['aria-valuenow'], 500);
  await resize(859);
  assert.equal(dock(), undefined);
  await resize(1200);
  assert.equal(divider()['aria-valuenow'], 520);
  v.hooks.runCleanups();
  const w = await openDock('data-dsh-bots-tasks-entry', 'data-dsh-bots-task', 'ticket', 'tquestion');
  assert.equal(w.divider()['aria-valuenow'], 520, 'the sub-tasks beside a task are as wide');
  w.divider().onKeyDown({ key: 'Home', preventDefault() {}, stopPropagation() {} });
  await w.v.rerender(1);
  assert.equal(kept.get('dsh-bots:width:tasks'), '260');
  w.v.hooks.runCleanups();
});

test('requests: a Host that sends no sub-tasks, a browser that keeps nothing and a request without tasks all still show their tasks (#80)', async (t) => {
  withStorage(t, { broken: true });
  withSubtasks(t, null);
  const { v, card } = await openNeedTasks('nworking1');
  assert.deepEqual(findAll(card(), (n) => n.props['data-dsh-bots-task']).map((n) => n.props['data-dsh-bots-task']), ['tworking1', 'tdone0001'], 'the list');
  click(v.tree, 'data-dsh-bots-tasks-view', 'tree');
  await v.rerender(1);
  assert.equal(findAll(card(), (n) => n.props['data-dsh-bots-task-node']).length, 2, 'the tree, for as long as the page is open');
  v.hooks.runCleanups();
  const none = await openNeedTasks('ntodo0001');
  assert.ok(none.card());
  assert.equal(findAll(none.card(), (n) => n.props['data-dsh-bots-tasks-view']).length, 0, 'nothing to show either way');
  none.v.hooks.runCleanups();
});

test('requests: one whose own tasks are done says on the board and on its page how many sub-tasks go on (#114)', async (t) => {
  const i = NEEDS.findIndex((r) => r.id === 'nworking1');
  const row = NEEDS[i];
  t.after(() => (NEEDS[i] = row));
  const running = (root) => findAll(root, (n) => n.props['data-dsh-bots-need-subtasks-running'] !== undefined).map((n) => collect(n).join(''));
  NEEDS[i] = { ...row, done: 3, failed: undefined, runningSubtasks: 2 };
  const v = await openView('data-dsh-bots-needs-entry');
  const [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'nworking1');
  assert.match(collect(card).join(' '), /3\/3 done/);
  assert.deepEqual(running(v.tree), ['Sub-tasks still in progress: 2'], 'that card only');
  assert.equal(running(card).length, 1);
  click(v.tree, 'data-dsh-bots-need', 'nworking1');
  await v.rerender();
  assert.deepEqual(running(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'nworking1')[0]), ['Sub-tasks still in progress: 2']);
  v.hooks.runCleanups();
});

test('the words of a request\'s list and tree of tasks: English and Chinese, in the client and in locale/ (#80, #112)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  for (const k of ['tasksView', 'tasksView_list', 'tasksView_tree', 'tasksTreeHint', 'subtaskOf', 'tasksSort', 'tasksSort_active', 'tasksSort_newest', 'tasksSort_oldest', 'resizeTasks', 'needSubtasksRunning']) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});

test('tasks: one without sub-tasks has no button or list for them (#69)', async () => {
  const v = await openView('data-dsh-bots-tasks-entry');
  click(v.tree, 'data-dsh-bots-task', 'tworking1');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tworking1').length, 1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-tasks-toggle'] !== undefined).length, 0);
  v.hooks.runCleanups();
});

test('requests: everything said about a request shows beside its page, oldest first; a message about it goes to its route; its tasks open their own conversations', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  click(v.tree, 'data-dsh-bots-need', 'nwaiting1');
  await v.rerender();
  // A task row inside the floating tasks popover opens the task's own conversation, and the page stays.
  click(v.tree, 'data-dsh-bots-need-tasks-toggle', 'nwaiting1');
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-task-open', 'tquestion');
  assert.deepEqual(v.seen.opened, ['ticket-tquestion']);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'nwaiting1').length, 1);
  click(v.tree, 'data-dsh-bots-need-tasks-close', 'nwaiting1');
  await v.rerender(1);
  // The history: opened from the header, beside the page.
  const pane = () => findAll(v.tree, (n) => n.props['data-dsh-bots-need-history'] === 'nwaiting1')[0];
  assert.equal(pane(), undefined, 'closed at first');
  const gets = [];
  const base = globalThis.fetch;
  globalThis.fetch = (url, init) => (init?.method !== 'POST' && gets.push(String(url)), base(url, init));
  click(v.tree, 'data-dsh-bots-need-history-toggle', 'nwaiting1');
  await v.rerender();
  assert.ok(gets.includes('/__dsh_bots/needs/nwaiting1/history'), gets.join(', '));
  assert.deepEqual(findAll(pane(), (n) => n.props['data-dsh-bots-need-history-item']).map((n) => n.props['data-dsh-bots-need-history-item']), ['ask', 'task', 'ask', 'report', 'report']);
  const text = collect(pane()).join(' ');
  assert.match(text, /^History A logo for the launch/);
  assert.match(text, /Telegram · Kada .*Make us a logo .*Bob took on “Which logo do you prefer\?” .*Something calm, please .*Bob Progress .*Drafted two options\. .*Bob Question/);
  assert.ok(findAll(pane(), (n) => n.type === 'strong' && collect(n).join('') === 'Blue').length === 1, 'reports read as Markdown');
  // A message about it: posted to the card's route; the toast says where it went, and the history loads again.
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-need-composer'] === 'nwaiting1')[0];
  assert.equal(box().props.placeholder, 'Add to this request…');
  assert.equal(box().props['aria-label'], 'Message about this request');
  assert.match(collect(v.tree).join(' '), /While one task works on it, it goes straight to that task; otherwise Ada takes it\. Either way it shows in Ada’s chat/);
  box().props.onChange({ target: { value: 'Make it round' } });
  await v.rerender(1);
  const before = gets.filter((u) => u.endsWith('/history')).length;
  click(v.tree, 'data-dsh-bots-need-send', 'nwaiting1');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path === '/__dsh_bots/needs/nwaiting1/message').body, { text: 'Make it round' });
  assert.match(collect(v.tree).join(' '), /Sent to Bob’s task\./);
  assert.equal(box().props.value, '', 'sent: the composer is clear');
  assert.ok(gets.filter((u) => u.endsWith('/history')).length > before, 'the history loads again');
  // A task's line in it opens that task; closed, it leaves the page as it was.
  click(v.tree, 'data-dsh-bots-need-history-close', 'nwaiting1');
  await v.rerender(1);
  assert.equal(pane(), undefined);
  click(v.tree, 'data-dsh-bots-need-history-toggle', 'nwaiting1');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-need-history-task', 'tquestion');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tquestion').length, 1);
  globalThis.fetch = base;
  v.hooks.runCleanups();
  // With no task at work it goes to the dispatcher; a card in To do takes no message until it starts.
  const w = await openView('data-dsh-bots-needs-entry');
  click(w.tree, 'data-dsh-bots-need', 'ndone0001');
  await w.rerender();
  findAll(w.tree, (n) => n.props['data-dsh-bots-need-composer'] === 'ndone0001')[0].props.onChange({ target: { value: 'And last week?' } });
  await w.rerender(1);
  click(w.tree, 'data-dsh-bots-need-send', 'ndone0001');
  await w.rerender();
  assert.match(collect(w.tree).join(' '), /Sent to Ada\./);
  click(w.tree, 'data-dsh-bots-needs-back');
  await w.rerender();
  click(w.tree, 'data-dsh-bots-need', 'ntodo0001');
  await w.rerender();
  assert.equal(findAll(w.tree, (n) => n.props['data-dsh-bots-need-composer'] !== undefined).length, 0);
  assert.equal(collect(findAll(w.tree, (n) => n.props['data-dsh-bots-need-message-todo'] === 'ntodo0001')[0]).join(''), 'This card is in To do: start it, then add to it here.');
  w.hooks.runCleanups();
});

test('tasks: the latest report comes first and reads in full, older ones fold; related tasks open their own conversations; a card\'s task keeps the message in the dispatcher\'s chat', async () => {
  const saved = TICKET_DETAIL.tquestion;
  const lines = (word) => Array.from({ length: 20 }, (_, i) => `${word} ${i + 1}`).join('\n');
  TICKET_DETAIL.tquestion = {
    ...saved,
    need: { id: 'nwaiting1', title: 'A logo for the launch' },
    reports: [
      { at: Date.now() - 30 * MIN, status: 'progress', text: lines('Older step') },
      { at: Date.now() - 2 * MIN, status: 'question', text: lines('Latest line') },
    ],
  };
  try {
    const v = await openView('data-dsh-bots-tasks-entry');
    click(v.tree, 'data-dsh-bots-task', 'tquestion');
    await v.rerender();
    const items = findAll(v.tree, (n) => n.props['data-dsh-bots-report-item']);
    assert.deepEqual(items.map((n) => [n.props['data-dsh-bots-report-item'], n.props['data-latest']]), [['question', 'true'], ['progress', undefined]]);
    const folded = (n) => findAll(n, (x) => x.props['data-dsh-bots-folded'] === 'true').length;
    assert.equal(folded(items[0]), 0, 'the latest reads in full');
    assert.match(collect(items[0]).join(' '), /Latest line 20 Show less/);
    assert.equal(folded(items[1]), 1, 'an older one folds');
    assert.match(collect(items[1]).join(' '), /Show more/);
    // The parent and the sub-task: each opens its own conversation from beside its card.
    click(v.tree, 'data-dsh-bots-task-open', 'tworking1');
    click(v.tree, 'data-dsh-bots-ticket-tasks-toggle', 'tquestion');
    await v.rerender();
    click(v.tree, 'data-dsh-bots-task-open', 'tqueued01');
    assert.deepEqual(v.seen.opened, ['ticket-tworking1', 'ticket-tqueued01']);
    assert.match(collect(v.tree).join(' '), /Bob reads it in the task’s own conversation; it is also kept in the dispatcher’s chat · Enter to send/);
    v.hooks.runCleanups();
  } finally {
    TICKET_DETAIL.tquestion = saved;
  }
});

/** The board, with every GET kept: `asked()` is the query of the last list of cards the host was asked for. */
async function openBoard(answer = () => null) {
  const v = await openView('data-dsh-bots-needs-entry');
  const base = globalThis.fetch;
  const gets = [];
  globalThis.fetch = async (url, init) => {
    if (init?.method !== 'POST') {
      gets.push(String(url));
      const mine = answer(new URL(String(url), 'http://x'));
      if (mine) return { ok: true, json: async () => mine };
    }
    return base(url, init);
  };
  const asked = () => Object.fromEntries(new URL(gets.filter((u) => u.startsWith('/__dsh_bots/needs?')).at(-1), 'http://x').searchParams);
  return { v, gets, asked };
}

test('board filters: a period is whole days of your calendar, days picked by hand count the last one whole, words wait for the input method; Clear puts the board back', async () => {
  const day = (y, m, d) => String(new Date(y, m - 1, d).getTime());
  const realNow = Date.now;
  const { v, asked } = await openBoard();
  const period = async (id) => {
    click(v.tree, 'data-dsh-bots-board-period', id);
    await v.rerender();
    return asked();
  };
  try {
    // Sunday 1 November 2026, in the afternoon: the week began on Monday 26 October, and the month today.
    Date.now = () => new Date(2026, 10, 1, 15, 30).getTime();
    assert.deepEqual(await period('today'), { limit: '300', from: day(2026, 11, 1), to: day(2026, 11, 2) });
    assert.deepEqual(await period('week'), { limit: '300', from: day(2026, 10, 26), to: day(2026, 11, 2) });
    assert.deepEqual(await period('month'), { limit: '300', from: day(2026, 11, 1), to: day(2026, 12, 1) });
    assert.deepEqual(await period('lastMonth'), { limit: '300', from: day(2026, 10, 1), to: day(2026, 11, 1) });
    // In January, last month is December of the year before.
    Date.now = () => new Date(2027, 0, 15, 9).getTime();
    await v.rerender();
    assert.deepEqual(asked(), { limit: '300', from: day(2026, 12, 1), to: day(2027, 1, 1) });
    // Narrowed: how many cards that leaves, in place of the week's summary.
    assert.equal(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-board-matches'] !== undefined)[0]).join(''), 'Matching cards: 5');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-needs-week'] !== undefined).length, 0);
    // Days picked by hand: nothing is narrowed until one is picked; the last day counts whole.
    const date = (key) => findAll(v.tree, (n) => n.props['data-dsh-bots-board-date'] === key)[0];
    assert.equal(date('from'), undefined);
    assert.deepEqual(await period('custom'), { limit: '300' });
    date('from').props.onChange({ target: { value: '2026-11-01' } });
    date('to').props.onChange({ target: { value: '2026-11-26' } });
    await v.rerender();
    assert.deepEqual(asked(), { limit: '300', from: day(2026, 11, 1), to: day(2026, 11, 27) });
    // The wrong way round is the same days; one end may stay open.
    date('from').props.onChange({ target: { value: '2026-11-26' } });
    date('to').props.onChange({ target: { value: '2026-11-01' } });
    await v.rerender();
    assert.deepEqual(asked(), { limit: '300', from: day(2026, 11, 1), to: day(2026, 11, 27) });
    date('from').props.onChange({ target: { value: '' } });
    await v.rerender();
    assert.deepEqual(asked(), { limit: '300', to: day(2026, 11, 2) });
    // Words go to the host with the days; text an input method has not finished is not searched for.
    const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-board-search'])[0];
    box().props.onChange({ target: { value: ' 报价 ' } });
    await v.rerender();
    assert.deepEqual(asked(), { limit: '300', to: day(2026, 11, 2), q: '报价' });
    box().props.onChange({ target: { value: 'baobiao' }, nativeEvent: { isComposing: true } });
    await v.rerender();
    assert.deepEqual([box().props.value, asked().q], ['baobiao', '报价']);
    box().props.onCompositionEnd({ target: { value: '报表' } });
    await v.rerender();
    assert.equal(asked().q, '报表');
    // A project chip picks among what came back; Clear drops the project, the days and the words.
    click(v.tree, 'data-dsh-bots-board-filter', 'pjopc00001');
    await v.rerender(1);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-board-matches'] !== undefined)[0].props['data-dsh-bots-board-matches'], 2);
    Date.now = realNow;
    click(v.tree, 'data-dsh-bots-board-clear');
    await v.rerender();
    assert.deepEqual(asked(), { limit: '300' });
    assert.equal(box().props.value, '');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-board-clear']).length, 0);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-board-filter'] === 'all')[0].props['data-active'], true);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-needs-week'] !== undefined).length, 1);
  } finally {
    Date.now = realNow;
    v.hooks.runCleanups();
  }
});

test('board archive: Archived lists the cards put away, page by page, searched like the board; Restore and the card\'s page post to their routes', async () => {
  const now = Date.now(); // One clock for every card: they tie on time, so a millisecond passing in between must not reorder them.
  const card = (id, title, over = {}) => ({ id, title, status: 'done', done: 1, total: 1, bots: ['bot-b'], createdAt: now - 40 * 24 * 60 * MIN, updatedAt: now - 30 * 24 * 60 * MIN, archivedAt: now - 20 * 24 * 60 * MIN, ...over });
  const shelf = [card('narchive01', 'Quote for Berlin'), card('narchive02', 'Old logo', { status: 'stopped' }), card('narchive03', 'Spring newsletter')];
  const { v, asked } = await openBoard((url) => {
    if (url.pathname === '/__dsh_bots/needs/narchive01') return { asks: [], results: [], tickets: [], ...shelf[0] };
    if (url.pathname !== '/__dsh_bots/needs' || url.searchParams.get('archived') !== '1') return null;
    // Two cards a page; the second page repeats one (a card changed in between).
    return url.searchParams.get('offset') ? { items: shelf.slice(1), next_offset: null } : { items: shelf.slice(0, 2), next_offset: 2 };
  });
  const listed = () => findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-board-archive'] !== undefined)[0], (n) => n.props['data-dsh-bots-need']).map((n) => n.props['data-dsh-bots-need']);
  click(v.tree, 'data-dsh-bots-board-archived', 'off');
  await v.rerender();
  assert.deepEqual(asked(), { limit: '300', archived: '1' });
  assert.deepEqual(listed(), ['narchive01', 'narchive02']);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-board']).length, 0, 'one list, no columns');
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need'] && n.props.draggable).length, 0);
  assert.match(collect(v.tree).join(' '), /Archived cards: 2/);
  // The next page, on request.
  click(v.tree, 'data-dsh-bots-board-more', 2);
  await v.rerender();
  assert.deepEqual(asked(), { limit: '300', archived: '1', offset: '2' });
  assert.deepEqual(listed(), ['narchive01', 'narchive02', 'narchive03']);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-board-more'] !== undefined).length, 0);
  // Words search the archive.
  findAll(v.tree, (n) => n.props['data-dsh-bots-board-search'])[0].props.onChange({ target: { value: 'quote' } });
  await v.rerender();
  assert.deepEqual(asked(), { limit: '300', q: 'quote', archived: '1' });
  // Restore, from the list: the card is not opened.
  click(v.tree, 'data-dsh-bots-need-restore', 'narchive02');
  await v.rerender();
  assert.deepEqual(v.posts.at(-1), { path: '/__dsh_bots/needs/narchive02/unarchive', body: {} });
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] !== undefined).length, 0);
  // Its page says it is archived, and restores it too; back, the archive and its search are as they were.
  click(v.tree, 'data-dsh-bots-need', 'narchive01');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-archived'] === 'narchive01').length, 1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-archive'] !== undefined).length, 0);
  click(v.tree, 'data-dsh-bots-need-unarchive', 'narchive01');
  await v.rerender();
  assert.deepEqual(v.posts.at(-1), { path: '/__dsh_bots/needs/narchive01/unarchive', body: {} });
  click(v.tree, 'data-dsh-bots-needs-back');
  await v.rerender();
  assert.deepEqual(asked(), { limit: '300', q: 'quote', archived: '1' });
  // Back to the board: the cards not archived, still narrowed by the words.
  click(v.tree, 'data-dsh-bots-board-archived', 'on');
  await v.rerender();
  assert.deepEqual(asked(), { limit: '300', q: 'quote' });
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-board']).length, 1);
  // A card that is done (or dropped) is archived from its page; one under way is not.
  click(v.tree, 'data-dsh-bots-need', 'ndone0001');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-need-archive', 'ndone0001');
  await v.rerender();
  assert.deepEqual(v.posts.at(-1), { path: '/__dsh_bots/needs/ndone0001/archive', body: {} });
  click(v.tree, 'data-dsh-bots-needs-back');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-need', 'nworking1');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-archive'] !== undefined || n.props['data-dsh-bots-need-unarchive'] !== undefined).length, 0);
  v.hooks.runCleanups();
});

test('board: unread results sort by finish time, with their own badge and filter, and wait for a visible detail', async (t) => {
  await withTaskState({ state: { needs: { waiting: 1, review: 2 } } }, async () => {
    const screen = receiptScreen(t);
    const old = { ...needView('ndone0001'), review: true, completion: 2, finishedAt: 100, updatedAt: 300 };
    const recent = { ...old, id: 'nrecent01', finishedAt: 200, updatedAt: 200 };
    let detail = { ok: false };
    const { v, asked } = await openBoard((url) => {
      if (url.pathname === '/__dsh_bots/needs') return { items: [old, recent] };
      if (url.pathname === `/__dsh_bots/needs/${old.id}`) return detail;
    });
    assert.deepEqual(attrs(v.tree, 'data-dsh-bots-needs-badge'), [1]);
    assert.deepEqual(attrs(v.tree, 'data-dsh-bots-review-badge'), [2]);
    click(v.tree, 'data-dsh-bots-board-review');
    await v.rerender();
    assert.equal(asked().review, '1');
    const [column] = findAll(v.tree, (n) => n.props['data-dsh-bots-need-group'] === 'review');
    assert.deepEqual(attrs(column, 'data-dsh-bots-need'), [recent.id, old.id]);
    click(v.tree, 'data-dsh-bots-need', old.id);
    await v.rerender();
    assert.deepEqual(v.posts, [], 'the board and a failed detail load leave it unread');
    detail = { ...old, review: false };
    screen.poll(5000);
    await v.rerender();
    const [page] = findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === old.id);
    screen.attach(page);
    detail = old;
    screen.poll(5000);
    await v.rerender();
    screen.hidden(true);
    screen.poll(3000);
    assert.deepEqual(v.posts, []);
    screen.hidden(false);
    screen.poll(3000);
    screen.poll(3000);
    assert.deepEqual(v.posts, [{ path: `/__dsh_bots/needs/${old.id}/viewed`, body: { completion: 2 } }]);
    v.hooks.runCleanups();
  });
});

test('board: "Show progress" leaves the line with the latest report out of every card but those that wait for you, and this browser remembers it (#91)', async (t) => {
  const kept = withStorage(t);
  const word = (status, preview) => ({ latest: { status, at: Date.now() - MIN, botId: 'bot-b', ticket: 'tworking1', preview } });
  const card = (id, status, over) => ({ id, title: `Card ${id}`, status, done: 0, total: 1, bots: ['bot-b'], createdAt: Date.now() - 60 * MIN, updatedAt: Date.now() - MIN, ...over });
  const board = [
    card('nwork0001', 'working', { ...word('progress', 'Half way'), done: 1, total: 3, failed: 1, stalled: 1 }),
    card('nwait0001', 'waiting', word('question', 'Blue or green?')),
    card('nfail0001', 'failed', word('failed', 'No access to the site')),
    card('nread0001', 'done', { ...word('done', '**Plugin upgraded**'), review: true, completion: 1 }),
    card('ndone0009', 'done', word('done', 'Report sent')),
    card('nstop0001', 'stopped', word('progress', 'Barely begun')),
  ];
  const answer = (url) => (url.pathname === '/__dsh_bots/needs' ? { items: url.searchParams.get('archived') ? board.filter((r) => r.status === 'done') : board, next_offset: null } : null);
  // The list is read again once this test answers for it.
  const open = async () => {
    const { v } = await openBoard(answer);
    click(v.tree, 'data-dsh-bots-board-period', 'month');
    await v.rerender();
    click(v.tree, 'data-dsh-bots-needs-stopped');
    await v.rerender(1);
    return v;
  };
  const lines = (v) => Object.fromEntries(findAll(v.tree, (n) => n.props['data-dsh-bots-need']).filter((n) => attrs(n, 'data-dsh-bots-need-latest').length).map((n) => [n.props['data-dsh-bots-need'], collect(findAll(n, (x) => x.props['data-dsh-bots-need-latest'])[0]).at(-1)]));
  const on = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-board-progress'])[0].props['aria-checked'];
  const asked = { nwait0001: 'Blue or green?', nfail0001: 'No access to the site' };
  let v = await open();
  assert.equal(on(v), true, 'shown until switched off');
  assert.deepEqual(lines(v), { ...asked, nwork0001: 'Half way', nread0001: 'Plugin upgraded', ndone0009: 'Report sent', nstop0001: 'Barely begun' });
  click(v.tree, 'data-dsh-bots-board-progress');
  await v.rerender(1);
  assert.equal(on(v), false);
  assert.deepEqual(lines(v), asked, 'the question and the reason stay');
  // How far it got and what went wrong in it are no part of that line.
  const [working] = findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'nwork0001');
  assert.match(collect(working).join(' '), /1\/3 done .*1 of its tasks did not get done .*1 of its tasks got stuck/);
  // Not a filter: Clear leaves it off, and so do the archive and the next visit.
  click(v.tree, 'data-dsh-bots-board-clear');
  await v.rerender();
  assert.equal(on(v), false);
  click(v.tree, 'data-dsh-bots-board-archived', 'off');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need']).length, 2);
  assert.deepEqual(lines(v), {});
  v.hooks.runCleanups();
  assert.equal(kept.get('dsh-bots:board-progress'), '0');
  v = await open();
  assert.equal(on(v), false);
  assert.deepEqual(lines(v), asked);
  click(v.tree, 'data-dsh-bots-board-progress');
  await v.rerender(1);
  assert.equal(kept.get('dsh-bots:board-progress'), '1');
  assert.equal(Object.keys(lines(v)).length, 6);
  v.hooks.runCleanups();
});

test('board: a browser that keeps nothing shows the progress, and still hides it while the page is open (#91)', async (t) => {
  withStorage(t, { broken: true });
  const v = await openView('data-dsh-bots-needs-entry');
  const latest = () => attrs(v.tree, 'data-dsh-bots-need-latest');
  assert.deepEqual(latest(), ['progress', 'question', 'done']);
  click(v.tree, 'data-dsh-bots-board-progress');
  await v.rerender(1);
  assert.deepEqual(latest(), ['question']);
  v.hooks.runCleanups();
});

test('board: only a card to review has Mark read; it marks the result it shows without opening the card, which moves to Done (#91)', async () => {
  const card = (id, over) => ({ ...needView('ndone0001'), id, title: `Card ${id}`, review: true, completion: 2, ...over });
  let board = [card('nread0001', { ref: 'OPC-7' }), card('nread0002'), card('nseen0001', { review: undefined, completion: undefined }), needView('nwaiting1'), needView('nworking1')];
  const { v, gets } = await openBoard((url) => (url.pathname === '/__dsh_bots/needs' ? { items: board, next_offset: null } : null));
  // The host's answer to `viewed`, held until the test lets it go.
  const base = globalThis.fetch;
  let reply;
  globalThis.fetch = (url, init) => {
    if (!String(url).endsWith('/viewed')) return base(url, init);
    v.posts.push({ path: String(url), body: JSON.parse(init.body) });
    return new Promise((resolve) => (reply = (r) => resolve(typeof r === 'number' ? { ok: false, status: r } : { ok: true, json: async () => r })));
  };
  const group = (id) => attrs(findAll(v.tree, (n) => n.props['data-dsh-bots-need-group'] === id), 'data-dsh-bots-need');
  const button = (id) => findAll(v.tree, (n) => n.props['data-dsh-bots-mark-read'] === id)[0];
  const text = () => collect(v.tree).join(' ');
  const answered = async (r) => {
    const from = gets.length;
    reply(r);
    await v.rerender();
    return gets.slice(from).map((u) => new URL(u, 'http://x').pathname);
  };
  click(v.tree, 'data-dsh-bots-board-period', 'month');
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-mark-read'), ['nread0001', 'nread0002'], 'only on the results to review');
  assert.equal(button('nread0001').props.title, 'Mark OPC-7 · Card nread0001 as read');
  assert.deepEqual(collect(button('nread0001')), ['Mark read']);
  // Neither the click nor a key on the button reaches the card, which would open.
  const [slot] = findAll(v.tree, (n) => typeof n.props.onKeyDown === 'function' && !n.props['data-dsh-bots-need'] && n.children[0] === button('nread0001'));
  let stopped = 0;
  const event = { key: 'Enter', stopPropagation: () => (stopped += 1) };
  slot.props.onKeyDown(event);
  slot.props.onClick(event);
  button('nread0001').props.onClick(event);
  assert.equal(stopped, 3);
  await v.rerender(1);
  assert.deepEqual(v.posts, [{ path: '/__dsh_bots/needs/nread0001/viewed', body: { completion: 2 } }]);
  assert.equal(button('nread0001').props.disabled, true, 'one request at a time');
  assert.ok(!button('nread0002').props.disabled);
  // Read: the list and the counts in the sidebar are asked for again, and the card is under Done.
  board = board.map((r) => (r.id === 'nread0001' ? { ...r, review: undefined, completion: undefined } : r));
  const asked = await answered({ ok: true, review: false });
  assert.ok(asked.includes('/__dsh_bots/needs') && asked.includes('/__dsh_bots/state'), asked.join(', '));
  assert.match(text(), /Marked as read\./);
  assert.deepEqual([group('review'), group('done').includes('nread0001')], [['nread0002'], true]);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] !== undefined).length, 0, 'the card is not opened');
  v.hooks.runCleanups();
});

test('board: Mark read on a result that is no longer the latest leaves the card to review, and a failure says why (#91)', async () => {
  let row = { ...needView('ndone0001'), review: true, completion: 2 };
  const { v, gets } = await openBoard((url) => (url.pathname === '/__dsh_bots/needs' ? { items: [row], next_offset: null } : null));
  const base = globalThis.fetch;
  let answer;
  globalThis.fetch = async (url, init) => {
    if (!String(url).endsWith('/viewed')) return base(url, init);
    v.posts.push({ path: String(url), body: JSON.parse(init.body) });
    return answer();
  };
  click(v.tree, 'data-dsh-bots-board-period', 'month');
  await v.rerender();
  const button = () => findAll(v.tree, (n) => n.props['data-dsh-bots-mark-read'] === 'ndone0001')[0];
  const press = async () => {
    const from = gets.length;
    button().props.onClick({ stopPropagation() {} });
    await v.rerender();
    return gets.slice(from).filter((u) => u.startsWith('/__dsh_bots/needs?')).length;
  };
  // Refused: why, and the button is there to try again.
  answer = () => ({ ok: false, status: 500 });
  await press();
  assert.match(collect(v.tree).join(' '), /HTTP 500/);
  assert.ok(!button().props.disabled);
  // It was done again since the list was read: no word of success, and the new result is there to mark.
  answer = () => {
    row = { ...row, completion: 3 };
    return { ok: true, json: async () => ({ ok: true, review: true }) };
  };
  assert.ok((await press()) > 0, 'the list is read again');
  assert.doesNotMatch(collect(v.tree).join(' '), /Marked as read\./);
  assert.equal(button().props['data-completion'], 3);
  assert.ok(!button().props.disabled);
  answer = () => {
    row = { ...row, review: undefined, completion: undefined };
    return { ok: true, json: async () => ({ ok: true, review: false }) };
  };
  await press();
  assert.deepEqual(v.posts.map((p) => p.body), [{ completion: 2 }, { completion: 2 }, { completion: 3 }]);
  assert.match(collect(v.tree).join(' '), /Marked as read\./);
  assert.equal(button(), undefined);
  v.hooks.runCleanups();
});

test('board: a card that is done or dropped has Archive, which takes it off the board without opening it; no other card has it (#105)', async () => {
  const card = (id, status, over) => ({ ...needView('ndone0001'), id, title: `Card ${id}`, status, ...over });
  let board = [
    card('ntodo0009', 'todo'),
    card('nwork0001', 'working'),
    card('nwait0001', 'waiting'),
    card('nfail0001', 'failed'),
    card('nread0001', 'done', { review: true, completion: 1 }),
    card('ndone0008', 'done'),
    card('ndone0009', 'done'),
    card('nstop0001', 'stopped'),
  ];
  const { v, gets } = await openBoard((url) => (url.pathname === '/__dsh_bots/needs' ? { items: board, next_offset: null } : null));
  const base = globalThis.fetch;
  let answer;
  globalThis.fetch = async (url, init) => {
    if (!String(url).endsWith('/archive')) return base(url, init);
    v.posts.push({ path: String(url), body: JSON.parse(init.body) });
    return answer(String(url).split('/').at(-2));
  };
  const offered = () => attrs(v.tree, 'data-dsh-bots-need-archive');
  const button = (id) => findAll(v.tree, (n) => n.props['data-dsh-bots-need-archive'] === id)[0];
  const text = () => collect(v.tree).join(' ');
  click(v.tree, 'data-dsh-bots-board-period', 'month');
  await v.rerender();
  assert.deepEqual(offered(), ['ndone0008', 'ndone0009'], 'the dropped cards are folded');
  click(v.tree, 'data-dsh-bots-needs-stopped');
  await v.rerender(1);
  assert.deepEqual(offered(), ['ndone0008', 'ndone0009', 'nstop0001']);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-mark-read'), ['nread0001'], 'a result to review is read first');
  assert.deepEqual(collect(button('ndone0008')), ['Archive']);
  assert.match(button('ndone0008').props.title, /^Take it off the board\./);
  // Neither the click nor a key on the button reaches the card, which would open.
  const [slot] = findAll(v.tree, (n) => typeof n.props.onKeyDown === 'function' && !n.props['data-dsh-bots-need'] && n.children[0] === button('ndone0008'));
  let stopped = 0;
  const event = { key: 'Enter', stopPropagation: () => (stopped += 1) };
  slot.props.onKeyDown(event);
  slot.props.onClick(event);
  assert.equal(stopped, 2);
  // Refused: why, and the card stays.
  answer = () => ({ ok: false, status: 500 });
  click(v.tree, 'data-dsh-bots-need-archive', 'ndone0008');
  await v.rerender();
  assert.match(text(), /HTTP 500/);
  assert.doesNotMatch(text(), /Archived\. It is under Archived/);
  assert.deepEqual(offered(), ['ndone0008', 'ndone0009', 'nstop0001']);
  // Archived: the list is read again without the card, and the word is the archive's.
  answer = (id) => {
    board = board.filter((r) => r.id !== id);
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const from = gets.length;
  click(v.tree, 'data-dsh-bots-need-archive', 'ndone0008');
  await v.rerender();
  assert.ok(gets.slice(from).some((u) => u.startsWith('/__dsh_bots/needs?')), 'the list is read again');
  assert.match(text(), /Archived\. It is under Archived on the board\./);
  assert.deepEqual(offered(), ['ndone0009', 'nstop0001']);
  click(v.tree, 'data-dsh-bots-need-archive', 'nstop0001');
  await v.rerender();
  assert.deepEqual(offered(), ['ndone0009']);
  assert.deepEqual(v.posts, ['ndone0008', 'ndone0008', 'nstop0001'].map((id) => ({ path: `/__dsh_bots/needs/${id}/archive`, body: {} })));
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] !== undefined).length, 0, 'no card is opened');
  v.hooks.runCleanups();
});

test('the words of the board\'s progress switch: English and Chinese, in the client and in locale/ (#91)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  for (const k of ['boardProgress', 'boardProgressHint']) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});

test('board order: Done, the dropped cards and Archived go by when a card finished, not by its last change; the other columns by their last change', async () => {
  const ago = (min) => Date.now() - min * MIN;
  const card = (id, status, changed, over = {}) => ({ id, title: `Card ${id}`, status, done: 0, total: 1, bots: ['bot-b'], createdAt: ago(600), updatedAt: ago(changed), ...over });
  const board = [
    // Done long ago, its tasks archived since: the latest change of all, and still the last to show.
    card('ndoneold1', 'done', 1, { endedAt: ago(300), finishedAt: ago(300) }),
    card('ndonenew1', 'done', 30, { endedAt: ago(30), finishedAt: ago(30) }),
    // Answered by the dispatcher itself, no task: when it was marked done; renamed after.
    card('ndonetold', 'done', 2, { closed: { at: ago(100), by: 'dispatcher', outcome: 'done' }, finishedAt: ago(100) }),
    card('nstopold1', 'stopped', 1, { closed: { at: ago(200), by: 'user' }, finishedAt: ago(200) }),
    card('nstopnew1', 'stopped', 50, { closed: { at: ago(50), by: 'user' }, finishedAt: ago(50) }),
    card('nworkold1', 'working', 40),
    card('nworknew1', 'working', 3),
  ];
  const { v } = await openBoard((url) => (url.pathname === '/__dsh_bots/needs' ? { items: url.searchParams.get('archived') ? board.filter((r) => r.status !== 'working') : board, next_offset: null } : null));
  // Read again (the words narrow nothing here).
  findAll(v.tree, (n) => n.props['data-dsh-bots-board-search'])[0].props.onChange({ target: { value: 'card' } });
  await v.rerender();
  const cards = (root) => findAll(root, (n) => n.props['data-dsh-bots-need']).map((n) => n.props['data-dsh-bots-need']);
  const group = (id) => cards(findAll(v.tree, (n) => n.props['data-dsh-bots-need-group'] === id)[0]);
  assert.deepEqual(group('done'), ['ndonenew1', 'ndonetold', 'ndoneold1']);
  assert.deepEqual(group('working'), ['nworknew1', 'nworkold1']);
  click(v.tree, 'data-dsh-bots-needs-stopped');
  await v.rerender();
  assert.deepEqual(group('stopped'), ['nstopnew1', 'nstopold1']);
  // An older host gives no `finishedAt`: when its tasks ended, else its last change.
  board.splice(0, board.length, card('nolddone1', 'done', 1, { endedAt: ago(300) }), card('nolddone2', 'done', 30, { endedAt: ago(30) }), card('nolddone3', 'done', 10));
  findAll(v.tree, (n) => n.props['data-dsh-bots-board-search'])[0].props.onChange({ target: { value: 'cards' } });
  await v.rerender();
  assert.deepEqual(group('done'), ['nolddone3', 'nolddone2', 'nolddone1']);
  // Archived: the same order.
  board.splice(0, board.length, card('narchold1', 'done', 1, { finishedAt: ago(300), archivedAt: ago(5) }), card('narchnew1', 'stopped', 20, { finishedAt: ago(20), archivedAt: ago(10) }));
  click(v.tree, 'data-dsh-bots-board-archived', 'off');
  await v.rerender();
  assert.deepEqual(cards(findAll(v.tree, (n) => n.props['data-dsh-bots-board-archive'] !== undefined)[0]), ['narchnew1', 'narchold1']);
  v.hooks.runCleanups();
});

test('the dispatcher has no mode to pick (0.11): its profile shows the light-model hint, and nothing to switch', async () => {
  const v = await openTab('profile', 'bot-a');
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-dispatcher-modes'] !== undefined || n.props['data-dsh-bots-dispatcher-mode'] !== undefined).length, 0);
  assert.doesNotMatch(collect(v.tree).join(' '), /How it works|Hands-on|Router mode/);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-model-hint']).length, 1);
  assert.match(collect(v.tree).join(' '), /It only understands, hands out and reports, so a light, fast model is enough/);
  v.hooks.runCleanups();
  // Only the dispatcher has the hint.
  const b = await openTab('profile', 'bot-b');
  assert.equal(findAll(b.tree, (n) => n.props['data-dsh-bots-router-model-hint']).length, 0);
  b.hooks.runCleanups();
});

test('a team: sub-agents are off for the dispatcher, shown as such and not switchable; the other bots keep the switch', async () => {
  const saved = { abilities: CATALOG.abilities, teamDeny: CATALOG.teamDeny };
  CATALOG.abilities = [
    ...saved.abilities,
    { id: 'delegate', name: { en: 'Sub-agents & workflows', zh: '子代理与工作流' }, description: { en: 'Split big jobs.', zh: '拆给子代理。' }, tools: ['subagent', 'wait_agent'], available: ['subagent', 'wait_agent'] },
  ];
  CATALOG.teamDeny = ['subagent', 'wait_agent'];
  try {
    const v = await openTab('profile', 'bot-a');
    const [row] = findAll(v.tree, (n) => n.props['data-dsh-bots-ability'] === 'delegate');
    assert.equal(row.props['data-on'], false);
    assert.equal(collect(findAll(row, (n) => n.props['data-dsh-bots-team-off'] === 'delegate')[0]).join(''), 'Off for the dispatcher');
    assert.equal(findAll(row, (n) => n.props['data-dsh-bots-router-off'] !== undefined).length, 0, 'one reason is enough');
    const [sw] = findAll(row, (n) => n.props['data-dsh-bots-ability-switch'] === 'delegate');
    assert.equal(sw.props.disabled, true);
    v.hooks.runCleanups();
    const b = await openTab('profile', 'bot-b');
    const [own] = findAll(b.tree, (n) => n.props['data-dsh-bots-ability'] === 'delegate');
    assert.equal(own.props['data-on'], true);
    assert.equal(findAll(own, (n) => n.props['data-dsh-bots-team-off'] !== undefined).length, 0);
    assert.notEqual(findAll(own, (n) => n.props['data-dsh-bots-ability-switch'] === 'delegate')[0].props.disabled, true);
    b.hooks.runCleanups();
  } finally {
    CATALOG.abilities = saved.abilities;
    if (saved.teamDeny === undefined) delete CATALOG.teamDeny;
    else CATALOG.teamDeny = saved.teamDeny;
  }
});

test('router mode: abilities a router goes without are marked, and each comes back through routerAllow', async () => {
  const saved = CATALOG.abilities;
  CATALOG.abilities = [
    ...saved,
    { id: 'files', name: { en: 'Files', zh: '读写文件' }, description: { en: 'Read and write files.', zh: '读写文件。' }, tools: ['read', 'write', 'edit'], available: ['read', 'write', 'edit'] },
  ];
  try {
    await withTaskState({ bots: [{ tools: { deny: [] } }] }, async () => {
      const v = await openTab('profile', 'bot-a');
      const rows = () => findAll(v.tree, (n) => n.props['data-dsh-bots-ability']).map((n) => [n.props['data-dsh-bots-ability'], n.props['data-on']]);
      assert.deepEqual(rows(), [['web', true], ['code', false], ['plugins', true], ['files', true]]);
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-router-off']).map((n) => [n.props['data-dsh-bots-router-off'], collect(n).join('')]), [['code', 'Off for dispatching'], ['files', 'Partly off for dispatching']]);
      assert.match(collect(v.tree).join(' '), /As the dispatcher it does not search the web, run commands/);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-tool'] === 'bash').length, 1, 'the per-tool list marks it too');
      // Commands back on: through routerAllow; writing files back on: its own link.
      click(v.tree, 'data-dsh-bots-ability-switch', 'code');
      await v.rerender(1);
      click(v.tree, 'data-dsh-bots-router-allow', 'files');
      await v.rerender(1);
      assert.deepEqual(rows(), [['web', true], ['code', true], ['plugins', true], ['files', true]]);
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-router-allowed']).map((n) => n.props['data-dsh-bots-router-allowed']), ['code', 'files']);
      click(v.tree, 'data-dsh-bots-save');
      await v.rerender();
      assert.deepEqual(v.posts.find((p) => p.path.endsWith('/save')).body.bot.tools, { deny: [], routerAllow: ['bash', 'edit', 'write'] });
      v.hooks.runCleanups();
    });
    // Allowed back already: switching it off again only drops it from routerAllow (working alone keeps it).
    await withTaskState({ bots: [{ tools: { deny: [], routerAllow: ['bash'] } }] }, async () => {
      const v = await openTab('profile', 'bot-a');
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ability'] === 'code')[0].props['data-on'], true);
      click(v.tree, 'data-dsh-bots-ability-switch', 'code');
      await v.rerender(1);
      click(v.tree, 'data-dsh-bots-save');
      await v.rerender();
      assert.deepEqual(v.posts.find((p) => p.path.endsWith('/save')).body.bot.tools, { deny: [], routerAllow: [] });
      v.hooks.runCleanups();
    });
    // Every other bot sees the abilities as before.
    const b = await openTab('profile', 'bot-b');
    assert.equal(findAll(b.tree, (n) => n.props['data-dsh-bots-router-off'] || n.props['data-dsh-bots-router-allowed']).length, 0);
    assert.deepEqual(findAll(b.tree, (n) => n.props['data-dsh-bots-ability']).map((n) => n.props['data-on']), [true, true, true, true]);
    b.hooks.runCleanups();
    // The Host's own list wins when the catalog has one.
    CATALOG.routerDeny = ['bash'];
    try {
      await withTaskState({ bots: [{ tools: { deny: [] } }] }, async () => {
        const v = await openTab('profile', 'bot-a');
        assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-router-off']).map((n) => n.props['data-dsh-bots-router-off']), ['code']);
        v.hooks.runCleanups();
      });
    } finally {
      delete CATALOG.routerDeny;
    }
  } finally {
    CATALOG.abilities = saved;
  }
});

test('settings: concurrent tasks, minutes before stuck and hours before archiving save with the rest', async () => {
  const v = await openView('data-dsh-bots-settings');
  const text = collect(v.tree).join(' ');
  assert.match(text, /Tasks worked on at once/);
  assert.match(text, /Minutes before a quiet task counts as stuck/);
  assert.match(text, /Hours before a finished task’s conversation is archived/);
  const field = (name) => findAll(v.tree, (n) => n.props['data-dsh-bots-setting'] === name)[0];
  assert.deepEqual(['maxWorking', 'stallMinutes', 'archiveHours'].map((k) => field(k).props.value), [4, 20, 24], 'the Host defaults when settings have none');
  field('maxWorking').props.onChange({ target: { value: '6' } });
  field('stallMinutes').props.onChange({ target: { value: '' } });
  field('archiveHours').props.onChange({ target: { value: '0' } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-settings-save');
  await v.rerender();
  const post = v.posts.find((p) => p.path.endsWith('/settings'));
  assert.deepEqual(post.body.patch.tickets, { maxWorking: 6, stallMinutes: 20, archiveHours: 0 });
  assert.deepEqual(post.body.patch.topics, { idleHours: 6, maxContextK: 128 });
  assert.equal('dispatcher' in post.body.patch, false, 'there is no dispatcher mode to save');
  v.hooks.runCleanups();
});

test('0.26.1: a dispatcher still in its default words of another language is asked for the panel language, once', async () => {
  for (const [deskLangs, asks] of [[['zh'], true], [['mixed'], true], [['en'], false], [[], false]]) {
    await withTaskState({ state: { deskLangs } }, async () => {
      const { exports, hooks } = await loadClient();
      const { ctx, seen } = fakeContext();
      exports.apply(ctx);
      const posts = mockFetch();
      const panel = seen.slots.find((s) => s.options.name === 'main').component;
      await renderSettled(panel, {}, hooks);
      const sent = posts.filter((p) => p.path === '/__dsh_bots/desk/language');
      assert.equal(sent.length, asks ? 1 : 0, JSON.stringify(deskLangs));
      if (asks) assert.deepEqual(sent[0].body, { lang: 'en' });
      hooks.runCleanups();
    });
  }
});

test('the router notice shows once, opens the dispatcher, and is dismissed through its route', async () => {
  await withTaskState({ state: { routerNoticePending: true } }, async () => {
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext();
    exports.apply(ctx);
    const posts = mockFetch();
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    let tree = await renderSettled(panel, {}, hooks);
    const [notice] = findAll(tree, (n) => n.props['data-dsh-bots-router-notice']);
    assert.ok(notice);
    const words = collect(notice).join(' ');
    assert.match(words, /Your dispatcher now hands out the work/);
    assert.match(words, /turn that ability on under Abilities on its profile/);
    // Two sentences: what changed, and where to switch back.
    for (const lang of ['en', 'zh']) assert.equal(seen.locale.dict[lang].routerNoticeBody.split(/(?<=[.。])\s*/).filter(Boolean).length, 2, lang);
    click(tree, 'data-dsh-bots-router-notice-open');
    hooks.rewind();
    tree = panel({});
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-tab'] === 'profile')[0].props['data-active'], true);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-detail'] === 'bot-a').length, 1);
    click(tree, 'data-dsh-bots-router-notice-dismiss');
    await flush();
    hooks.rewind();
    tree = panel({});
    assert.ok(posts.some((p) => p.path === '/__dsh_bots/router-notice/dismiss'));
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-router-notice']).length, 0);
    hooks.runCleanups();
  });
  // Without the flag: no notice.
  const v = await openView('data-dsh-bots-usage-entry');
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-notice']).length, 0);
  v.hooks.runCleanups();
});

test('a team hired before its lead existed is offered it once: Add hires it, No thanks dismisses it', async () => {
  const offer = { team: 'opc', name: { en: 'One-person company', zh: '一人公司' }, lead: { key: 'ops', handle: 'compass', name: { en: 'Compass', zh: 'Compass 运营' }, bio: { en: 'Operations lead: keeps the plan.', zh: '运营负责人：定计划。' }, color: '#7c5cff', tasks: [{ en: 'Inbox sweep', zh: '收件箱巡检' }, { en: 'Weekly numbers', zh: '每周数据' }] } };
  for (const [button, path, body] of [
    ['data-dsh-bots-lead-offer-add', '/__dsh_bots/teams/add-lead', { team: 'opc', lang: 'en' }],
    ['data-dsh-bots-lead-offer-dismiss', '/__dsh_bots/teams/add-lead/dismiss', { team: 'opc' }],
  ]) {
    await withTaskState({ state: { leadOffers: [offer] } }, async () => {
      const { exports, hooks } = await loadClient();
      const { ctx, seen } = fakeContext();
      exports.apply(ctx);
      const posts = mockFetch();
      const panel = seen.slots.find((s) => s.options.name === 'main').component;
      let tree = await renderSettled(panel, {}, hooks);
      const [notice] = findAll(tree, (n) => n.props['data-dsh-bots-lead-offer'] === 'opc');
      assert.match(collect(notice).join(' '), /One-person company now has a lead/);
      assert.match(collect(notice).join(' '), /Compass: Operations lead: keeps the plan\. It runs the team's routines \(Inbox sweep, Weekly numbers\) in place of the dispatcher/);
      click(tree, button, 'opc');
      await flush();
      await flush();
      hooks.rewind();
      tree = panel({});
      assert.deepEqual(posts.find((p) => p.path === path)?.body, body);
      assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-lead-offer']).length, 0, 'gone at once');
      hooks.runCleanups();
    });
  }
});

test('the old-leads notice names the leads, and Remove deletes them before it is dismissed', async () => {
  await withTaskState({ state: { oldLeads: [{ id: 'bot-b', name: 'Bob', handle: 'bob', team: 'opc' }] } }, async () => {
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext();
    exports.apply(ctx);
    const posts = mockFetch();
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    let tree = await renderSettled(panel, {}, hooks);
    const [notice] = findAll(tree, (n) => n.props['data-dsh-bots-old-leads']);
    assert.match(collect(notice).join(' '), /Ada hands out the work of every team, so Bob \(@bob\), hired as a team lead/);
    click(tree, 'data-dsh-bots-old-leads-remove');
    await flush();
    await flush();
    hooks.rewind();
    tree = panel({});
    const sent = posts.map((p) => p.path);
    assert.ok(sent.indexOf('/__dsh_bots/delete') >= 0 && sent.indexOf('/__dsh_bots/delete') < sent.indexOf('/__dsh_bots/lead-notice/dismiss'));
    assert.deepEqual(posts.find((p) => p.path === '/__dsh_bots/delete').body, { id: 'bot-b' });
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-old-leads']).length, 0);
    hooks.runCleanups();
  });
});

test('usage: a by-task table, and the old task counts read as runs', async () => {
  USAGE.tickets = [{ id: 'tquestion', title: 'Which logo do you prefer?', bot: 'bot-b', stage: 'question', runs: 2, tokens: 15_000, cost: { USD: 0.025 } }];
  USAGE.tasks[1].ticket = 'tworking1';
  try {
    const v = await openView('data-dsh-bots-usage-entry');
    const text = collect(v.tree).join(' ');
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-tile'] === 'runs')[0]).join(' '), /Runs 7/);
    assert.match(text, /Recent runs/);
    assert.match(text, /By task/);
    assert.doesNotMatch(text, /Recent tasks/);
    const bots = findAll(v.tree, (n) => n.props['data-dsh-bots-usage-bots'])[0];
    assert.match(collect(bots.children.find((c) => c.type === 'thead')).join(' '), /Bot Runs Tokens Cost/);
    const [row] = findAll(v.tree, (n) => n.props['data-dsh-bots-usage-ticket'] === 'tquestion');
    assert.match(collect(row).join(' '), /Which logo do you prefer\? Needs your answer Bob 2 15K \$0\.025/);
    // A run that belongs to a task links to it; a task row opens it.
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-usage-run-task'] === 'tworking1').length, 1);
    row.props.onClick();
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tquestion').length, 1);
    v.hooks.runCleanups();
  } finally {
    delete USAGE.tickets;
    delete USAGE.tasks[1].ticket;
  }
  // zh: runs are 回合, by task is 按任务.
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const zh = seen.locale.dict.zh;
  assert.equal(zh.tileRuns, '回合');
  assert.equal(zh.recentRuns, '最近的回合');
  assert.equal(zh.byTask, '按任务');
  assert.equal(zh.tasks, '任务');
});

test('chat: a delegation is one line that opens its task; a report shows its status', async () => {
  await withFixtures(() => {
    MESSAGES.push(
      { id: 'm6', from: 'bot-a', to: 'bot-b', text: 'Draw two logos and ask Kada', at: Date.now() - 4_000, kind: 'dm', ticket: 'tquestion' },
      { id: 'm7', from: 'bot-b', to: 'bot-a', text: 'Blue or green?', at: Date.now() - 2_000, kind: 'dm', ticket: 'tquestion', status: 'question' },
    );
  }, async () => {
    const v = await openTab('chat', 'bot-a');
    await v.rerender();
    const [card] = findAll(v.tree, (n) => n.props['data-dsh-bots-task-card'] === 'tquestion');
    assert.ok(card, 'the delegation is a row that links to its task');
    const words = collect(card).join(' ');
    assert.match(words, /^AD Ada .*Bob Which logo do you prefer\? Needs your answer \d/, 'who to whom, the title from the Host, its stage, the time');
    assert.equal(card.type, 'button');
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-report']).map((n) => n.props['data-dsh-bots-report']), ['question']);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-task-card']).length, 1, 'a report is not a second card');
    card.props.onClick({ stopPropagation() {} });
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tquestion').length, 1);
    // The activity view marks the same two messages.
    click(v.tree, 'data-dsh-bots-activity');
    await v.rerender();
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-event-task']).map((n) => n.props['data-dsh-bots-event-task']), ['tquestion', 'tquestion']);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-report'] === 'question').length, 1);
    v.hooks.runCleanups();
  });
});

test('the conversation: bot_send_message shows the task it opened, a report its status; a task conversation’s badge opens the task', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  mockFetch();
  const view = seen.slots.find((s) => s.options.name === 'tool.call.toolview' && s.options.key === 'bot_send_message').component;
  const meta = { to: { id: 'bot-b', name: 'Bob', handle: 'bob', avatar: BOTS[1].avatar }, from: { id: 'bot-a', name: 'Ada', handle: 'ada', avatar: BOTS[0].avatar }, ticket: { id: 'tqueued01', title: 'Translate the docs' }, stage: 'queued' };
  hooks.reset();
  let tree = view({ phase: 'result', block: { callId: 'c2', call: { argsRaw: '{"to":"@bob","text":"Translate the docs into German"}' }, content: [{ type: 'text', text: 'Task tqueued01 opened' }], isError: false, meta } });
  const [card] = findAll(tree, (n) => n.props['data-dsh-bots-task-card'] === 'tqueued01');
  assert.match(collect(card).join(' '), /Translate the docs .*Task · Bob .*Queued/);
  card.props.onClick({ stopPropagation() {} });
  assert.deepEqual(seen.selected, ['bots'], 'it opens the panel on the task');
  // A status the tool ignored makes no report of it.
  hooks.reset();
  tree = view({ phase: 'result', block: { callId: 'c4', call: { argsRaw: '{"to":"@bob","text":"Translate the docs into German","status":"progress"}' }, content: [], isError: false, meta: { ...meta, statusIgnored: true } } });
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-report']).length, 0);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-task-card'] === 'tqueued01').length, 1);
  hooks.reset();
  tree = view({ phase: 'result', block: { callId: 'c3', call: { argsRaw: '{"status":"done","text":"All translated."}' }, content: [], isError: false, meta: { from: meta.to, ticket: 'tqueued01' } } });
  assert.match(collect(tree).join(' '), /Report/);
  assert.deepEqual(findAll(tree, (n) => n.props['data-dsh-bots-report']).map((n) => n.props['data-dsh-bots-report']), ['done']);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-task-card']).length, 0);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-report-task'] === 'tqueued01').length, 1);

  const badge = seen.slots.find((s) => s.options.name === 'conversation.session.header.utilities').component;
  hooks.reset();
  badge({ sessionId: 'ticket-tquestion' });
  await flush();
  await flush();
  hooks.rewind();
  const b = badge({ sessionId: 'ticket-tquestion' });
  assert.equal(b.props['data-dsh-bots-badge'], 'bot-b', 'the bot from the task when the session map lacks it');
  assert.equal(b.props['data-dsh-bots-badge-task'], 'tquestion');
  assert.match(b.props.title, /A task of Bob: Which logo do you prefer\?/);
  b.props.onClick();
  assert.deepEqual(seen.selected, ['bots', 'bots']);
  hooks.runCleanups();
});

// --- what the Host emits since the Thread routing (PLAN-0.8 §13) -------------------------------

test('a dispatcher alone works by itself: no router-only tools or notice until the team has a teammate', async () => {
  await withTaskState({ state: { routerActive: false, routerNoticePending: true }, bots: [{ tools: { deny: [] } }] }, async () => {
    const v = await openTab('profile', 'bot-a');
    // Alone, it keeps every tool: nothing is marked off for a router, and no light-model hint.
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-off'] || n.props['data-dsh-bots-router-allowed'] || n.props['data-dsh-bots-router-tool']).length, 0);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ability'] === 'code')[0].props['data-on'], true);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-model-hint']).length, 0);
    assert.doesNotMatch(collect(v.tree).join(' '), /As the dispatcher it does not search the web, run commands/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-notice']).length, 0, 'the notice waits until it applies');
    v.hooks.runCleanups();
  });
  // With a teammate it routes: the router's view of its tools, and the notice.
  await withTaskState({ state: { routerActive: true, routerNoticePending: true }, bots: [{ tools: { deny: [] } }] }, async () => {
    const v = await openTab('profile', 'bot-a');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-model-hint']).length, 1);
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-router-off']).map((n) => n.props['data-dsh-bots-router-off']), ['code']);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-router-notice']).length, 1);
    v.hooks.runCleanups();
  });
});

const TG1 = 'telegram:bot-a/tg1:42';
const TG2 = 'telegram:bot-a/tg1:77';
const SL = 'slack:bot-a/sl1:C042:1700000000.0001';
const DC = 'discord:bot-a/dc1:998877';

test('chat: with several chats in a turn, the plain reply says it reached none of them and each bot_reply names its chat', async () => {
  const now = Date.now();
  await withFixtures(() => {
    MESSAGES.push(
      { id: 'm10', from: 'user', to: 'bot-a', text: 'Book the flights', at: now - 9_000, kind: 'user', via: 'telegram', who: 'Kada', thread: TG1 },
      { id: 'm11', from: 'user', to: 'bot-a', text: 'Book the hotel', at: now - 8_500, kind: 'user', via: 'telegram', who: 'Lin', thread: TG2 },
      { id: 'm12', from: 'user', to: 'bot-a', text: 'And the car', at: now - 8_000, kind: 'user', via: 'slack', who: 'Bob', thread: SL },
      { id: 'm13', from: 'bot-a', to: 'user', text: 'All three are on their way.', at: now - 7_000, kind: 'reply', thread: 'panel:sess-a', notSent: true, choices: [TG1, TG2, SL, DC] },
      { id: 'm14', from: 'bot-a', to: 'user', text: 'Flights booked.', at: now - 6_000, kind: 'reply', via: 'telegram', thread: TG1 },
      { id: 'm15', from: 'bot-a', to: 'user', text: 'Hotel booked.', at: now - 5_500, kind: 'reply', via: 'telegram', thread: TG2 },
      { id: 'm16', from: 'bot-a', to: 'user', text: 'Car booked.', at: now - 5_000, kind: 'reply', via: 'slack', thread: SL },
    );
  }, async () => {
    const v = await openTab('chat', 'bot-a');
    // Two chats of the same app keep their own headers, so every answer shows where it went.
    const marks = findAll(v.tree, (n) => n.props['data-dsh-bots-via']).map((n) => collect(n).join(''));
    assert.deepEqual(marks, ['Telegram · Kada', 'Telegram · Lin', 'Slack · Bob', '→ Telegram · Kada', '→ Telegram · Lin', '→ Slack · Bob · thread']);
    const notSent = findAll(v.tree, (n) => n.props['data-dsh-bots-not-sent']);
    assert.equal(notSent.length, 1);
    // A chat nobody in the timeline wrote from reads by its id.
    assert.equal(collect(notSent[0]).join(''), 'Not sent to any chat: this turn involved several (Telegram · Kada, Telegram · Lin, Slack · Bob · thread, Discord · 998877).');
    // The activity view marks the same.
    click(v.tree, 'data-dsh-bots-activity');
    await v.rerender();
    const [badge] = findAll(v.tree, (n) => n.props['data-dsh-bots-not-sent']);
    assert.equal(collect(badge).join(''), 'Not sent');
    assert.equal(badge.props.title, 'Telegram · Kada, Telegram · Lin, Slack · Bob · thread, Discord · 998877');
    const sent = findAll(v.tree, (n) => n.props['data-dsh-bots-event'] === 'reply' && findAll(n, (x) => x.props['data-dsh-bots-via']).length).map((n) => collect(findAll(n, (x) => x.props['data-dsh-bots-via'])[0]).join(''));
    assert.deepEqual(sent, ['Slack · Bob · thread', 'Telegram · Lin', 'Telegram · Kada']);
    v.hooks.runCleanups();
  });
});

test('chat: a turn the model could not finish shows the Host’s notice in the error colour, and the activity view marks it failed (0.16.1)', async () => {
  const now = Date.now();
  await withFixtures(() => {
    MESSAGES.push(
      { id: 'm17', from: 'user', to: 'bot-a', text: 'Plan the release', at: now - 9_000, kind: 'user', thread: 'panel:sess-a' },
      { id: 'm18', from: 'bot-a', to: 'user', chat: 'bot-a', text: "Couldn't reply: the model call failed (Connection error.). Send it again in a moment.", at: now - 8_000, kind: 'reply', error: 'Connection error.', thread: 'panel:sess-a' },
      { id: 'm19', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'Here is the plan.', at: now - 7_000, kind: 'reply', thread: 'panel:sess-a' },
    );
  }, async () => {
    const v = await openTab('chat', 'bot-a');
    const failed = findAll(v.tree, (n) => n.props['data-dsh-bots-turn-failed']);
    assert.equal(failed.length, 1);
    assert.equal(failed[0].props['data-dsh-bots-turn-failed'], 'm18');
    assert.match(collect(failed[0]).join(''), /Connection error\./);
    // The notice is no Markdown answer; an ordinary answer keeps its body.
    const row = (id) => findAll(v.tree, (n) => n.props['data-dsh-bots-msg-id'] === id)[0];
    assert.equal(findAll(row('m18'), (n) => n.props['data-dsh-bots-reply-text']).length, 0);
    assert.equal(findAll(row('m19'), (n) => n.props['data-dsh-bots-reply-text']).length, 1);
    click(v.tree, 'data-dsh-bots-activity');
    await v.rerender();
    const [badge] = findAll(v.tree, (n) => n.props['data-dsh-bots-turn-failed']);
    assert.equal(collect(badge).join(''), 'Failed');
    assert.equal(badge.props.title, 'Connection error.');
    v.hooks.runCleanups();
  });
});

test('chat: a follow-up that went straight to a task links to it; a stuck or failed notice shows the task’s stage', async () => {
  const now = Date.now();
  await withFixtures(() => {
    MESSAGES.push(
      { id: 'm20', from: 'user', to: 'bot-b', text: 'Green, please', at: now - 6_000, kind: 'user', via: 'telegram', who: 'Kada', thread: TG1, ticket: 'tquestion' },
      { id: 'm21', from: 'bot-b', to: 'bot-a', text: 'Task tworking1 stalled: no report after a status check.', at: now - 4_000, kind: 'dm', ticket: 'tworking1', status: 'stalled' },
      { id: 'm22', from: 'bot-b', to: 'bot-a', text: 'Task tfailed01 failed: Connection refused (3 tries).', at: now - 3_000, kind: 'dm', ticket: 'tfailed01', status: 'failed' },
      // A task you asked for yourself: the notice is to you.
      { id: 'm23', from: 'bot-c', to: 'user', text: 'Task tstalled1 stalled: no report after a status check.', at: now - 2_000, kind: 'dm', ticket: 'tstalled1', status: 'stalled' },
    );
  }, async () => {
    const v = await openTab('chat', 'bot-b');
    await v.rerender();
    const [link] = findAll(v.tree, (n) => n.props['data-dsh-bots-report-task'] === 'tquestion');
    assert.equal(collect(link).join(''), 'Went to its task');
    assert.match(link.props.title, /goes straight to that task/);
    // Notices: the stage of a task and a link to it, not a delegation card or a report.
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-stage']).map((n) => [n.props['data-dsh-bots-stage'], collect(n).join('')]), [['stalled', 'Stuck'], ['failed', 'Failed'], ['stalled', 'Stuck']]);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-task-card']).length, 0);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-report']).length, 0);
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-report-task']).map((n) => n.props['data-dsh-bots-report-task']), ['tquestion', 'tworking1', 'tfailed01', 'tstalled1']);
    link.props.onClick();
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tquestion').length, 1);
    // The activity view shows the stages too.
    click(v.tree, 'data-dsh-bots-activity');
    await v.rerender();
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-stage']).map((n) => n.props['data-dsh-bots-stage']), ['stalled', 'failed', 'stalled']);
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-event-task']).map((n) => n.props['data-dsh-bots-event-task']), ['tstalled1', 'tfailed01', 'tworking1', 'tquestion']);
    v.hooks.runCleanups();
  });
});

// --- bot-to-bot detail, replies, live status -----------------------------------------------------

/** Patch the fixtures' state and bots for one test, then put them back. */
async function withLive(patch, fn) {
  const saved = { state: { ...STATE }, bots: BOTS.map((b) => ({ ...b })) };
  Object.assign(STATE, patch.state ?? {});
  (patch.bots ?? []).forEach((p, i) => p && Object.assign(BOTS[i], p));
  try {
    await fn();
  } finally {
    for (const k of Object.keys(STATE)) if (!(k in saved.state)) delete STATE[k];
    Object.assign(STATE, saved.state);
    BOTS.forEach((b, i) => {
      for (const k of Object.keys(b)) if (!(k in saved.bots[i])) delete b[k];
      Object.assign(b, saved.bots[i]);
    });
  }
}
const DELEGATIONS = () => {
  const now = Date.now();
  MESSAGES.push(
    { id: 'm30', from: 'bot-a', to: 'bot-b', text: 'Fix the login bug\nIt fails on Safari only; the cookie may lack SameSite.\nDeploy when green.', at: now - 5_000, kind: 'dm', ticket: 'tworking1' },
    { id: 'm31', from: 'bot-a', to: 'bot-c', text: 'Translate the docs into German.', at: now - 4_000, kind: 'dm', ticket: 'tqueued01' },
    { id: 'm32', from: 'bot-b', to: 'bot-a', text: 'Found the cause. The cookie had no SameSite flag.', at: now - 3_000, kind: 'dm', ticket: 'tworking1', status: 'progress' },
    { id: 'm33', from: 'bot-a', to: 'user', text: 'Two tasks are out: **Bob** fixes the login bug, 研究员 translates the docs.', at: now - 2_000, kind: 'reply' },
  );
};

test('chat: what bots say to each other runs as one compact group; Short adds two lines, Full the whole message and its task card', async () => {
  await withFixtures(DELEGATIONS, async () => {
    const v = await openTab('chat', 'bot-a');
    await v.rerender();
    // One line (the default): consecutive messages between bots are one group of rows, no nested task cards.
    let groups = findAll(v.tree, (n) => n.props['data-dsh-bots-traffic']);
    assert.deepEqual(groups.map((g) => [g.props['data-dsh-bots-traffic'], g.props['data-level']]), [[1, 'line'], [3, 'line']]);
    const rows = findAll(groups[1], (n) => n.props.className === 'dshb-tline');
    assert.deepEqual(rows.map((r) => collect(findAll(r, (n) => n.props['data-dsh-bots-subject'])[0]).join('')), ['Fix the login bug', 'Translate the docs', 'Found the cause.']);
    assert.equal(findAll(groups[1], (n) => n.props['data-dsh-bots-short']).length, 0);
    assert.equal(findAll(groups[1], (n) => n.props['data-dsh-bots-task-card']).length, 2, 'the rows themselves link to the tasks');
    assert.equal(findAll(groups[1], (n) => n.props['data-dsh-bots-task-card'] && n.type !== 'button').length, 0);
    assert.deepEqual(findAll(groups[1], (n) => n.props['data-dsh-bots-report']).map((n) => n.props['data-dsh-bots-report']), ['progress']);
    // The time shows once for a run in the same minute.
    assert.ok(findAll(groups[1], (n) => n.props.className === 'dshb-ttime').filter((n) => collect(n).join('') !== '').length <= 2);
    // A DM without a task unfolds where it is.
    const dm = findAll(groups[0], (n) => n.props['data-dsh-bots-expand'])[0];
    dm.props.onClick({ stopPropagation() {} });
    await v.rerender();
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-traffic'])[0]).join(' '), /Please write the code/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-traffic'])[0].children[0].props['data-level'], 'full');
    // The reply to you is no box: full-strength text, as in the main conversation.
    const [reply] = findAll(v.tree, (n) => n.props['data-dsh-bots-reply-text']);
    assert.equal(reply.props.className, 'dshb-reply');
    assert.equal(reply.props.style, undefined);
    assert.match(source, /\.dshb-reply\{font-size:\$\{FONT\};line-height:1\.65;color:\$\{C\.primary\}/);
    v.hooks.runCleanups();
  });
  await withLive({ state: { display: { botMessages: 'short' } } }, () =>
    withFixtures(DELEGATIONS, async () => {
      const v = await openTab('chat', 'bot-a');
      await v.rerender();
      const group = findAll(v.tree, (n) => n.props['data-dsh-bots-traffic'])[1];
      assert.equal(group.props['data-level'], 'short');
      // The text's first lines under each row; the row names a title only when the text does not start with it.
      assert.deepEqual(findAll(group, (n) => n.props['data-dsh-bots-short']).map((n) => collect(n).join('').slice(0, 30)), ['Fix the login bug\nIt fails on ', 'Translate the docs into German', 'Found the cause. The cookie ha']);
      assert.deepEqual(findAll(group, (n) => n.props['data-dsh-bots-subject']).map((n) => collect(n).join('')), ['', '', '']);
      v.hooks.runCleanups();
    }),
  );
  await withLive({ state: { display: { botMessages: 'full' } } }, () =>
    withFixtures(DELEGATIONS, async () => {
      const v = await openTab('chat', 'bot-a');
      await v.rerender();
      const group = findAll(v.tree, (n) => n.props['data-dsh-bots-traffic'])[1];
      assert.equal(group.props['data-level'], 'full');
      // The task card is back for a delegation, and the whole text; a report links to its task.
      assert.deepEqual(findAll(group, (n) => n.props['data-dsh-bots-task-card']).map((n) => n.props['data-dsh-bots-task-card']), ['tworking1', 'tqueued01']);
      assert.match(collect(group).join(' '), /Deploy when green/);
      assert.deepEqual(findAll(group, (n) => n.props['data-dsh-bots-report-task']).map((n) => n.props['data-dsh-bots-report-task']), ['tworking1']);
      v.hooks.runCleanups();
    }),
  );
});

test('chat: a message added to a task opened earlier shows its own words, marked Added, not the task a second time', async () => {
  const ADDITIONS = () => {
    const now = Date.now();
    MESSAGES.push(
      { id: 'm40', from: 'bot-a', to: 'bot-b', text: 'Fix the login bug\nIt fails on Safari only.', at: now - 5_000, kind: 'dm', ticket: 'tworking1' },
      // Logged before the Host marked additions: told apart by coming after the task's opening.
      { id: 'm41', from: 'bot-a', to: 'bot-b', text: 'Check Firefox too. It may be the same cookie.', at: now - 4_000, kind: 'dm', ticket: 'tworking1' },
      { id: 'm42', from: 'bot-a', to: 'bot-b', text: 'The person says it is urgent.', at: now - 3_000, kind: 'dm', ticket: 'tworking1', added: true },
      { id: 'm43', from: 'bot-b', to: 'bot-a', text: 'Found the cause.', at: now - 2_000, kind: 'dm', ticket: 'tworking1', status: 'progress' },
    );
  };
  await withFixtures(ADDITIONS, async () => {
    const v = await openTab('chat', 'bot-a');
    await v.rerender();
    // One row is the task; the two additions name what was added, and the report stays a report.
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-task-card'] === 'tworking1').length, 1);
    const adds = findAll(v.tree, (n) => n.props['data-dsh-bots-added-task'] === 'tworking1');
    assert.deepEqual(adds.map((r) => collect(findAll(r, (n) => n.props['data-dsh-bots-subject'])[0]).join('')), ['Check Firefox too.', 'The person says it is urgent.']);
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-added'] === 'tworking1').map((n) => collect(n).join('')), ['Added', 'Added']);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-added-task'] && findAll(n, (c) => c.props['data-dsh-bots-live'] || c.props['data-dsh-bots-stage']).length > 0).length, 0, 'an addition carries no stage of its own');
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-report']).map((n) => n.props['data-dsh-bots-report']), ['progress']);
    // It opens its task.
    adds[0].props.onClick({ stopPropagation() {} });
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tworking1').length, 1);
    v.hooks.runCleanups();
  });
  await withLive({ state: { display: { botMessages: 'full' } } }, () =>
    withFixtures(ADDITIONS, async () => {
      const v = await openTab('chat', 'bot-a');
      await v.rerender();
      // In full: the task card once, the added words in whole, and a link to the task.
      assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-task-card']).map((n) => n.props['data-dsh-bots-task-card']), ['tworking1']);
      assert.match(collect(v.tree).join(' '), /It may be the same cookie\./);
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-added-task'] === 'tworking1' && n.type === 'button').length, 2);
      v.hooks.runCleanups();
    }),
  );
});

test('chat: a task waiting for the person says it asks them, before what it last ran', async () => {
  const now = Date.now();
  const task = { kind: 'tool', tool: 'write', detail: 'SKILL.md', startedAt: now - 60_000, stepAt: now - 55_000, steps: 4, botId: 'bot-b', title: 'Fix the login bug' };
  const row = TICKETS.find((r) => r.id === 'tworking1');
  row.asking = true;
  try {
    for (const level of ['line', 'full']) {
      await withLive({ state: { at: now, taskActivity: { tworking1: task }, display: { botMessages: level } } }, () =>
        withFixtures(DELEGATIONS, async () => {
          const v = await openTab('chat', 'bot-a');
          await v.rerender();
          const [line] = findAll(v.tree, (n) => n.props.className === 'dshb-tline' && findAll(n, (c) => c.props['data-dsh-bots-task-asking'] === 'tworking1').length > 0);
          assert.ok(line, `${level}: the row says the task asks you`);
          assert.equal(findAll(line, (n) => n.props['data-dsh-bots-live'] === 'chip').length, 0, `${level}: not that it is still writing`);
          v.hooks.runCleanups();
        }),
      );
    }
  } finally {
    delete row.asking;
  }
});

test('settings: messages between bots take one of three levels and save with the rest', async () => {
  const v = await openView('data-dsh-bots-settings');
  assert.match(collect(v.tree).join(' '), /Messages between bots/);
  const choice = () => findAll(v.tree, (n) => n.props['data-dsh-bots-bot-messages']).map((n) => [n.props['data-dsh-bots-bot-messages'], n.props['data-active'], collect(n).join('')]);
  assert.deepEqual(choice(), [['line', true, 'One line'], ['short', false, 'Short'], ['full', false, 'Full']], 'one line when the Host has none');
  click(v.tree, 'data-dsh-bots-bot-messages', 'short');
  await v.rerender(1);
  assert.deepEqual(choice().map((c) => c[1]), [false, true, false]);
  assert.match(collect(v.tree).join(' '), /first two lines/);
  click(v.tree, 'data-dsh-bots-settings-save');
  await v.rerender();
  const post = v.posts.find((p) => p.path.endsWith('/settings'));
  assert.deepEqual(post.body.patch.display, { botMessages: 'short' });
  v.hooks.runCleanups();
});

test('live status: the working row, the list, the tasks and a delegation say what runs now, and its time ticks', async () => {
  const now = Date.now();
  const home = { kind: 'tool', tool: 'bash', detail: 'npm test', startedAt: now - 65_000, stepAt: now - 42_000, steps: 3 };
  const task = { kind: 'thinking', startedAt: now - 20_000, stepAt: now - 5_000, steps: 2, botId: 'bot-b', title: 'Fix the login bug' };
  await withLive({ state: { at: now, taskActivity: { tworking1: task } }, bots: [{ status: 'running', activity: home }, { status: 'idle', avatarPending: true }] }, () =>
    withFixtures(DELEGATIONS, async () => {
      const v = await openTab('chat', 'bot-a');
      await v.rerender();
      // The chat's working row: who, what it runs (the command set off as code), for how long, then the step and the turn's time.
      const [row] = findAll(v.tree, (n) => n.props['data-dsh-bots-working'] === 'bot-a');
      assert.ok(row);
      const words = collect(row).join('');
      assert.match(words, /^ADAdaRunning npm test · 4[23]s/);
      assert.match(words, /step 3 · 1m 0[56]s so farStop$/);
      assert.equal(collect(findAll(row, (n) => n.props.className === 'dshb-act-code')[0]).join(''), 'npm test');
      // The list: a bot at work says what it does; one working on a task says what the task does; a picture being drawn turns on its avatar.
      const rail = (id) => findAll(v.tree, (n) => n.props['data-dsh-bots-row'] === id)[0];
      assert.match(collect(findAll(rail('bot-a'), (n) => n.props['data-dsh-bots-row-live'] === 'home')[0]).join(''), /^Running npm test· 4[23]s$/);
      assert.match(collect(findAll(rail('bot-b'), (n) => n.props['data-dsh-bots-row-live'] === 'task')[0]).join(''), /^Thinking· [56]s$/);
      assert.equal(findAll(rail('bot-b'), (n) => n.props['data-dsh-bots-avatar-pending']).length, 1);
      assert.equal(findAll(rail('bot-b'), (n) => n.props['data-dsh-bots-status'] === 'running').length, 1, 'working on a task is working');
      // The delegation's stage is alive while its task runs.
      const [chip] = findAll(v.tree, (n) => n.props['data-dsh-bots-live'] === 'chip');
      assert.match(collect(chip).join(''), /^Thinking[56]s$/);
      // The Tasks view: the working task's last line.
      click(v.tree, 'data-dsh-bots-tasks-entry');
      await v.rerender();
      assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-task-live'] === 'tworking1')[0]).join(''), /^Thinking· [56]s$/);
      v.hooks.runCleanups();
    }),
  );
});

test('live status recognizes memory tools in new and older sessions', async () => {
  for (const prefix of ['bots_', '']) {
    for (const [name, label] of [['memory_search', 'act_memory'], ['memory_save', 'act_remember'], ['memory_forget', 'act_remember']]) {
      const tool = prefix + name;
      await withLive({ bots: [{ status: 'running', activity: { kind: 'tool', tool, detail: 'review day' } }] }, async () => {
        const v = await openTab('chat', 'bot-a');
        assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-act'] === label).length, tool);
        v.hooks.runCleanups();
      });
    }
  }
});

test('live words: each kind of tool reads as what it does, in English and Chinese', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const acts = Object.keys(en).filter((k) => k.startsWith('act_'));
  assert.ok(acts.length >= 30);
  for (const k of [...acts, 'workingPlain', 'liveTotal', 'liveStepsShow', 'liveStepsHide', 'liveStepsEmpty', 'liveStepsEnded', 'liveStepsFailed', 'liveStepsTruncated', 'elapsedSubS', 'elapsedS', 'elapsedM', 'elapsedH', 'avatarDrawing', 'setChat', 'setBotMessages', 'botMessages_line', 'botMessages_short', 'botMessages_full', 'setBotMessagesHint_line', 'setBotMessagesHint_short', 'setBotMessagesHint_full']) {
    assert.ok(zh[k] && zh[k] !== en[k], `zh ${k}`);
    if (/\{detail\}/.test(en[k])) assert.match(zh[k], /\{detail\}/, `zh ${k} keeps the detail`);
  }
  const enLocale = JSON.parse(readFileSync(join(root, 'locale', 'en.json'), 'utf8'));
  const zhLocale = JSON.parse(readFileSync(join(root, 'locale', 'zh.json'), 'utf8'));
  for (const k of ['liveStepsShow', 'liveStepsHide', 'liveStepsEmpty', 'liveStepsEnded', 'liveStepsFailed', 'liveStepsTruncated', 'act_code', 'elapsedSubS', 'needAsksShow', 'needAsksHide', 'needTasksClose', 'taskBackToNeed', 'openNeed', 'markDeliveryRead', 'markDeliveryReadHint', 'deliveryMarkedRead', 'jumpToLatest', 'questionChoicesHint']) {
    assert.equal(enLocale[k], en[k], `locale/en.json ${k}`);
    assert.equal(zhLocale[k], zh[k], `locale/zh.json ${k}`);
  }
  // Every kind of tool the client names has its words.
  for (const id of ['run', 'read', 'edit', 'write', 'find', 'search', 'fetch', 'helper', 'skill', 'memory', 'recall']) assert.ok(en[`act_${id}`] && en[`act_${id}_bare`], id);
  for (const id of ['delegate', 'followup', 'report', 'ask', 'draw', 'remember', 'reply', 'team', 'schedule', 'plan', 'job', 'office', 'code', 'tool', 'thinking', 'writing']) assert.ok(en[`act_${id}`], id);
});

test('task words: every stage, report status and action has English and Chinese', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const keys = [
    ...['question', 'failed', 'stalled', 'queued', 'working', 'done', 'stopped'].map((s) => `stage_${s}`),
    ...['progress', 'done', 'blocked', 'question'].map((s) => `report_${s}`),
    ...['stop', 'retry', 'close', 'ask-again'].map((a) => `taskDid_${a}`),
    'kind_report',
    ...['notSent', 'notSentChats', 'threadPart', 'threadTopic', 'followUpTask', 'followUpHint'],
  ];
  for (const k of keys) {
    assert.ok(en[k], `en ${k}`);
    assert.ok(zh[k] && zh[k] !== en[k], `zh ${k}`);
  }
  // The screen says task, never ticket.
  for (const [k, v] of Object.entries(en)) assert.doesNotMatch(String(v), /ticket/i, k);
  for (const [k, v] of Object.entries(zh)) assert.doesNotMatch(String(v), /ticket|工单/i, k);
});

// --- questions a bot asks (ask_user_question) -------------------------------------------------------

const DB_ASK = { id: 'ask-1', botId: 'bot-a', sessionId: 'sess-a', at: Date.now(), questions: [{ id: 'db', question: 'Which database?', header: 'Storage', detail: 'For the launch site.', options: [{ label: 'Postgres', description: 'A server.' }, { label: 'SQLite' }] }] };
/** The panel with some questions waiting (state `asks`), and what it posted; `answer` replies to the answer route. */
async function withAsks({ asks, rows = {}, answer = () => ({ ok: true }) }, fn) {
  const saved = { asks: STATE.asks, asking: BOTS.map((b) => b.asking), rows: TICKETS.map((r) => r.asking) };
  STATE.asks = asks;
  BOTS.forEach((b) => (b.asking = asks.filter((a) => a.botId === b.id && !a.ticketId).length));
  TICKETS.forEach((r) => (r.asking = rows[r.id]));
  try {
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext();
    exports.apply(ctx);
    const posts = mockFetch();
    const inner = globalThis.fetch;
    globalThis.fetch = async (url, init) => (/\/asks\/[^/]+\/answer$/.test(String(url)) ? (posts.push({ path: String(url), body: JSON.parse(init.body) }), { ok: true, json: async () => answer() }) : inner(url, init));
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    const v = { hooks, posts, seen, tree: await renderSettled(panel, {}, hooks) };
    v.rerender = async (n = 3) => {
      for (let i = 0; i < n; i += 1) {
        hooks.rewind();
        v.tree = panel({});
        await flush();
      }
      hooks.rewind();
      v.tree = panel({});
      return v.tree;
    };
    await fn(v);
    hooks.runCleanups();
  } finally {
    STATE.asks = saved.asks;
    if (saved.asks === undefined) delete STATE.asks;
    BOTS.forEach((b, i) => (saved.asking[i] === undefined ? delete b.asking : (b.asking = saved.asking[i])));
    TICKETS.forEach((r, i) => (saved.rows[i] === undefined ? delete r.asking : (r.asking = saved.rows[i])));
  }
}
const askCard = (tree, id) => findAll(tree, (n) => n.props['data-dsh-bots-ask'] === id)[0];
const askOption = (tree, label) => findAll(tree, (n) => n.props['data-dsh-bots-ask-option'] === label)[0];

test('questions: the bot\'s chat shows its question, one click answers it, and it leaves with the next state', async () => {
  await withAsks({ asks: [DB_ASK] }, async (v) => {
    const [badge] = findAll(v.tree, (n) => n.props['data-dsh-bots-row-asking'] !== undefined);
    assert.equal(badge.props['data-dsh-bots-row-asking'], 1);
    assert.equal(badge.props['aria-label'], '1 waiting for your answer');
    const card = askCard(v.tree, 'ask-1');
    const text = collect(card).join(' ');
    for (const s of ['Ada is asking you', 'Storage', 'Which database?', 'For the launch site.', 'Postgres', 'A server.', 'SQLite']) assert.ok(text.includes(s), s);
    assert.equal(findAll(card, (n) => n.props['data-dsh-bots-ask-submit']).length, 0, 'one single choice needs no Submit');
    assert.equal(askOption(card, 'SQLite').props.role, undefined);
    askOption(v.tree, 'Postgres').props.onClick();
    await v.rerender(0);
    assert.equal(askOption(v.tree, 'Postgres').props.disabled, true, 'disabled while posting');
    delete STATE.asks;
    await v.rerender();
    assert.deepEqual(v.posts.filter((p) => p.path.includes('/asks/')), [{ path: '/__dsh_bots/asks/ask-1/answer', body: { answers: [{ id: 'db', selected: ['Postgres'] }] } }]);
    assert.equal(askCard(v.tree, 'ask-1'), undefined, 'answered: gone');
  });
  // Your own words go as `custom`; a refusal shows its reason and the card stays.
  await withAsks({ asks: [DB_ASK], answer: () => ({ ok: false, reason: 'the question is no longer waiting for an answer' }) }, async (v) => {
    const [other] = findAll(v.tree, (n) => n.props['data-dsh-bots-ask-other'] === 'db');
    assert.equal(other.props.placeholder, 'Or type your own answer');
    other.props.onChange({ target: { value: ' DuckDB ' } });
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-ask-send'] === 'db')[0].props.onClick();
    await v.rerender();
    assert.deepEqual(v.posts.at(-1).body, { answers: [{ id: 'db', selected: [], custom: 'DuckDB' }] });
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-ask-error'])[0]).join(''), /no longer waiting/);
    assert.ok(askCard(v.tree, 'ask-1'));
  });
});

test('approvals: a tool waiting for approval says so on its task, and is allowed once or rejected from the panel', async () => {
  const approval = { id: 'ask-9', botId: 'bot-b', sessionId: 'ticket-tworking1', ticketId: 'tworking1', at: Date.now(), native: true, approval: { tool: 'write', callId: 'c1', display: { en: 'Write SKILL.md outside the workspace', zh: '在工作区外写入 SKILL.md' } }, questions: [{ id: 'c1', question: 'Write SKILL.md outside the workspace' }] };
  const row = TICKETS.find((r) => r.id === 'tworking1');
  row.askingApproval = true;
  try {
    await withAsks({ asks: [approval], rows: { tworking1: true } }, async (v) => {
      click(v.tree, 'data-dsh-bots-tasks-entry');
      await v.rerender();
      assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-task-asking'] === 'tworking1')[0]).join(''), /Needs your approval/);
      click(v.tree, 'data-dsh-bots-task', 'tworking1');
      await v.rerender();
      const card = askCard(v.tree, 'ask-9');
      assert.match(collect(card).join(' '), /Bob is waiting for your approval .*Write SKILL\.md outside the workspace .*Tool: write .*Allowing it lets this one call go ahead/);
      assert.equal(findAll(card, (n) => n.props['data-dsh-bots-ask-option'] !== undefined || n.props['data-dsh-bots-ask-other'] !== undefined).length, 0, 'no options or free text');
      click(v.tree, 'data-dsh-bots-approval-allow', 'ask-9');
      await v.rerender(1);
      assert.match(v.posts.at(-1).path, /\/asks\/ask-9\/answer$/);
      assert.deepEqual(v.posts.at(-1).body, { outcome: 'allowed-once' });
      click(v.tree, 'data-dsh-bots-approval-reject', 'ask-9');
      await v.rerender(1);
      assert.deepEqual(v.posts.at(-1).body, { outcome: 'rejected' });
    });
  } finally {
    delete row.askingApproval;
  }
});

test('approvals: a command is shown, and can be allowed for good when the Host says it can', async () => {
  const approval = { id: 'ask-8', botId: 'bot-b', sessionId: 'ticket-tworking1', ticketId: 'tworking1', at: Date.now(), native: true, approval: { tool: 'bash', callId: 'c1', call: { text: 'npm run deploy', folder: '/work/site' }, canAlways: true }, questions: [{ id: 'c1', question: 'Run outside the sandbox' }] };
  await withAsks({ asks: [approval], rows: { tworking1: true } }, async (v) => {
    click(v.tree, 'data-dsh-bots-tasks-entry');
    await v.rerender();
    click(v.tree, 'data-dsh-bots-task', 'tworking1');
    await v.rerender();
    assert.match(collect(askCard(v.tree, 'ask-8')).join(' '), /npm run deploy .*in \/work\/site.*this exact call only/s);
    click(v.tree, 'data-dsh-bots-approval-always', 'ask-8');
    await v.rerender(1);
    assert.deepEqual(v.posts.at(-1).body, { outcome: 'allowed-once', always: true });
    assert.equal(findAll(askCard(v.tree, 'ask-8'), (n) => n.props['data-dsh-bots-approval-task']).length, 0, 'an older Host has no whole task');
  });
});

test('approvals: a task can be allowed until it ends, its page says so and takes it back', async () => {
  const approval = { id: 'ask-7', botId: 'bot-b', sessionId: 'ticket-tworking1', ticketId: 'tworking1', at: Date.now(), native: true, approval: { tool: 'write', callId: 'c1', canTask: true }, questions: [{ id: 'c1', question: 'Write outside the workspace' }] };
  await withAsks({ asks: [approval], rows: { tworking1: true } }, async (v) => {
    click(v.tree, 'data-dsh-bots-tasks-entry');
    await v.rerender();
    click(v.tree, 'data-dsh-bots-task', 'tworking1');
    await v.rerender();
    const text = collect(askCard(v.tree, 'ask-7')).join(' ');
    assert.match(text, /until the task ends, commands that cost money included/);
    assert.doesNotMatch(text, /this exact call only/);
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-ask-again']).length, 0);
    click(v.tree, 'data-dsh-bots-approval-task', 'ask-7');
    await v.rerender(1);
    assert.deepEqual(v.posts.at(-1).body, { outcome: 'allowed-once', task: true });
  });
  const saved = TICKET_DETAIL.tworking1;
  TICKET_DETAIL.tworking1 = { ...saved, allowTools: { at: 1_790_000_000_000 } };
  try {
    await withAsks({ asks: [] }, async (v) => {
      click(v.tree, 'data-dsh-bots-tasks-entry');
      await v.rerender();
      click(v.tree, 'data-dsh-bots-task', 'tworking1');
      await v.rerender();
      assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-fact'] === 'tools')[0]).join(' '), /^Approvals Not asked until the task ends Ask again$/);
      click(v.tree, 'data-dsh-bots-ticket-ask-again', 'tworking1');
      await v.rerender(1);
      assert.match(v.posts.at(-1).path, /\/tickets\/tworking1\/ask-again$/);
    });
  } finally {
    if (saved) TICKET_DETAIL.tworking1 = saved;
    else delete TICKET_DETAIL.tworking1;
  }
});

test('profile: what is always allowed is listed and can be taken back', async () => {
  const bot = STATE.bots.find((b) => b.id === 'bot-a');
  bot.approvalRules = [{ id: 'r1', at: 1_790_000_000_000, tool: 'bash', folder: '/work/site', access: 'danger-full-access', what: 'npm run deploy', why: '' }];
  try {
    const v = await openTab('profile', 'bot-a');
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-approval-rules'])[0]).join(' '), /Always allowed.*npm run deploy.*bash · danger-full-access · \/work\/site/s);
    click(v.tree, 'data-dsh-bots-approval-forget', 'r1');
    await flush();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/approvals/forget')).body, { bot: 'bot-a', id: 'r1' });
    v.hooks.runCleanups();
  } finally {
    delete bot.approvalRules;
  }
});

test('questions: a task\'s question puts it under Needs you; several questions are ticked and submitted; an approval opens the conversation', async () => {
  const taskAsk = { id: 'ask-2', botId: 'bot-b', sessionId: 'ticket-tworking1', ticketId: 'tworking1', at: Date.now(), continued: true, questions: [{ id: 'tools', question: 'Which checks?', multiSelect: true, options: [{ label: 'Lint' }, { label: 'Test' }] }, { id: 'name', question: 'Name the release?' }] };
  const approval = { id: 'ask-3', botId: 'bot-a', sessionId: 'sess-a', at: Date.now(), native: true, questions: [{ id: 'perm', question: 'Allow rm -rf build?' }] };
  await withAsks({ asks: [taskAsk, approval], rows: { tworking1: true } }, async (v) => {
    // The home's approval: answered in the conversation.
    const native = askCard(v.tree, 'ask-3');
    assert.match(collect(native).join(' '), /Ada is waiting for you in the conversation .*Allow rm -rf build\? .*Answer this one in the conversation\./);
    assert.equal(findAll(native, (n) => n.props['data-dsh-bots-ask-option'] !== undefined || n.props['data-dsh-bots-ask-other'] !== undefined).length, 0);
    click(v.tree, 'data-dsh-bots-ask-open', 'sess-a');
    assert.deepEqual(v.seen.opened, ['sess-a']);
    assert.equal(askCard(v.tree, 'ask-2'), undefined, 'a task\'s question is not in the home chat');
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-row-asking'] !== undefined).map((n) => n.props['data-dsh-bots-row-asking']), [1], 'only Ada\'s row: Bob\'s question is a task\'s');
    // The task needs you, and says why.
    click(v.tree, 'data-dsh-bots-tasks-entry');
    await v.rerender();
    const needs = findAll(v.tree, (n) => n.props['data-dsh-bots-task-group'] === 'needs')[0];
    assert.ok(findAll(needs, (n) => n.props['data-dsh-bots-task'] === 'tworking1').length === 1);
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-task-asking'] === 'tworking1')[0]).join(''), /Asks you/);
    click(v.tree, 'data-dsh-bots-task', 'tworking1');
    await v.rerender();
    const card = askCard(v.tree, 'ask-2');
    assert.match(collect(card).join(' '), /Bob is asking you .*Choose all that apply/);
    assert.match(collect(card).join(' '), /Bob went on with other work; your answer still reaches it\./);
    const submit = () => findAll(v.tree, (n) => n.props['data-dsh-bots-ask-submit'] === 'ask-2')[0];
    assert.equal(submit().props.disabled, true, 'every question needs an answer');
    assert.equal(askOption(v.tree, 'Lint').props.role, 'checkbox');
    askOption(v.tree, 'Lint').props.onClick();
    await v.rerender(1);
    askOption(v.tree, 'Test').props.onClick();
    await v.rerender(1);
    assert.equal(askOption(v.tree, 'Test').props['aria-checked'], true);
    const [free] = findAll(v.tree, (n) => n.props['data-dsh-bots-ask-other'] === 'name');
    assert.equal(free.props.placeholder, 'Type your answer');
    free.props.onChange({ target: { value: 'Apollo' } });
    await v.rerender(1);
    assert.equal(submit().props.disabled, false);
    submit().props.onClick();
    await v.rerender();
    assert.deepEqual(v.posts.filter((p) => p.path.includes('/asks/')), [{ path: '/__dsh_bots/asks/ask-2/answer', body: { answers: [{ id: 'tools', selected: ['Lint', 'Test'] }, { id: 'name', selected: [], custom: 'Apollo' }] } }]);
  });
});

// --- threads (PLAN-0.10 §2.2, §7) --------------------------------------------------------------

const T0 = Date.now() - 20 * MIN;
const SEARCHING = { kind: 'tool', tool: 'web_search', detail: 'Shanghai hukou 2026', startedAt: Date.now() - 30_000, stepAt: Date.now() - 8_000, steps: 2 };
const BOB_ANSWER = 'Beijing permit: three conditions.\nA degree and a contract.\nSocial insurance in Beijing.';
/** The replies in the thread under the Beijing message: yours, then Bob's answer from his task, each with the message it quotes. */
const beijingReplies = () => [
  { id: 'pq1haidia', from: 'user', to: 'bot-a', chat: 'bot-a', text: 'Does Haidian differ?', at: T0 + 2 * MIN, kind: 'user', topic: 'pbeijing1', thread: 'panel:sess-a:pbeijing1', quote: { id: 'pbeijing1', from: 'user', text: 'Look up the Beijing work residence permit' } },
  { id: 'r2', from: 'bot-b', to: 'user', chat: 'bot-a', text: BOB_ANSWER, at: T0 + 5 * MIN, kind: 'reply', topic: 'pbeijing1', thread: 'panel:sess-a:pbeijing1', ticket: 'tdone0001', status: 'done', quote: { id: 'pq1haidia', from: 'user', text: 'Does Haidian differ?' } },
];
/** Ada's chat as the Host lists it: as it was said, the bots' answers and the thread's replies among the rest. */
const mainItems = () => [
  { id: 'm-old', from: 'user', to: 'bot-a', text: 'Plan the launch', at: T0 - 5 * MIN, kind: 'user' },
  { id: 'pbeijing1', from: 'user', to: 'bot-a', chat: 'bot-a', text: 'Look up the Beijing work residence permit', at: T0, kind: 'user', thread: 'panel:sess-a' },
  { id: 'r1', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'On it: I opened a task for Bob.', at: T0 + 20_000, kind: 'reply', thread: 'panel:sess-a' },
  ...beijingReplies(),
  { id: 'general', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'Morning, all quiet otherwise.', at: T0 + 7 * MIN, kind: 'reply', thread: 'panel:sess-a' },
];
const CHAT_IDS = ['m-old', 'pbeijing1', 'r1', 'pq1haidia', 'r2', 'general'];
const threadSummaries = () => ({
  pbeijing1: { key: 'panel:sess-a:pbeijing1', count: 2, lastAt: T0 + 5 * MIN, last: { from: 'bot-b', text: BOB_ANSWER }, unread: 1, running: false, tickets: [ticketRow('tdone0001', 'bot-b', 'done', 'Beijing work residence permit')] },
  r1: { key: 'panel:sess-a:r1', count: 0, lastAt: 0, last: null, unread: 0, running: true, tickets: [ticketRow('tworking1', 'bot-b', 'working', 'Shanghai hukou rules', { activity: SEARCHING })] },
});
/**
 * Ada's chat served as the Host of PLAN-0.10 does: `?bot=` the chat as said and the thread summaries,
 * `&topic=` a thread (its root and replies); POST /send answers with the Host's copy (queued), and
 * POST /threads/seen marks the thread read. `send` overrides the answer to /send.
 */
async function threadsChat({ items = mainItems(), replies = { pbeijing1: beijingReplies() }, threads = threadSummaries(), send, services, state } = {}) {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext({ services });
  exports.apply(ctx);
  const posts = mockFetch();
  const base = globalThis.fetch;
  const gets = [];
  const host = { items, replies, threads, state };
  let n = 0;
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (init?.method === 'POST' && path.endsWith('/send')) {
      const body = JSON.parse(init.body);
      posts.push({ path, body });
      n += 1;
      const inThreadOf = (id) => Object.entries(host.replies).find(([, list]) => list.some((m) => m.id === id))?.[0];
      const topic = body.replyTo ? inThreadOf(body.replyTo) || body.replyTo : '';
      const message = { id: `psent000${n}`, from: 'user', to: 'bot-a', chat: 'bot-a', kind: 'user', text: body.text, at: Date.now(), ...(topic ? { topic } : {}), ...(body.replyTo && body.replyTo !== topic ? { replyTo: body.replyTo } : {}), pending: true };
      const r = send ? send(body) : { ok: true, sessionId: 'sess-a', message };
      return { ok: true, json: async () => r };
    }
    if (init?.method === 'POST' && path.endsWith('/messages/seen')) return base(url, init);
    if (init?.method === 'POST' && path.endsWith('/threads/seen')) {
      const body = JSON.parse(init.body);
      posts.push({ path, body });
      if (host.threads[body.root]) host.threads = { ...host.threads, [body.root]: { ...host.threads[body.root], unread: 0 } };
      return { ok: true, json: async () => ({ ok: true, unread: 0 }) };
    }
    if (path.startsWith('/__dsh_bots/state') && host.state) return { ok: true, json: async () => ({ ...STATE, ...host.state }) };
    if (path.startsWith('/__dsh_bots/messages')) {
      gets.push(path);
      const topic = new URL(path, 'http://x').searchParams.get('topic');
      const list = topic ? [...host.items.filter((m) => m.id === topic), ...(host.replies[topic] ?? []).map(({ quote, ...m }) => m)] : host.items;
      const threads = topic ? (host.threads[topic] ? { [topic]: host.threads[topic] } : {}) : host.threads;
      return { ok: true, json: async () => ({ items: list, threads, firstUnread: list.find((m) => m.unread)?.id }) };
    }
    return base(url, init);
  };
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const rerender = async (k = 3) => {
    for (let i = 0; i < k; i += 1) {
      hooks.rewind();
      tree = panel({});
      await flush();
    }
    hooks.rewind();
    tree = panel({});
    return tree;
  };
  await rerender();
  return { hooks, posts, gets, host, seen, get tree() { return tree; }, rerender };
}
const attrs = (tree, attr) => findAll(tree, (n) => n.props[attr] !== undefined).map((n) => n.props[attr]);
const pane = (tree) => findAll(tree, (n) => n.props['data-dsh-bots-thread-pane'] !== undefined)[0];
const mainOf = (tree) => findAll(tree, (n) => n.props['data-dsh-bots-thread'] === 'bot-a')[0];

for (const [kind, attr, initial, compact] of [
  ['rail', 'data-dsh-bots-rail', 264, 760],
  ['thread', 'data-dsh-bots-thread-pane', 420, 860],
  ['preview', 'data-dsh-bots-preview-pane', 660, 680], // 44% of 1500
]) {
  test(`resizing the ${kind} pane remembers its own width, not a temporary layout constraint`, async (t) => {
    const saved = new Map([['dsh-bots:width:rail', 'invalid']]);
    const shim = (key, value) => {
      const old = Object.getOwnPropertyDescriptor(globalThis, key);
      Object.defineProperty(globalThis, key, { configurable: true, value });
      t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
    };
    shim('localStorage', { getItem: (k) => saved.get(k), setItem: (k, v) => saved.set(k, v) });
    shim('ResizeObserver', class {
      constructor(measure) { this.measure = measure; }
      observe(row) {
        row.resize = () => this.measure([{ contentRect: { width: row.clientWidth } }]);
        row.resize();
      }
      disconnect() {}
    });
    const file = { name: 'plan.txt', path: '/work/plan.txt', sessionId: 'sess-a', seq: 2, index: 0 };
    const v = await threadsChat({
      items: [...mainItems(), { ...mainItems()[2], id: 'file', delivered: [file] }],
      services: { remote: { workspaceFiles: { readBytes: async () => ({ ok: true, value: { data: new Uint8Array(), eof: true } }) } } },
    });
    const row = { clientWidth: 1500 };
    const aside = () => findAll(v.tree, (n) => n.props[attr] !== undefined)[0];
    const divider = () => findAll(v.tree, (n) => n.props['data-dsh-bots-resize'] === kind)[0]?.props;
    const open = async () => {
      if (kind === 'thread') click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
      if (kind === 'preview') click(v.tree, 'data-dsh-bots-delivered-preview', file.name);
      await v.rerender();
      aside().props.ref({ parentElement: row });
      await v.rerender();
    };
    await open();
    assert.equal(divider().role, 'separator');
    assert.equal(divider()['aria-controls'], aside().props.id);
    assert.equal(divider()['aria-valuenow'], initial);
    const sign = kind === 'rail' ? 1 : -1;
    const pointer = (x) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, currentTarget: { setPointerCapture() {} } });
    divider().onPointerDown(pointer(500));
    divider().onPointerMove(pointer(500 + sign * 200));
    await v.rerender(1);
    assert.equal(aside().props.style['--dshb-pane-width'], `${initial + 200}px`);
    divider().onPointerUp(pointer(500 + sign * 200));
    await v.rerender(1);
    divider().onKeyDown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} });
    await v.rerender(1);
    const wanted = initial + 200 - sign * 16;
    const key = `dsh-bots:width:${kind}`;
    assert.equal(saved.get(key), String(wanted));
    const resize = async (width) => { row.clientWidth = width; row.resize(); await v.rerender(1); };
    await resize(compact + 1);
    assert.equal(divider()['aria-valuenow'], compact + 1 - 360, 'leaves room for the composer');
    await resize(compact);
    assert.equal(divider(), undefined, 'no horizontal resizing in compact layout');
    assert.equal(aside().props.style['--dshb-pane-width'], undefined);
    assert.equal(saved.get(key), String(wanted));
    await resize(1500);
    assert.equal(divider()['aria-valuenow'], wanted);
    if (kind !== 'rail') {
      click(v.tree, `data-dsh-bots-${kind}-close`, kind === 'thread' ? 'pbeijing1' : true);
      await v.rerender();
      assert.equal(aside(), undefined);
      await open();
      assert.equal(divider()['aria-valuenow'], wanted);
      assert.equal(saved.get('dsh-bots:width:rail'), 'invalid', 'resizing the right pane does not write the rail width');
    }
  });
}

test('the chat column widens by both edges at once, is remembered, and a double click goes back to the default (#44)', async (t) => {
  const key = 'dsh-bots:width:chat';
  const saved = new Map([['dsh-bots:width:thread', '500']]);
  const shim = (name, value) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
  };
  shim('localStorage', { getItem: (k) => saved.get(k), setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) });
  shim('ResizeObserver', class {
    constructor(measure) { this.measure = measure; }
    observe(el) {
      el.resize = () => this.measure([{ contentRect: { width: el.clientWidth } }]);
      el.resize();
    }
    disconnect() {}
  });
  const v = await threadsChat();
  const column = () => findAll(v.tree, (n) => n.props.id === 'dshb-chat-column')[0];
  const edge = (side) => findAll(v.tree, (n) => n.props['data-dsh-bots-chat-edge'] === side)[0]?.props;
  const width = () => column().props.style?.['--dshb-chat-width'];
  // Not measured yet: no edges, and the column keeps the default.
  assert.equal(edge('right'), undefined);
  assert.equal(width(), undefined);
  const el = { clientWidth: 1600 };
  column().props.ref(el);
  await v.rerender();
  // The messages, a bot's words, the working row and the composer all follow the column; the thread does not.
  const CHAT = 'var(--dshb-chat-width, 880px)';
  const within = (attr) => findAll(column(), (n) => n.props.style?.maxWidth === CHAT && findAll(n, (c) => c.props[attr] !== undefined).length > 0).length;
  assert.ok(within('data-dsh-bots-msg') > 0, 'the message list');
  assert.ok(within('data-dsh-bots-composer') > 0, 'the composer');
  assert.ok(findAll(column(), (n) => n.props.style?.maxWidth === `calc(${CHAT} - 120px)`).length > 0, 'a bot message keeps 760 of the default 880');
  assert.equal(findAll(column(), (n) => n.props.style?.maxWidth === 880 || n.props.style?.maxWidth === 760).length, 0);

  const right = edge('right');
  assert.equal(right.role, 'separator');
  assert.equal(right.tabIndex, 0);
  assert.equal(right['aria-controls'], column().props.id);
  assert.equal(right['aria-valuenow'], 880);
  assert.equal(right['aria-valuemax'], 1600 - 48, 'as wide as the chat but for its padding');
  assert.equal(edge('left')['aria-hidden'], 'true', 'one separator for the keyboard');
  assert.equal(edge('left').tabIndex, undefined);
  assert.equal(width(), '880px');

  const pointer = (x) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, currentTarget: { setPointerCapture() {} } });
  edge('right').onPointerDown(pointer(1200));
  edge('right').onPointerMove(pointer(1300));
  await v.rerender(1);
  assert.equal(width(), '1080px', 'the column stays centred: both edges move');
  edge('right').onPointerUp(pointer(1300));
  await v.rerender(1);
  assert.equal(saved.get(key), '1080');
  edge('left').onPointerDown(pointer(300));
  edge('left').onPointerMove(pointer(250));
  edge('left').onPointerUp(pointer(250));
  await v.rerender(1);
  assert.equal(width(), '1180px', 'the left edge widens it outward too');
  assert.equal(saved.get(key), '1180');
  edge('right').onPointerDown(pointer(500));
  edge('right').onPointerUp(pointer(500));
  edge('right').onPointerDown(pointer(500));
  edge('right').onPointerMove(pointer(-500));
  edge('right').onPointerUp(pointer(-500));
  await v.rerender(1);
  assert.equal(width(), '640px', 'never narrower than 640');

  const keys = (key) => edge('right').onKeyDown({ key, preventDefault() {}, stopPropagation() {} });
  keys('End');
  await v.rerender(1);
  assert.equal(width(), '1552px');
  keys('ArrowLeft');
  await v.rerender(1);
  assert.equal(saved.get(key), '1520');
  keys('Home');
  await v.rerender(1);
  assert.equal(width(), '640px');
  keys('ArrowRight');
  await v.rerender(1);
  assert.equal(saved.get(key), '672');
  keys('End');
  await v.rerender(1);

  // A narrower chat clamps the width for now, and keeps what you chose for when it is wide again.
  const resize = async (px) => { el.clientWidth = px; el.resize(); await v.rerender(1); };
  await resize(1000);
  assert.equal(width(), '952px');
  assert.equal(saved.get(key), '1552');
  await resize(688);
  assert.equal(edge('right'), undefined, 'no edges without room to change it');
  assert.equal(width(), undefined);
  await resize(1600);
  assert.equal(width(), '1552px');

  // The edges lie over the chat's padding: a wheel there scrolls the chat.
  const box = { scrollTop: 100, clientHeight: 400 };
  mainOf(v.tree).props.ref.current = box;
  edge('left').onWheel({ deltaY: 30, deltaMode: 0 });
  edge('right').onWheel({ deltaY: 2, deltaMode: 1 });
  assert.equal(box.scrollTop, 162);
  mainOf(v.tree).props.ref.current = null;

  edge('right').onDoubleClick();
  await v.rerender(1);
  assert.equal(width(), '880px');
  assert.equal(saved.has(key), false);
  assert.equal(saved.get('dsh-bots:width:thread'), '500', 'the panes keep their own widths');
});

for (const area of ['chat', 'thread', 'ticket']) {
  test(`IME in ${area}: editing only updates the composer and Enter sends the committed text once`, async () => {
    const v = await threadsChat();
    if (area === 'ticket') {
      click(v.tree, 'data-dsh-bots-tasks-entry');
      await v.rerender();
      click(v.tree, 'data-dsh-bots-task', 'tquestion');
    } else if (area === 'thread') {
      click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
    }
    await v.rerender();
    const prefix = area === 'chat' ? 'data-dsh-bots-' : `data-dsh-bots-${area}-`;
    const box = () => findAll(v.tree, (n) => n.props[`${prefix}composer`])[0].props;
    const sends = () => v.posts.filter((p) => p.path.endsWith(area === 'ticket' ? '/message' : '/send'));
    const updates = [];
    for (const value of ['n', 'ni', 'nihao']) {
      v.hooks.onStateChange = (owner) => updates.push(owner);
      box().onChange({ target: { value } });
      delete v.hooks.onStateChange;
      await v.rerender(1);
      assert.equal(box().value, value);
    }
    assert.ok(updates.length > 0);
    assert.deepEqual(updates.filter((owner) => ['ChatTab', 'ThreadPane', 'TicketDetail'].includes(owner)), []);
    const nativeEnter = { key: 'Enter', preventDefault: () => assert.fail('the browser handles this Enter') };
    box().onKeyDown({ ...nativeEnter, nativeEvent: { isComposing: true } });
    box().onKeyDown({ ...nativeEnter, isComposing: true });
    box().onChange({ target: { value: '你好' } });
    await v.rerender(1);
    box().onKeyDown({ ...nativeEnter, shiftKey: true });
    assert.equal(sends().length, 0);
    box().onChange({ target: { value: '你好\n世界' } });
    await v.rerender(1);
    assert.equal(box().rows, 2);
    box().onKeyDown({ key: 'Enter', preventDefault() {} });
    await v.rerender();
    assert.deepEqual(sends().map((p) => p.body.text), ['你好\n世界']);
    assert.equal(box().value, '');
    assert.equal(box().rows, 1);
  });
}

test('a file-only thread reply leaves the draft in the main chat alone', async () => {
  const v = await threadsChat();
  const chat = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props;
  chat().onChange({ target: { value: '稍后发送' } });
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  const file = { name: 'notes.txt', path: '/tmp/notes.txt', type: 'text/plain' };
  findAll(pane(v.tree), (n) => n.props.className === 'dshb-composer')[0].props.onDrop({ dataTransfer: { types: ['Files'], files: [file] } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-thread-send', 'pbeijing1');
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/send')).map((p) => p.body), [{ to: 'bot-a', replyTo: 'pbeijing1', text: '', files: ['/tmp/notes.txt'] }]);
  assert.equal(chat().value, '稍后发送');
});

test('a task keeps the draft until the host accepts the message', async () => {
  const v = await threadsChat();
  click(v.tree, 'data-dsh-bots-tasks-entry');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-task', 'tquestion');
  await v.rerender();
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-composer'])[0].props;
  const send = () => findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-send'])[0].props;
  const base = globalThis.fetch;
  let reply;
  const pending = new Promise((resolve) => { reply = resolve; });
  globalThis.fetch = (url, init) => String(url).endsWith('/message') ? pending : base(url, init);
  box().onChange({ target: { value: '选蓝色' } });
  await v.rerender(1);
  send().onClick();
  await v.rerender(1);
  assert.equal(send().disabled, true);
  assert.equal(box().value, '选蓝色');
  reply({ ok: true, json: async () => ({ ok: false, reason: 'Not sent' }) });
  await v.rerender();
  assert.equal(send().disabled, false);
  assert.equal(box().value, '选蓝色');
  globalThis.fetch = base;
  send().onClick();
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/message')).body, { text: '选蓝色', answers: TICKET_DETAIL.tquestion.reports[0].at });
  assert.equal(box().value, '');
});

/** The page of task `tquestion` with these reports; `set(reports)` is what the Host says at the next poll. */
async function questionPage(t, reports, services) {
  const saved = TICKET_DETAIL.tquestion.reports;
  const polls = [];
  t.mock.method(globalThis, 'setInterval', (fn, ms) => polls.push({ fn, ms }));
  t.mock.method(globalThis, 'clearInterval', () => {});
  t.after(() => { TICKET_DETAIL.tquestion.reports = saved; });
  TICKET_DETAIL.tquestion.reports = reports;
  const v = await openView('data-dsh-bots-tasks-entry', services);
  click(v.tree, 'data-dsh-bots-task', 'tquestion');
  await v.rerender();
  const quote = () => findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-quote'])[0];
  return {
    v,
    box: () => findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-composer'])[0].props,
    /** The question the message box answers, as its line above it reads, or null. */
    answering: () => (quote() ? collect(quote()).join(' ') : null),
    waiting: () => findAll(v.tree, (n) => n.props['data-dsh-bots-waiting-question']).map((n) => n.props['data-dsh-bots-waiting-question']),
    states: () => findAll(v.tree, (n) => n.props['data-dsh-bots-report-item']).map((n) => [n.props['data-dsh-bots-report-item'], findAll(n, (x) => x.props['data-dsh-bots-question-state'])[0]?.props['data-dsh-bots-question-state']]),
    sent: () => v.posts.filter((p) => p.path.endsWith('/tquestion/message')).map((p) => p.body),
    async click(attr, value) {
      click(v.tree, attr, value);
      await v.rerender();
    },
    async type(text) {
      findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-composer'])[0].props.onChange({ target: { value: text } });
      await v.rerender(1);
    },
    async send() {
      click(v.tree, 'data-dsh-bots-ticket-send', 'tquestion');
      await v.rerender();
    },
    async set(next) {
      TICKET_DETAIL.tquestion.reports = next;
      polls.filter((p) => p.ms === 5000).forEach((p) => p.fn());
      await v.rerender();
    },
  };
}
const ASKED_AT = Date.now() - 20 * MIN;
const ASKED_A = { at: ASKED_AT, status: 'question', question: 'Which logo?', text: 'Which logo?\n\nBoth are drafted.' };
const ASKED_B = { at: ASKED_AT + MIN, status: 'question', question: 'Ship on Friday?', text: 'Ship on Friday?\n\nThe build is green, **QA** has a day left.', options: [{ label: 'Friday' }, { label: 'Monday' }] };
const WENT_ON = { at: ASKED_AT + 2 * MIN, status: 'progress', text: 'Wrote the notes meanwhile.' };

test('a task\'s questions: the one that waits stands above the message box after later progress, and the box says what it answers (#102)', async (t) => {
  const p = await questionPage(t, [WENT_ON, { ...ASKED_B, waiting: true }, { ...ASKED_A, answered: true }]);
  // Only B waits: what is asked first, its background after it.
  assert.deepEqual(p.waiting(), [ASKED_B.at]);
  const [card] = findAll(p.v.tree, (n) => n.props['data-dsh-bots-waiting-question'] === ASKED_B.at);
  assert.match(collect(card).join(' '), /Needs your answer .*Ship on Friday\? .*The build is green/);
  assert.equal(collect(card).join(' ').match(/Ship on Friday\?/g).length, 1, 'the question is not said twice');
  assert.equal(collect(findAll(card, (n) => n.props['data-dsh-bots-question-asked'])[0]).join(''), 'Ship on Friday?');
  // Every report stays in the list, a question with where it stands.
  assert.deepEqual(p.states(), [['progress', undefined], ['question', 'waiting'], ['question', 'answered']]);
  // The only one that waits is what you answer; the box says so before you send.
  assert.match(p.answering(), /Answering: .*Ship on Friday\?/);
  assert.equal(p.box().placeholder, 'Answer Bob…');
  assert.equal(findAll(p.v.tree, (n) => n.props['data-dsh-bots-question-choose']).length, 0);
  await p.type('Friday it is');
  assert.match(p.answering(), /Ship on Friday\?/, 'still there while you write');
  await p.send();
  assert.deepEqual(p.sent(), [{ text: 'Friday it is', answers: ASKED_B.at }]);
  // Answered: nothing waits, and the box adds to the task.
  await p.set([WENT_ON, { ...ASKED_B, answered: true }, { ...ASKED_A, answered: true }]);
  assert.deepEqual(p.waiting(), []);
  assert.equal(p.answering(), null);
  assert.deepEqual(p.states().map(([, s]) => s), [undefined, 'answered', 'answered']);
  await p.type('Also mail the team');
  await p.send();
  assert.deepEqual(p.sent().at(-1), { text: 'Also mail the team', answers: null });
});

test('a task\'s questions: you may add to the task instead, and take the question up again (#102)', async (t) => {
  const p = await questionPage(t, [{ ...ASKED_B, waiting: true }]);
  await p.click('data-dsh-bots-ticket-quote-cancel', ASKED_B.at);
  assert.equal(p.answering(), null);
  assert.deepEqual(p.waiting(), [ASKED_B.at], 'the question still stands');
  assert.equal(p.box().placeholder, 'Add to this task…');
  await p.type('The repo moved');
  await p.send();
  assert.deepEqual(p.sent(), [{ text: 'The repo moved', answers: null }]);
  assert.equal(p.answering(), null, 'it does not turn back by itself');
  await p.click('data-dsh-bots-question-pick', ASKED_B.at);
  assert.match(p.answering(), /Ship on Friday\?/);
  assert.equal(findAll(p.v.tree, (n) => n.props['data-dsh-bots-question-pick'] === ASKED_B.at)[0].props['aria-pressed'], true);
});

test('a task\'s questions: of several you choose one, an option answers its own, and a new report moves neither the choice nor the draft (#102)', async (t) => {
  const p = await questionPage(t, [{ ...ASKED_B, waiting: true }, { ...ASKED_A, waiting: true }]);
  // Oldest first; none is taken for you.
  assert.deepEqual(p.waiting(), [ASKED_A.at, ASKED_B.at]);
  assert.equal(p.answering(), null);
  assert.match(collect(findAll(p.v.tree, (n) => n.props['data-dsh-bots-question-choose'])[0]).join(''), /^2 questions wait/);
  await p.click('data-dsh-bots-question-pick', ASKED_A.at);
  assert.match(p.answering(), /Which logo\?/);
  assert.equal(findAll(p.v.tree, (n) => n.props['data-dsh-bots-question-choose']).length, 0);
  await p.type('The blue');
  // Progress and one more question come while you write.
  const third = { at: ASKED_AT + 5 * MIN, status: 'question', text: 'And the font?', waiting: true };
  await p.set([third, WENT_ON, { ...ASKED_B, waiting: true }, { ...ASKED_A, waiting: true }]);
  assert.deepEqual(p.waiting(), [ASKED_A.at, ASKED_B.at, third.at]);
  assert.match(p.answering(), /Which logo\?/);
  assert.equal(p.box().value, 'The blue');
  // B's own option answers B at once; what you write stays, for A.
  const [b] = findAll(p.v.tree, (n) => n.props['data-dsh-bots-waiting-question'] === ASKED_B.at);
  const [options] = findAll(b, (n) => n.props['data-dsh-bots-question-options']);
  const friday = findAll(options, (n) => n.type === 'button' && /^Friday/.test(collect(n).join('')))[0];
  friday.props.onClick();
  await p.v.rerender();
  assert.deepEqual(p.sent(), [{ text: 'Friday', answers: ASKED_B.at }]);
  assert.equal(p.box().value, 'The blue');
  assert.match(p.answering(), /Which logo\?/);
  await p.send();
  assert.deepEqual(p.sent().at(-1), { text: 'The blue', answers: ASKED_A.at });
});

test('a task\'s questions: none is asked of you once the task has ended, and one never answered is not called answered (#102)', async (t) => {
  const p = await questionPage(t, [{ at: ASKED_AT + 3 * MIN, status: 'done', text: 'Shipped.' }, { ...ASKED_B }, { ...ASKED_A, answered: true }]);
  assert.deepEqual(p.waiting(), []);
  assert.equal(p.answering(), null);
  assert.deepEqual(p.states(), [['done', undefined], ['question', undefined], ['question', 'answered']]);
  assert.equal(findAll(p.v.tree, (n) => n.props['data-dsh-bots-question-options']).length, 0, 'no option to click any more');
});

test('a task\'s questions: the card that asks for a key goes with its own question (#102)', async (t) => {
  const savedApps = STATE.apps;
  t.after(() => { STATE.apps = savedApps; });
  STATE.apps = savedApps.map((a) => (a.id === 'app2' ? { ...a, issue: '', values: { TAVILY_API_KEY: '••••••••' }, changedAt: Date.now() } : a));
  const key ={ at: ASKED_AT + 4 * MIN, status: 'question', text: 'I need the key.', askKey: { app: 'app2', name: 'Tavily Search' }, waiting: true };
  const p = await questionPage(t, [WENT_ON, key, { ...ASKED_A, waiting: true }]);
  const cards = () => findAll(p.v.tree, (n) => n.props['data-dsh-bots-ask-key'] === 'app2');
  assert.equal(cards().length, 1);
  const [asked] = findAll(p.v.tree, (n) => n.props['data-dsh-bots-waiting-question'] === key.at);
  assert.equal(findAll(asked, (n) => n.props['data-dsh-bots-ask-key'] === 'app2').length, 1);
  await p.click('data-dsh-bots-ask-key-tell', 'app2');
  assert.equal(p.sent().length, 1);
  assert.equal(p.sent()[0].answers, key.at);
  await p.set([WENT_ON, { ...key, waiting: undefined, answered: true }, { ...ASKED_A, waiting: true }]);
  assert.equal(cards().length, 0);
  assert.deepEqual(p.waiting(), [ASKED_A.at]);
});

test('a task\'s questions: under each is what it was answered with, by whom and when; one answered before Bots kept that is only marked (#117)', async (t) => {
  const answered = (r, answer) => ({ ...r, answered: true, answeredAt: r.at + MIN / 2, answer });
  const third = { at: ASKED_AT - MIN, status: 'question', question: 'Keep the blog?', text: 'Keep the blog?' };
  const p = await questionPage(t, [WENT_ON, answered(ASKED_B, { by: 'user', text: 'Friday, **not** Monday' }), answered(ASKED_A, { by: 'bot', botId: 'bot-a', text: '**Blue**, as before' }), { ...third, answered: true }]);
  const under = (at) => findAll(p.v.tree, (n) => n.props['data-dsh-bots-question-answer'] === at)[0];
  const words = (at) => collect(under(at)).join(' ');
  assert.equal(findAll(p.v.tree, (n) => n.props['data-dsh-bots-question-answer']).length, 2, 'no update has one, nor a question whose answer was not kept');
  assert.deepEqual(p.states().map(([, s]) => s), [undefined, 'answered', 'answered', 'answered']);
  // Yours as you wrote it; the dispatcher's by its name, as Markdown.
  assert.match(words(ASKED_B.at), /^Your answer .*Friday, \*\*not\*\* Monday$/);
  assert.equal(under(ASKED_B.at).props['data-by'], 'user');
  assert.match(words(ASKED_A.at), /Ada’s answer .*Blue .*, as before$/);
  assert.equal(findAll(under(ASKED_A.at), (n) => n.type === 'strong' && collect(n).join('') === 'Blue').length, 1);
  assert.equal(findAll(under(ASKED_B.at), (n) => typeof n.props.title === 'string' && /\d/.test(n.props.title)).length, 1, 'when, in full on hover');
  // It stands with its own question, after what was asked.
  const [item] = findAll(p.v.tree, (n) => n.props['data-dsh-bots-report-item'] === 'question');
  assert.match(collect(item).join(' '), /Ship on Friday\? .*The build is green.*Your answer .*Friday, /);
  // From a chat app: who wrote it, and where; a stand-in for a name is not shown as one.
  await p.set([answered(ASKED_B, { by: 'user', via: 'telegram', who: 'Kada', text: 'Friday' }), answered(ASKED_A, { by: 'user', via: 'feishu', who: 'user ab12cd', text: 'Blue' })]);
  assert.match(words(ASKED_B.at), /^Kada’s answer Telegram .*Friday$/);
  assert.match(words(ASKED_A.at), /^Your answer Feishu .*Blue$/);
  // Images and files, also without a word; a long answer folds.
  const image = { id: 'att-000001', url: '/__dsh_bots/image/att-000001', width: 320, height: 200, name: 'logo.png' };
  await p.set([answered(ASKED_B, { by: 'user', text: '', images: [image], files: [{ path: '/work/docs/plan.md', name: 'docs/plan.md' }] }), answered(ASKED_A, { by: 'user', text: 'Because. '.repeat(200) })]);
  assert.deepEqual(findAll(under(ASKED_B.at), (n) => n.props['data-dsh-bots-msg-image']).map((n) => n.props['data-dsh-bots-msg-image']), ['att-000001']);
  assert.deepEqual(findAll(under(ASKED_B.at), (n) => n.props['data-dsh-bots-msg-file']).map((n) => n.props['data-dsh-bots-msg-file']), ['docs/plan.md']);
  assert.match(words(ASKED_A.at), /Show more$/);
});

test('a request\'s history: your words quote the questions they answered (#117)', async (t) => {
  const saved = NEED_HISTORY.nwaiting1;
  t.after(() => { NEED_HISTORY.nwaiting1 = saved; });
  const asked = (at, text) => ({ at, ticket: 'tquestion', botId: 'bot-b', text });
  NEED_HISTORY.nwaiting1 = [...saved, { kind: 'ask', at: Date.now() - MIN, text: 'Blue, on Friday', questions: [asked(1, 'Which logo?'), asked(2, 'Ship on Friday?')] }];
  const v = await openView('data-dsh-bots-needs-entry');
  click(v.tree, 'data-dsh-bots-need', 'nwaiting1');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-need-history-toggle', 'nwaiting1');
  await v.rerender();
  const items = findAll(v.tree, (n) => n.props['data-dsh-bots-need-history-item'] === 'ask');
  assert.deepEqual(items.map((n) => findAll(n, (x) => x.props['data-dsh-bots-quoted']).map((x) => collect(x).join(''))), [[], [], ['Bob: Which logo?', 'Bob: Ship on Friday?']]);
  assert.match(collect(items.at(-1)).join(' '), /Which logo\? .*Ship on Friday\? .*Blue, on Friday$/);
});

test('the words of a task\'s questions: English and Chinese, in the client and in locale/ (#102)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  for (const k of ['taskAnswer', 'taskAnswering', 'taskAnswerCancel', 'taskAnswerChoose', 'questionAnswered', 'answerYours', 'answerOf']) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
  assert.equal(zh.stage_question, '等你回答');
  assert.equal(zh.taskAnswering, '正在回复：');
});

test('threads: the chat lists a reply where it was said, quoting what it answers unless that is just above; a message with a thread gets a link', async () => {
  // Bob's answer later in the thread, after the chat moved on: it quotes again.
  const late = { id: 'r3', from: 'bot-b', to: 'user', chat: 'bot-a', text: 'Chaoyang is the same.', at: T0 + 9 * MIN, kind: 'reply', topic: 'pbeijing1', thread: 'panel:sess-a:pbeijing1', quote: { id: 'pq1haidia', from: 'user', text: 'Does Haidian differ?' } };
  const v = await threadsChat({ items: [...mainItems(), late] });
  const main = mainOf(v.tree);
  assert.deepEqual(attrs(main, 'data-dsh-bots-msg-id'), [...CHAT_IDS, 'r3']);
  // Your reply quotes the Beijing message; Bob's answer right under it goes without; his later one quotes you.
  assert.deepEqual(attrs(main, 'data-dsh-bots-quoted'), ['pbeijing1', 'pq1haidia']);
  const quoted = (id) => collect(findAll(main, (n) => n.props['data-dsh-bots-quoted'] === id)[0]).join('');
  assert.equal(quoted('pbeijing1'), 'You: Look up the Beijing work residence permit');
  assert.equal(quoted('pq1haidia'), 'You: Does Haidian differ?');
  const [mine] = findAll(main, (n) => n.props['data-dsh-bots-msg-id'] === 'pq1haidia');
  assert.match(collect(mine).join(' '), /Look up the Beijing work residence permit .*Does Haidian differ\?/);
  const [bob] = findAll(main, (n) => n.props['data-dsh-bots-msg-id'] === 'r3');
  assert.match(collect(bob).join(' '), /Bob .*Does Haidian differ\? .*Chaoyang is the same\./);
  // A link under a message with a thread: how many replies; one with no reply yet whose task works says it is replying.
  assert.deepEqual(attrs(main, 'data-dsh-bots-thread-bar'), ['pbeijing1', 'r1']);
  const bar = (id) => collect(findAll(main, (n) => n.props['data-dsh-bots-thread-bar'] === id)[0]).join(' ');
  assert.equal(bar('pbeijing1'), '3 replies');
  assert.equal(bar('r1'), 'Thread Replying…');
  assert.deepEqual(attrs(main, 'data-dsh-bots-thread-running'), ['r1']);
  // A quote opens its thread.
  click(v.tree, 'data-dsh-bots-quoted', 'pq1haidia');
  await v.rerender();
  assert.equal(pane(v.tree)?.props['data-dsh-bots-thread-pane'], 'pbeijing1');
  v.hooks.runCleanups();
});

test('threads: Reply quotes the message above the composer; what is sent shows at the end of the chat quoting it, and the next message goes to the chat', async () => {
  const v = await threadsChat();
  // Every message offers Reply (yours, the bots', a thread's).
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-reply-to'), CHAT_IDS);
  click(v.tree, 'data-dsh-bots-reply-to', 'general');
  await v.rerender(1);
  assert.equal(pane(v.tree), undefined);
  const quoteBar = () => findAll(v.tree, (n) => n.props['data-dsh-bots-quote'] !== undefined);
  assert.match(collect(quoteBar()[0]).join(' '), /Replying to Ada .*Morning, all quiet otherwise\./);
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0];
  assert.equal(box().props.placeholder, 'Message @ada');
  box().props.onChange({ target: { value: 'Tell me tomorrow too' } });
  await v.rerender(1);
  box().props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} });
  await v.rerender();
  assert.deepEqual(v.posts.filter((x) => x.path.endsWith('/send')).at(-1).body, { to: 'bot-a', text: 'Tell me tomorrow too', replyTo: 'general' });
  assert.equal(quoteBar().length, 0);
  // At the end of the chat, queued, quoting Ada's message.
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-msg-id'), [...CHAT_IDS, 'psent0001']);
  const [sent] = findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-msg-id'] === 'psent0001');
  assert.match(collect(sent).join(' '), /Ada: .*Morning, all quiet otherwise\. .*Tell me tomorrow too .*Queued/);
  // The next message goes to the chat itself.
  box().props.onChange({ target: { value: 'Something else' } });
  await v.rerender(1);
  box().props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} });
  await v.rerender();
  assert.deepEqual(v.posts.filter((x) => x.path.endsWith('/send')).at(-1).body, { to: 'bot-a', text: 'Something else' });
  assert.equal(findAll(findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-msg-id'] === 'psent0002')[0], (n) => n.props['data-dsh-bots-quoted'] !== undefined).length, 0);
  // Escape drops a quote.
  click(v.tree, 'data-dsh-bots-reply-to', 'r1');
  await v.rerender(1);
  assert.equal(quoteBar().length, 1);
  box().props.onKeyDown({ key: 'Escape', stopPropagation() {} });
  await v.rerender(1);
  assert.equal(quoteBar().length, 0);
  v.hooks.runCleanups();
});

test('threads: a link opens the thread on its own; its composer answers the root or a message picked inside, and both show in the chat too', async () => {
  const v = await threadsChat();
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  const p = pane(v.tree);
  assert.ok(p, 'the thread pane');
  assert.ok(v.gets.some((g) => /messages\?limit=500&bot=bot-a&topic=pbeijing1$/.test(g)), 'it polls its thread');
  // Root, a divider with the count, the replies in order; Bob's answer in full; the thread's task; no quote of the root.
  assert.deepEqual(attrs(p, 'data-dsh-bots-msg-id'), ['pbeijing1', 'pq1haidia', 'r2']);
  assert.deepEqual(attrs(p, 'data-dsh-bots-thread-count'), [2]);
  assert.match(collect(p).join(' '), /Thread .*Look up the Beijing work residence permit .*2 replies .*Does Haidian differ\? .*three conditions/);
  assert.deepEqual(attrs(p, 'data-dsh-bots-thread-tasks'), [1]);
  assert.deepEqual(attrs(p, 'data-dsh-bots-quoted'), []);
  const composer = () => findAll(v.tree, (n) => n.props['data-dsh-bots-thread-composer'] === 'pbeijing1')[0];
  assert.equal(composer().props.placeholder, 'Reply in this thread');
  composer().props.onChange({ target: { value: 'Thanks, and Chaoyang?' } });
  await v.rerender(1);
  composer().props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} });
  await v.rerender();
  assert.deepEqual(v.posts.filter((x) => x.path.endsWith('/send')).at(-1).body, { to: 'bot-a', text: 'Thanks, and Chaoyang?', replyTo: 'pbeijing1' });
  // Reply on Bob's answer quotes it; the message stays in this thread and answers it.
  click(pane(v.tree), 'data-dsh-bots-reply-to', 'r2');
  await v.rerender(1);
  assert.equal(pane(v.tree).props['data-dsh-bots-thread-pane'], 'pbeijing1');
  assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-thread-quote'] === 'r2')[0]).join(' '), /Replying to Bob .*Beijing permit: three conditions\./);
  composer().props.onChange({ target: { value: 'Which social insurance?' } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-thread-send', 'pbeijing1');
  await v.rerender();
  assert.deepEqual(v.posts.filter((x) => x.path.endsWith('/send')).at(-1).body, { to: 'bot-a', text: 'Which social insurance?', replyTo: 'r2' });
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-thread-quote'] !== undefined).length, 0);
  // In the thread, the one that answers Bob quotes him; in the chat, both quote what they answer.
  assert.deepEqual(attrs(pane(v.tree), 'data-dsh-bots-quoted'), ['r2']);
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-msg-id'), [...CHAT_IDS, 'psent0001', 'psent0002']);
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-quoted'), ['pbeijing1', 'pbeijing1', 'r2']);
  click(v.tree, 'data-dsh-bots-thread-close', 'pbeijing1');
  await v.rerender();
  assert.equal(pane(v.tree), undefined);
  v.hooks.runCleanups();
});

test('threads: a message shows at once as queued, the Host copy replaces it; a failed one turns red and sends again', async () => {
  let fail = true;
  let release;
  const gate = new Promise((r) => (release = r));
  const v = await threadsChat({
    send: (body) => (fail ? { ok: false, reason: 'HTTP 500' } : { ok: true, sessionId: 'sess-a', message: { id: 'psent0009', from: 'user', to: 'bot-a', chat: 'bot-a', kind: 'user', text: body.text, at: Date.now(), pending: true } }),
  });
  // A Host copy of an earlier message that is still waiting for the bot reads as queued.
  v.host.items = [...mainItems(), { id: 'pqueued01', from: 'user', to: 'bot-a', chat: 'bot-a', kind: 'user', text: 'Still waiting', at: Date.now(), pending: true }];
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0];
  // The send is slow: the bubble is there before the Host answers.
  const slow = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'POST' && String(url).endsWith('/send')) await gate;
    return slow(url, init);
  };
  box().props.onChange({ target: { value: 'Shenzhen too' } });
  await v.rerender(1);
  box().props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault() {} });
  let tree = await v.rerender(1);
  const local = findAll(tree, (n) => n.props['data-dsh-bots-msg'] === 'user' && n.props['data-local'] === 'true');
  assert.equal(local.length, 1, 'shown before the Host answers');
  assert.match(collect(local[0]).join(' '), /Shenzhen too .*Queued/);
  assert.equal(box().props.value, '', 'the composer is free for the next message');
  release();
  tree = await v.rerender();
  // It failed: red, with Send again.
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-send-failed'] !== undefined).length, 1);
  assert.match(collect(findAll(tree, (n) => n.props['data-dsh-bots-send-failed'] !== undefined)[0]).join(' '), /Not sent/);
  fail = false;
  click(tree, 'data-dsh-bots-resend');
  tree = await v.rerender();
  const sends = v.posts.filter((x) => x.path.endsWith('/send'));
  assert.deepEqual(sends.map((x) => x.body), [{ to: 'bot-a', text: 'Shenzhen too' }, { to: 'bot-a', text: 'Shenzhen too' }]);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-send-failed'] !== undefined).length, 0);
  // The Host's copy took its place in the main chat: its id, still queued.
  assert.equal(findAll(mainOf(tree), (n) => n.props['data-dsh-bots-msg-id'] === 'psent0009').length, 1);
  assert.equal(findAll(tree, (n) => n.props['data-local'] === 'true' && n.props['data-dsh-bots-msg-id'] !== 'psent0009').length, 0);
  assert.deepEqual(attrs(tree, 'data-dsh-bots-pending').sort(), ['pqueued01', 'psent0009']);
  v.hooks.runCleanups();
});

test('threads: rows of 0.9 read as the chat they were, with no quotes and no link: the replies are right under their root', async () => {
  const items = [
    { id: 'pold00001', from: 'user', to: 'bot-a', chat: 'bot-a', text: 'Old topic root', at: T0, kind: 'user', topic: 'pold00001', thread: 'panel:sess-a:pold00001' },
    { id: 'rold1', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'Old answer inside', at: T0 + 1000, kind: 'reply', topic: 'pold00001', thread: 'panel:sess-a:pold00001' },
    { id: 'pmoved001', from: 'user', to: 'bot-a', chat: 'bot-a', text: 'Moved in', at: T0 + 2000, kind: 'user', topic: 'pmoved001', movedTo: 'pold00001' },
    { id: 'after', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'Later in the chat', at: T0 + 3000, kind: 'reply' },
  ];
  const v = await threadsChat({ items, replies: {}, threads: {} });
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-msg-id'), ['pold00001', 'rold1', 'pmoved001', 'after']);
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-quoted'), []);
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-thread-bar'), []);
  v.hooks.runCleanups();
  // A later reply away from its root brings the link back, and the thread holds them all.
  const late = { id: 'plate0001', from: 'user', to: 'bot-a', chat: 'bot-a', text: 'One more thing', at: T0 + 4000, kind: 'user', topic: 'pold00001', thread: 'panel:sess-a:pold00001' };
  const w = await threadsChat({ items: [...items, late], replies: {}, threads: {} });
  assert.deepEqual(attrs(mainOf(w.tree), 'data-dsh-bots-thread-bar'), ['pold00001']);
  assert.equal(collect(findAll(w.tree, (n) => n.props['data-dsh-bots-thread-bar'] === 'pold00001')[0]).join(' '), '3 replies');
  click(w.tree, 'data-dsh-bots-thread-bar', 'pold00001');
  await w.rerender();
  assert.deepEqual(attrs(pane(w.tree), 'data-dsh-bots-msg-id'), ['pold00001', 'rold1', 'pmoved001', 'plate0001']);
  assert.deepEqual(attrs(pane(w.tree), 'data-dsh-bots-moved-in'), ['pmoved001']);
  w.hooks.runCleanups();
});

test('threads: a teammate answering in a thread shows its own face and its task; a finished answer is just the answer, no status', async () => {
  const v = await threadsChat();
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  const p = pane(v.tree);
  const [answer] = findAll(p, (n) => n.props['data-dsh-bots-msg-id'] === 'r2');
  assert.equal(answer.props['data-dsh-bots-worker'], 'bot-b');
  assert.match(collect(answer).join(' '), /Bob .*@bob /);
  assert.equal(findAll(answer, (n) => n.props['data-dsh-bots-report'] === 'done').length, 0);
  assert.equal(findAll(answer, (n) => n.props['data-dsh-bots-worker-task'] === 'tdone0001').length, 1);
  assert.equal(findAll(answer, (n) => n.props['data-dsh-bots-task-card'] === 'tdone0001').length, 1);
  // Your own reply in the thread is no worker's.
  assert.equal(findAll(p, (n) => n.props['data-dsh-bots-msg-id'] === 'pq1haidia')[0].props['data-dsh-bots-worker'], undefined);
  v.hooks.runCleanups();
});

test('chat: work a bot hands itself is not shown as a message to itself; while it works the chat shows the bot at work, what it does now', async () => {
  const state = { bots: BOTS.map((b) => (b.id === 'bot-a' ? { ...b, status: 'idle' } : b)), taskActivity: { tself0001: { ...SEARCHING, botId: 'bot-a', title: 'Beijing weather' } } };
  const items = [
    { id: 'pweather1', from: 'user', to: 'bot-a', chat: 'bot-a', text: 'Study the Beijing weather', at: T0, kind: 'user', thread: 'panel:sess-a' },
    { id: 'dself1', from: 'bot-a', to: 'bot-a', text: 'Task: look up the weather in Beijing for the coming weeks…', at: T0 + 5000, kind: 'dm', ticket: 'tself0001' },
    { id: 'ack1', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'Let me look into it, back in a few minutes.', at: T0 + 6000, kind: 'reply', thread: 'panel:sess-a' },
    { id: 'dbob1', from: 'bot-a', to: 'bot-b', text: 'Check the air quality too', at: T0 + 7000, kind: 'dm', ticket: 'tbob0001' },
  ];
  const v = await threadsChat({ items, replies: {}, threads: {}, state });
  const main = mainOf(v.tree);
  assert.deepEqual(attrs(main, 'data-dsh-bots-msg-id'), ['pweather1', 'ack1']);
  // Handing work to a teammate still shows, as a line between bots.
  assert.match(collect(main).join(' '), /Ada .*Bob/);
  assert.doesNotMatch(collect(main).join(' '), /look up the weather in Beijing/);
  const [working] = findAll(main, (n) => n.props['data-dsh-bots-working'] === 'bot-a');
  assert.ok(working, 'Ada at work');
  assert.match(collect(working).join(' '), /Shanghai hukou 2026/);
  v.hooks.runCleanups();
});

/** Give a mounted page a viewport, and run the panel's polling callbacks on demand. */
function receiptScreen(t) {
  const timers = [];
  t.mock.method(globalThis, 'setInterval', (fn, ms) => timers.push({ fn, ms }));
  t.mock.method(globalThis, 'clearInterval', () => {});
  const events = { addEventListener() {}, removeEventListener() {} };
  const doc = { ...events, visibilityState: 'visible', elementFromPoint: () => doc.target };
  const rect = (top, bottom) => ({ top, bottom, left: 0, right: 100 });
  const box = { ...events, clientHeight: 100, getBoundingClientRect: () => rect(0, 100), contains: (el) => el === box, querySelector: () => null };
  t.after(() => { delete globalThis.document; });
  return {
    attach(node, rows = []) {
      Object.assign(window, events, { innerHeight: 100 });
      globalThis.document = doc;
      doc.target = box;
      box.querySelectorAll = () => rows.map(([id, top]) => ({ getAttribute: () => id, getBoundingClientRect: () => rect(top, top + 30), contains: (el) => el === box }));
      node.props.ref.current = box;
    },
    hidden(hide) { doc.visibilityState = hide ? 'hidden' : 'visible'; },
    covered(cover) { doc.target = cover ? null : box; },
    poll(ms) { timers.filter((x) => x.ms === ms).forEach((x) => x.fn()); },
  };
}

test('main chat: a hidden or covered panel keeps new replies unread, then reads only through the visible one', async (t) => {
  const screen = receiptScreen(t);
  const state = { bots: BOTS.map((b) => ({ ...b, unread: b.id === 'bot-a' ? 2 : 0 })) };
  const v = await threadsChat({ state });
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-row-unread'), [2]);
  const rows = [['first', 20], ['second', 110]];
  screen.attach(mainOf(v.tree), rows);
  v.host.items = [...v.host.items, ...rows.map(([id]) => ({ ...mainItems()[2], id, unread: true }))];
  screen.poll(3000);
  screen.hidden(true);
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-unread-start'), ['first']);
  screen.poll(3000);
  assert.deepEqual(v.posts, []);
  screen.hidden(false);
  screen.covered(true);
  screen.poll(3000);
  assert.deepEqual(v.posts, []);
  screen.covered(false);
  screen.poll(3000);
  screen.poll(3000);
  assert.deepEqual(v.posts, [{ path: '/__dsh_bots/messages/seen', body: { bot: 'bot-a', id: 'first' } }]);
  rows[1][1] = 60;
  screen.poll(3000);
  assert.equal(v.posts.at(-1).body.id, 'second');
  v.hooks.runCleanups();
});

test('threads: a thread answering shows the bot at work at the end of the chat; opening one with new replies tells the Host they were read, once', async () => {
  // Ada herself is idle.
  const state = { bots: BOTS.map((b) => (b.id === 'bot-a' ? { ...b, status: 'idle' } : b)) };
  const threads = threadSummaries();
  threads.pbeijing1 = { ...threads.pbeijing1, answering: true };
  const busy = await threadsChat({ threads, state });
  assert.deepEqual(attrs(mainOf(busy.tree), 'data-dsh-bots-working'), ['bot-a']);
  busy.hooks.runCleanups();
  // A task working in a thread is no answer coming in the chat.
  const v = await threadsChat({ state });
  assert.deepEqual(attrs(mainOf(v.tree), 'data-dsh-bots-working'), []);
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  await v.rerender();
  assert.deepEqual(v.posts.filter((x) => x.path.endsWith('/threads/seen')).map((x) => x.body), [{ bot: 'bot-a', root: 'pbeijing1' }]);
  click(v.tree, 'data-dsh-bots-thread-close', 'pbeijing1');
  await v.rerender();
  // A thread with nothing unread is not marked again.
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  assert.equal(v.posts.filter((x) => x.path.endsWith('/threads/seen')).length, 1);
  v.hooks.runCleanups();
});

test('threads: a Host that runs another Bots than this page says to restart Harness', async () => {
  const stale = await threadsChat({ state: { botsVersion: '0.9.0' } });
  const [banner] = findAll(stale.tree, (n) => n.props['data-dsh-bots-version-stale'] !== undefined);
  assert.equal(banner?.props['data-dsh-bots-version-stale'], '0.9.0');
  assert.match(collect(banner).join(' '), /Harness still runs Bots 0\.9\.0; this page is 0\.55\.0\. Quit and reopen Harness/);
  stale.hooks.runCleanups();
  for (const state of [{ botsVersion: '0.55.0' }, { version: 7 }, {}]) {
    const v = await threadsChat({ state });
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-version-stale'] !== undefined).length, 0, JSON.stringify(state));
    v.hooks.runCleanups();
  }
});

test('threads: Harness closing the panel over a new topic opens it again; closing it otherwise is left alone', async () => {
  /** A layout whose panelInfo is observable, like Harness's. */
  const layout = () => {
    const subs = new Set();
    const l = {
      info: { activePanelId: 'bots' },
      selected: [],
      selectPanel(id) {
        l.selected.push(id);
        l.info = { activePanelId: id };
      },
      panelInfo: {
        getSnapshot: () => l.info,
        subscribe(fn) {
          subs.add(fn);
          return () => subs.delete(fn);
        },
      },
      close() {
        l.info = { activePanelId: null };
        for (const fn of [...subs]) fn();
      },
    };
    return l;
  };
  // A new topic from here: Harness closes the panel; it comes back, on that bot's chat.
  const a = layout();
  const v = await threadsChat({ services: { layout: a } });
  click(v.tree, 'data-dsh-bots-new-topic', 'chat');
  a.close();
  await flush();
  assert.deepEqual(a.selected, ['bots']);
  v.hooks.runCleanups();
  // Closed by the person, with no topic starting: it stays closed.
  const b = layout();
  const w = await threadsChat({ services: { layout: b }, state: { rotatedAt: 0 } });
  b.close();
  for (let i = 0; i < 4; i += 1) await flush();
  assert.deepEqual(b.selected, []);
  w.hooks.runCleanups();
  // A topic the Host started (the state says when): the panel comes back too.
  const c = layout();
  const x = await threadsChat({ services: { layout: c }, state: { rotatedAt: Date.now() } });
  c.close();
  for (let i = 0; i < 4; i += 1) await flush();
  assert.deepEqual(c.selected, ['bots']);
  x.hooks.runCleanups();
});

/**
 * Harness's layout service and sidebar as they work since 0.2: open or closed is kept apart for a wide and a
 * narrow window, under 768px the sidebar is a drawer that navigation closes, and only the sidebar's own slots
 * hear whether it is open.
 */
async function sidebarHost(t, { on = true, width = 1400, open = true, panel = null } = {}) {
  const saved = new Map(on ? [['dsh-bots:fold-sidebar', '1']] : []);
  const shim = (key, value) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => (old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]));
  };
  shim('localStorage', { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) });
  shim('innerWidth', width);
  const subs = new Set();
  const state = { panel, wide: open, narrow: false, toggles: 0 };
  const isOpen = () => (innerWidth < 1024 ? state.narrow : state.wide);
  const { exports, hooks } = await loadClient();
  const offs = [];
  let watch = null;
  const changed = () => {
    for (const fn of [...subs]) fn();
    if (!watch) return;
    hooks.rewind();
    watch({ wide: innerWidth < 768 || isOpen() });
  };
  const layout = {
    panelInfo: { getSnapshot: () => ({ activePanelId: state.panel }), subscribe: (fn) => (subs.add(fn), () => subs.delete(fn)) },
    selectPanel(id) {
      state.panel = id;
      if (innerWidth < 768) state.narrow = false;
      changed();
    },
    toggleSidebar() {
      state.toggles += 1;
      if (innerWidth < 1024) state.narrow = !state.narrow;
      else state.wide = !state.wide;
      changed();
    },
  };
  const { ctx, seen } = fakeContext({ services: { layout } });
  const { inject } = ctx;
  ctx.inject = (names, run) => inject(names, (scope) => run({ ...scope, effect: (fn) => offs.push(fn()) }));
  const posts = mockFetch();
  exports.apply(ctx);
  watch = seen.slots.find((s) => s.options.name === 'sidebar.footer.action').component;
  changed();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  return {
    layout,
    saved,
    seen,
    hooks,
    posts,
    state,
    isOpen,
    settle: () => t.mock.timers.tick(300),
    resize(to) {
      if ((innerWidth < 1024) !== (to < 1024) || (innerWidth < 768) !== (to < 768)) state.narrow = false;
      globalThis.innerWidth = to;
      changed();
    },
    unload: () => offs.forEach((off) => off?.()),
  };
}

test('sidebar: folds when Bots opens and is back as it was when Bots closes, only when switched on (#74)', async (t) => {
  await t.test('off by default', async (t) => {
    const h = await sidebarHost(t, { on: false });
    h.layout.selectPanel('bots');
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.state.toggles, 0);
  });
  await t.test('folded at once, back at once on another panel, in a moment on the conversation', async (t) => {
    const h = await sidebarHost(t);
    h.layout.selectPanel('bots');
    assert.equal(h.isOpen(), false);
    h.layout.selectPanel('plugins');
    assert.equal(h.isOpen(), true);
    h.layout.selectPanel('bots');
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.isOpen(), true);
    assert.equal(h.state.toggles, 4);
  });
  await t.test('closed before Bots: it stays closed', async (t) => {
    const h = await sidebarHost(t, { open: false });
    h.layout.selectPanel('bots');
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.state.toggles, 0);
  });
  await t.test('opened by hand over Bots: left alone until Bots opens again', async (t) => {
    const h = await sidebarHost(t);
    h.layout.selectPanel('bots');
    h.layout.toggleSidebar();
    h.settle();
    assert.equal(h.isOpen(), true);
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.isOpen(), true);
    h.layout.selectPanel('bots');
    assert.equal(h.isOpen(), false);
  });
  await t.test('the panel closed over a new topic and back in a moment: the sidebar does not move', async (t) => {
    const h = await sidebarHost(t);
    h.layout.selectPanel('bots');
    h.layout.selectPanel(null);
    h.layout.selectPanel('bots');
    h.settle();
    assert.equal(h.isOpen(), false);
    assert.equal(h.state.toggles, 1);
  });
  await t.test('Bots on screen before the sidebar is (a reload in place), and Bots unloaded', async (t) => {
    const h = await sidebarHost(t, { panel: 'bots' });
    assert.equal(h.isOpen(), false);
    h.unload();
    assert.equal(h.isOpen(), true);
  });
});

test('sidebar: each window width keeps its own state (#74)', async (t) => {
  await t.test('a drawer is never touched', async (t) => {
    const h = await sidebarHost(t, { width: 700 });
    h.layout.selectPanel('bots');
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.state.toggles, 0);
  });
  await t.test('opened in a narrow window: folded, then open again', async (t) => {
    const h = await sidebarHost(t, { width: 900 });
    h.layout.toggleSidebar();
    h.layout.selectPanel('bots');
    assert.equal(h.isOpen(), false);
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.isOpen(), true);
  });
  await t.test('folded wide, left narrow: nothing opens there, and it is open once the window is wide again', async (t) => {
    const h = await sidebarHost(t);
    h.layout.selectPanel('bots');
    h.resize(900);
    h.settle();
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.isOpen(), false);
    h.resize(1400);
    h.settle();
    assert.equal(h.isOpen(), true);
  });
  await t.test('Bots opened in a narrow window or a drawer that is then widened: it folds there too', async (t) => {
    const h = await sidebarHost(t, { width: 700 });
    h.layout.selectPanel('bots');
    h.resize(1400);
    h.settle();
    assert.equal(h.isOpen(), false);
    h.layout.selectPanel(null);
    h.settle();
    assert.equal(h.isOpen(), true);
  });
});

test('the rail goes back to Harness, and a topic that just started does not bring the panel back (#74)', async (t) => {
  const subs = new Set();
  const layout = {
    info: { activePanelId: 'bots' },
    selected: [],
    selectPanel(id) {
      layout.selected.push(id);
      layout.info = { activePanelId: id };
      for (const fn of [...subs]) fn();
    },
    panelInfo: { getSnapshot: () => layout.info, subscribe: (fn) => (subs.add(fn), () => subs.delete(fn)) },
  };
  const v = await threadsChat({ services: { layout }, state: { rotatedAt: Date.now() } });
  click(v.tree, 'data-dsh-bots-new-topic', 'chat');
  const [back] = findAll(v.tree, (n) => n.props['data-dsh-bots-leave']);
  assert.equal(back.props.title, 'Back to Harness');
  back.props.onClick();
  for (let i = 0; i < 4; i += 1) await flush();
  assert.deepEqual(layout.selected, [null]);
  // Opened again, the next topic brings it back as before.
  layout.selectPanel('bots');
  layout.selectPanel(null);
  await flush();
  assert.deepEqual(layout.selected, [null, 'bots', null, 'bots']);
  v.hooks.runCleanups();
  // A Harness whose layout cannot show panels has no button.
  const w = await threadsChat({ services: { layout: {} } });
  assert.equal(findAll(w.tree, (n) => n.props['data-dsh-bots-leave']).length, 0);
  w.hooks.runCleanups();
});

test('settings: the switch for Harness\'s sidebar is saved in this browser and works at once; without the means it is not offered (#74)', async (t) => {
  const h = await sidebarHost(t, { on: false });
  t.mock.timers.reset();
  h.layout.selectPanel('bots');
  const panel = h.seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, h.hooks);
  const rerender = async (n = 3) => {
    for (let i = 0; i < n; i += 1) {
      h.hooks.rewind();
      tree = panel({});
      await flush();
    }
  };
  const flip = async () => {
    click(tree, 'data-dsh-bots-settings');
    await rerender();
    const toggle = () => findAll(tree, (n) => n.props['data-dsh-bots-setting'] === 'foldSidebar')[0].props;
    const was = toggle()['aria-checked'];
    toggle().onClick();
    await rerender(1);
    assert.equal(toggle()['aria-checked'], !was);
    assert.equal(h.isOpen(), !was, 'nothing moves before Save');
    // The sidebar's own render would take the panel's hooks here: only the layout moves.
    click(tree, 'data-dsh-bots-settings-save');
    h.hooks.reset();
    await flush();
    tree = await renderSettled(panel, {}, h.hooks);
  };
  await flip();
  assert.equal(h.saved.get('dsh-bots:fold-sidebar'), '1');
  assert.equal(h.isOpen(), false);
  await flip();
  assert.equal(h.saved.get('dsh-bots:fold-sidebar'), '0');
  assert.equal(h.isOpen(), true);
  // It is this browser's own: the Host is not told.
  for (const post of h.posts.filter((p) => p.path.endsWith('/settings'))) assert.doesNotMatch(JSON.stringify(post.body), /fold/i);
  h.hooks.runCleanups();
  const plain = await openView('data-dsh-bots-settings');
  assert.equal(findAll(plain.tree, (n) => n.props['data-dsh-bots-setting'] === 'foldSidebar').length, 0);
  plain.hooks.runCleanups();
});

test('sidebar words: English and Chinese, in the client and in locale/ (#74)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  for (const k of ['backToHarness', 'setPanel', 'setFoldSidebar', 'setFoldSidebarHint']) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});

test('threads: every new word has English and Chinese', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const keys = ['replyAction', 'replyingTo', 'cancelReply', 'quoteWho', 'threadWord', 'threadPaneTitle', 'threadReplyOne', 'threadReplies', 'threadEmpty', 'threadComposer', 'threadRunning', 'openThread', 'closeThread', 'movedIn', 'versionStale', 'msgPending', 'msgPendingHint', 'msgFailed', 'resend'];
  for (const k of keys) {
    assert.ok(en[k] && zh[k], k);
    assert.notEqual(en[k], zh[k], k);
  }
  assert.equal(zh.threadPaneTitle, '讨论串');
  assert.equal(zh.quoteWho, '{name}：');
  assert.equal(zh.threadEmpty, '还没有回复。在这里回复会引用这条消息');
  assert.equal(zh.msgPending, '排队中');
  // "New topic" keeps meaning a fresh conversation; nothing about threads says 话题 any more.
  assert.equal(zh.newTopic, '新话题');
  for (const k of keys) assert.doesNotMatch(zh[k], /话题/, k);
});

test('board: a new card takes pasted images and files picked in its project\'s folder, and posts their ids and paths', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  const plain = globalThis.fetch;
  const gets = [];
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.endsWith('/images') && init?.method === 'POST') {
      const body = JSON.parse(init.body);
      v.posts.push({ path, body });
      return { ok: true, json: async () => ({ ok: true, image: { id: 'att000000001', url: '/__dsh_bots/image/att000000001', width: 800, height: 600, name: body.name } }) };
    }
    if (path.startsWith('/__dsh_bots/files?')) {
      gets.push(path);
      return { ok: true, json: async () => ({ ok: true, root: '/Users/me/opc', files: ['docs/plan.md'], truncated: false }) };
    }
    return plain(url, init);
  };
  const saved = { FileReader: globalThis.FileReader, createObjectURL: URL.createObjectURL };
  globalThis.FileReader = class {
    readAsDataURL(file) {
      this.result = `data:${file.type};base64,iVBORw0KGgo=`;
      setTimeout(() => this.onload?.(), 0);
    }
  };
  URL.createObjectURL = () => 'blob:preview';
  try {
    click(v.tree, 'data-dsh-bots-board-new');
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-card-text'])[0].props.onChange({ target: { value: 'Fix the login page' } });
    findAll(v.tree, (n) => n.props['data-dsh-bots-card-project'])[0].props.onChange({ target: { value: 'pjopc00001' } });
    await v.rerender(1);
    // A screenshot pasted into the box is stored at once.
    let prevented = false;
    findAll(v.tree, (n) => n.props['data-dsh-bots-card-text'])[0].props.onPaste({ clipboardData: { files: [{ name: 'login.png', type: 'image/png' }] }, preventDefault: () => (prevented = true) });
    assert.equal(prevented, true);
    await new Promise((r) => setTimeout(r, 5));
    await v.rerender();
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-attached-item']).map((n) => n.props['data-dsh-bots-attached-item']), ['ready']);
    // The file picker looks in the folder of the project chosen.
    click(v.tree, 'data-dsh-bots-file-button', 'card');
    await v.rerender();
    assert.deepEqual(gets, ['/__dsh_bots/files?card=1&project=pjopc00001&q=']);
    click(v.tree, 'data-dsh-bots-file-option', 'docs/plan.md');
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-card-project'])[0].props.onChange({ target: { value: '' } });
    await v.rerender(1);
    findAll(v.tree, (n) => n.props['data-dsh-bots-card-project'])[0].props.onChange({ target: { value: 'pjopc00001' } });
    await v.rerender(1);
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-file-ref']).map((n) => n.props['data-dsh-bots-file-ref']), ['/Users/me/opc/docs/plan.md']);
    click(v.tree, 'data-dsh-bots-card-later');
    await v.rerender();
    // By its full path: the card's folder changes with its project, and a file picked stays the same file.
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/create')).body, { title: 'Fix the login page', description: '', projectId: 'pjopc00001', assignee: '', start: false, images: ['att000000001'], files: ['/Users/me/opc/docs/plan.md'] });
    v.hooks.runCleanups();
  } finally {
    globalThis.fetch = plain;
    globalThis.FileReader = saved.FileReader;
    URL.createObjectURL = saved.createObjectURL;
  }
});

test('board: cards filter by project; a new card posts what the person filled in, now or for later; dragging starts one or marks it done', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  // Filters: every card, a project's, those under none.
  const filters = findAll(v.tree, (n) => n.props['data-dsh-bots-board-filter']).map((n) => [n.props['data-dsh-bots-board-filter'], collect(n).join(' ')]);
  assert.deepEqual(filters, [['all', 'All 5'], ['pjopc00001', 'OPC One-person company 2'], ['none', 'No project 3']]);
  click(v.tree, 'data-dsh-bots-board-filter', 'pjopc00001');
  await v.rerender(1);
  const shown = () => findAll(v.tree, (n) => n.props['data-dsh-bots-need']).map((n) => n.props['data-dsh-bots-need']);
  assert.deepEqual(shown(), ['ntodo0001', 'nworking1']);
  // A new card, filed under the project in view, to Bob directly.
  click(v.tree, 'data-dsh-bots-board-new');
  await v.rerender(1);
  // One box: its first line is the title, the rest the description.
  findAll(v.tree, (n) => n.props['data-dsh-bots-card-text'])[0].props.onChange({ target: { value: 'Hero image for 2.4\n\nCalm, blue.\n' } });
  await v.rerender(1);
  const assignee = findAll(v.tree, (n) => n.props['data-dsh-bots-card-assignee'])[0];
  assert.deepEqual(findAll(assignee, (n) => n.type === 'option').map((o) => collect(o).join('')), ['Ada (the dispatcher decides)', 'Bob (@bob)', '研究员 (@yj)']);
  assignee.props.onChange({ target: { value: 'bot-b' } });
  await v.rerender(1);
  assert.match(collect(v.tree).join(' '), /It goes straight to that bot as a task/);
  click(v.tree, 'data-dsh-bots-card-start');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/create')).body, { title: 'Hero image for 2.4', description: 'Calm, blue.', projectId: 'pjopc00001', assignee: 'bot-b', start: true });
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-card-text']).length, 0, 'the form closed');
  // For later: no one takes it yet.
  click(v.tree, 'data-dsh-bots-board-new');
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-card-text'])[0].props.onChange({ target: { value: 'FAQ page' } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-card-later');
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/needs/create')).at(-1).body, { title: 'FAQ page', description: '', projectId: 'pjopc00001', assignee: '', start: false });
  // Dragging a card in To do lights In progress (start) and Done, not Waiting for you.
  const card = findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'ntodo0001')[0];
  card.props.onDragStart({ dataTransfer: { setData() {} } });
  await v.rerender(1);
  const drops = Object.fromEntries(findAll(v.tree, (n) => n.props['data-dsh-bots-need-group'] && n.props['data-dsh-bots-need-group'] !== 'stopped').map((n) => [n.props['data-dsh-bots-need-group'], n.props['data-drop'] ?? '']));
  assert.deepEqual(drops, { todo: '', working: 'start', needs: '', done: 'done' });
  findAll(v.tree, (n) => n.props['data-dsh-bots-need-group'] === 'working')[0].props.onDrop({ preventDefault() {} });
  await v.rerender();
  assert.ok(v.posts.some((p) => p.path.endsWith('/needs/ntodo0001/start')));
  // A card under way dropped on Done: asked first, since its tasks stop.
  findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'nworking1')[0].props.onDragStart({});
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-need-group'] === 'done')[0].props.onDrop({ preventDefault() {} });
  await v.rerender(1);
  assert.match(collect(v.tree).join(' '), /Mark “Q3 competitor pricing table” done\?/);
  confirmButton(v.tree).props.onClick();
  await v.rerender();
  assert.ok(v.posts.some((p) => p.path.endsWith('/needs/nworking1/done')));
  v.hooks.runCleanups();
});

test('board: a new card can make its project along with it; ⌘ or Ctrl + Enter starts it, and a card refused is tried again under that project', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  const plain = globalThis.fetch;
  let refuse = true;
  globalThis.fetch = async (url, init) => {
    if (refuse && String(url).endsWith('/needs/create')) return { ok: true, json: async () => ({ ok: false, reason: 'not now' }) };
    return plain(url, init);
  };
  const field = (attr) => findAll(v.tree, (n) => n.props[attr])[0];
  const posted = (path) => v.posts.filter((p) => p.path.endsWith(path)).map((p) => p.body);
  const key = (over) => ({ key: 'Enter', preventDefault() {}, ...over });
  try {
    click(v.tree, 'data-dsh-bots-board-new');
    await v.rerender(1);
    const long = 'Compare what the five competitors charge in Europe and North America, and say where our own prices are off';
    field('data-dsh-bots-card-text').props.onChange({ target: { value: long } });
    field('data-dsh-bots-card-project').props.onChange({ target: { value: '+' } });
    await v.rerender(1);
    // Without a name for the project there is nothing to make yet.
    assert.equal(field('data-dsh-bots-card-start').props.disabled, true);
    assert.match(collect(v.tree).join(' '), /It gets a folder of its own, named after it/);
    field('data-dsh-bots-card-project-name').props.onChange({ target: { value: 'Pricing' } });
    await v.rerender(1);
    await new Promise((r) => setTimeout(r, 220));
    await v.rerender();
    assert.equal(field('data-dsh-bots-card-project-folder').props['data-dsh-bots-card-project-folder'], '~/code/Pricing');
    assert.match(collect(v.tree).join(' '), /Makes the folder ~\/code\/Pricing, where its tasks work/);
    // Enter alone is a new line; with ⌘ or Ctrl it starts the card.
    field('data-dsh-bots-card-text').props.onKeyDown(key({}));
    await v.rerender();
    assert.deepEqual(posted('/projects/save'), []);
    field('data-dsh-bots-card-text').props.onKeyDown(key({ metaKey: true }));
    await v.rerender();
    assert.deepEqual(posted('/projects/save'), [{ project: { name: 'Pricing', autoDir: true } }]);
    // The card was refused: the form stays, now under the project made, and trying again makes no other.
    assert.equal(field('data-dsh-bots-card-text').props.value, long);
    assert.equal(field('data-dsh-bots-card-project').props.value, 'pjnew00001');
    refuse = false;
    field('data-dsh-bots-card-text').props.onKeyDown(key({ ctrlKey: true }));
    await v.rerender();
    assert.equal(posted('/projects/save').length, 1);
    // A first line longer than a title is kept whole in the description.
    assert.deepEqual(posted('/needs/create'), [{ title: long, description: long, projectId: 'pjnew00001', assignee: '', start: true }]);
    assert.equal(field('data-dsh-bots-card-text'), undefined, 'the form closed');
  } finally {
    globalThis.fetch = plain;
    v.hooks.runCleanups();
  }
});

test('board: a new project\'s folder follows its name until another is given', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  const field = (attr) => findAll(v.tree, (n) => n.props[attr])[0];
  const named = async (name) => {
    field('data-dsh-bots-project-name').props.onChange({ target: { value: name } });
    await v.rerender(1);
    await new Promise((r) => setTimeout(r, 220));
    await v.rerender();
  };
  click(v.tree, 'data-dsh-bots-board-projects');
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-project-new');
  await v.rerender(1);
  assert.equal(field('data-dsh-bots-project-dir').props.value, '');
  await named('Website');
  assert.equal(field('data-dsh-bots-project-dir').props.value, '~/code/Website');
  assert.match(collect(v.tree).join(' '), /This folder is made when you save/);
  await named('Docs');
  assert.equal(field('data-dsh-bots-project-dir').props.value, '~/code/Docs');
  assert.match(collect(v.tree).join(' '), /This folder is there already/);
  // Enter in the name saves, and the Host names the folder.
  field('data-dsh-bots-project-name').props.onKeyDown({ key: 'Enter' });
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/projects/save')).body, { project: { name: 'Docs', key: '', repo: '', brief: '', autoDir: true } });
  // Emptied by hand: no folder, as the person says.
  click(v.tree, 'data-dsh-bots-project-new');
  await v.rerender(1);
  await named('Ideas');
  field('data-dsh-bots-project-dir').props.onChange({ target: { value: '' } });
  await v.rerender(1);
  assert.equal(field('data-dsh-bots-project-dir').props.value, '');
  click(v.tree, 'data-dsh-bots-project-save');
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/projects/save')).at(-1).body, { project: { name: 'Ideas', key: '', dir: '', repo: '', brief: '' } });
  v.hooks.runCleanups();
});

test('board: a project can give each task a branch; without Harness\'s plugin the switch is off and says what it needs', async (t) => {
  const open = async () => {
    const v = await openView('data-dsh-bots-needs-entry');
    click(v.tree, 'data-dsh-bots-board-projects');
    await v.rerender(1);
    click(v.tree, 'data-dsh-bots-project-edit', 'pjopc00001');
    await v.rerender(1);
    return v;
  };
  const field = (v, attr) => findAll(v.tree, (n) => n.props[attr])[0];
  const off = await open();
  assert.equal(field(off, 'data-dsh-bots-project-branches').props.disabled, true);
  assert.match(collect(field(off, 'data-dsh-bots-project-branches-off')).join(''), /turn it on under Plugins first/);
  click(off.tree, 'data-dsh-bots-project-save');
  await off.rerender();
  assert.equal('branches' in off.posts.find((p) => p.path.endsWith('/projects/save')).body.project, false, 'left alone');
  off.hooks.runCleanups();
  CAN_BRANCH.on = true;
  t.after(() => (CAN_BRANCH.on = false));
  const v = await open();
  assert.equal(field(v, 'data-dsh-bots-project-branches').props.disabled, false);
  assert.equal(field(v, 'data-dsh-bots-project-branches-off'), undefined);
  click(v.tree, 'data-dsh-bots-project-branches');
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-project-save');
  await v.rerender();
  assert.equal(v.posts.find((p) => p.path.endsWith('/projects/save')).body.project.branches, true);
  v.hooks.runCleanups();
});

test('board: projects are added, changed and removed from the board', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  click(v.tree, 'data-dsh-bots-board-projects');
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-project'] === 'pjopc00001').length, 1);
  assert.match(collect(v.tree).join(' '), /One-person company \/Users\/me\/opc/);
  click(v.tree, 'data-dsh-bots-project-new');
  await v.rerender(1);
  const field = (attr) => findAll(v.tree, (n) => n.props[attr])[0];
  // No folder dialog in this Host: the folder is typed.
  assert.equal(field('data-dsh-bots-project-pick'), undefined);
  field('data-dsh-bots-project-name').props.onChange({ target: { value: 'Website' } });
  await v.rerender(1);
  // With the desktop's folder dialog, the folder is picked; typing still works after.
  globalThis.__DSH_DIRECTORY_PICKER__ = { pick: async () => '/Users/me/code/site' };
  try {
    await v.rerender(1);
    field('data-dsh-bots-project-pick').props.onClick();
    await v.rerender(1);
    assert.equal(field('data-dsh-bots-project-dir').props.value, '/Users/me/code/site');
    assert.equal(field('data-dsh-bots-project-name').props.value, 'Website');
  } finally {
    delete globalThis.__DSH_DIRECTORY_PICKER__;
  }
  field('data-dsh-bots-project-dir').props.onChange({ target: { value: '~/code/site' } });
  await v.rerender(1);
  field('data-dsh-bots-project-brief').props.onChange({ target: { value: 'Astro, deployed on push.' } });
  await v.rerender(1);
  field('data-dsh-bots-project-repo').props.onChange({ target: { value: 'acme/site' } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-project-save');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/projects/save')).body, { project: { name: 'Website', key: '', dir: '~/code/site', repo: 'acme/site', brief: 'Astro, deployed on push.' } });
  // Changed: the id goes along.
  click(v.tree, 'data-dsh-bots-project-edit', 'pjopc00001');
  await v.rerender(1);
  assert.equal(field('data-dsh-bots-project-key').props.value, 'OPC');
  click(v.tree, 'data-dsh-bots-project-save');
  await v.rerender();
  assert.equal(v.posts.filter((p) => p.path.endsWith('/projects/save')).at(-1).body.project.id, 'pjopc00001');
  // Removed, after asking.
  click(v.tree, 'data-dsh-bots-project-remove', 'pjopc00001');
  await v.rerender(1);
  assert.match(collect(v.tree).join(' '), /Remove “One-person company”\?/);
  confirmButton(v.tree).props.onClick();
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/projects/delete')).body, { id: 'pjopc00001' });
  v.hooks.runCleanups();
});

test('board: a card in To do shows its reference and description, starts with whoever is chosen, moves between projects and is marked done', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  click(v.tree, 'data-dsh-bots-need', 'ntodo0001');
  await v.rerender();
  const detail = () => findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'ntodo0001')[0];
  const text = collect(detail()).join(' ');
  assert.match(text, /OPC-2 Pricing page To do/);
  assert.match(text, /Description .*Three tiers, yearly toggle\./);
  assert.doesNotMatch(text, /What you said/, 'the card itself is not repeated as the person\'s words');
  assert.match(text, /Board/);
  findAll(v.tree, (n) => n.props['data-dsh-bots-need-assignee'] === 'ntodo0001')[0].props.onChange({ target: { value: 'bot-c' } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-need-start', 'ntodo0001');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/ntodo0001/start')).body, { assignee: 'bot-c' });
  findAll(v.tree, (n) => n.props['data-dsh-bots-need-project'] === 'ntodo0001')[0].props.onChange({ target: { value: '' } });
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/ntodo0001/save')).body, { projectId: '' });
  click(v.tree, 'data-dsh-bots-need-describe', 'ntodo0001');
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-need-description-input'])[0].props.onChange({ target: { value: 'Two tiers.' } });
  await v.rerender(1);
  click(v.tree, 'data-dsh-bots-need-description-save');
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/needs/ntodo0001/save')).at(-1).body, { description: 'Two tiers.' });
  // Nothing under way: marked done at once.
  click(v.tree, 'data-dsh-bots-need-done', 'ntodo0001');
  await v.rerender();
  assert.ok(v.posts.some((p) => p.path.endsWith('/needs/ntodo0001/done')));
  v.hooks.runCleanups();
});

test('board: a card in To do shows what it was filed with, and one of them can be taken off before it starts', async () => {
  const kept = NEED_DETAIL.ntodo0001;
  NEED_DETAIL.ntodo0001 = { ...kept, images: [{ id: 'att000000001', url: '/__dsh_bots/image/att000000001', width: 800, height: 600, name: 'login.png' }], files: [{ path: '/Users/me/opc/docs/plan.md', name: 'docs/plan.md' }, { path: '/Users/me/opc/notes.txt', name: 'notes.txt' }] };
  try {
    const v = await openView('data-dsh-bots-needs-entry');
    click(v.tree, 'data-dsh-bots-need', 'ntodo0001');
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-attachments'])[0].props['data-dsh-bots-need-attachments'], 3);
    assert.deepEqual(findAll(v.tree, (n) => n.props['data-dsh-bots-need-file']).map((n) => n.props['data-dsh-bots-need-file']), ['/Users/me/opc/docs/plan.md', '/Users/me/opc/notes.txt']);
    click(v.tree, 'data-dsh-bots-need-file-remove', '/Users/me/opc/notes.txt');
    await v.rerender();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/ntodo0001/save')).body, { files: ['/Users/me/opc/docs/plan.md'] });
    click(v.tree, 'data-dsh-bots-need-image-remove', 'att000000001');
    await v.rerender();
    assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/needs/ntodo0001/save')).at(-1).body, { images: [] });
    v.hooks.runCleanups();
  } finally {
    NEED_DETAIL.ntodo0001 = kept;
  }
});

test('board: a card started from the board shows in the chat with its reference, which opens the card', async () => {
  const card = { id: 'pcard0001', from: 'user', to: 'bot-b', chat: 'bot-a', kind: 'user', text: 'Pricing page\n\nThree tiers.', at: T0 + 10 * MIN, thread: 'panel:sess-a', ticket: 'tworking1', need: 'ntodo0001', card: { id: 'ntodo0001', title: 'Pricing page', ref: 'OPC-2' } };
  const v = await threadsChat({ items: [...mainItems(), card] });
  const [msg] = findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-msg-id'] === 'pcard0001');
  assert.match(collect(msg).join(' '), /^Card OPC-2 to Bob · .* Open task /);
  click(msg, 'data-dsh-bots-msg-card', 'ntodo0001');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'ntodo0001').length, 1);
  v.hooks.runCleanups();
});

test('chat: a message about a task opens its request too, from beside Open task; not a task of no request, nor twice next to a card (#81)', async () => {
  const request = { id: 'ntodo0001', title: 'Pricing page', ref: 'OPC-2' };
  const at = (n) => T0 + (10 + 6 * n) * MIN;
  const items = [
    ...mainItems(),
    { id: 'q-report', from: 'bot-b', to: 'user', chat: 'bot-a', kind: 'reply', text: 'The page is up.', at: at(0), thread: 'panel:sess-a', ticket: 'tworking1', status: 'done', request },
    { id: 'q-follow', from: 'user', to: 'bot-b', chat: 'bot-a', kind: 'user', text: 'Make the toggle yearly.', at: at(1), thread: 'panel:sess-a', ticket: 'tworking1', request },
    { id: 'q-card', from: 'user', to: 'bot-b', chat: 'bot-a', kind: 'user', text: 'Pricing page', at: at(2), thread: 'panel:sess-a', ticket: 'tworking1', need: request.id, card: request, request },
    // A schedule's task is for no request.
    { id: 'q-none', from: 'bot-b', to: 'user', chat: 'bot-a', kind: 'reply', text: 'The nightly check passed.', at: at(3), thread: 'panel:sess-a', ticket: 'tdone0001', status: 'done' },
  ];
  const v = await threadsChat({ items });
  const row = (id) => findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-msg-id'] === id)[0];
  const links = (id) => findAll(row(id), (n) => n.props['data-dsh-bots-msg-request']);
  for (const id of ['q-report', 'q-follow']) {
    assert.match(collect(row(id)).join(' '), /Open task Open request/, id);
    assert.deepEqual(links(id).map((n) => [n.props['data-dsh-bots-msg-request'], n.props.title]), [['ntodo0001', 'OPC-2 · Pricing page']], id);
  }
  assert.equal(findAll(row('q-card'), (n) => n.props['data-dsh-bots-msg-card']).length, 1);
  assert.equal(links('q-card').length, 0, 'its card link goes there already');
  assert.match(collect(row('q-none')).join(' '), /Open task/);
  assert.equal(links('q-none').length, 0);
  click(row('q-report'), 'data-dsh-bots-msg-request', 'ntodo0001');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'ntodo0001').length, 1);
  v.hooks.runCleanups();
});

test('chat: between bots a row still opens its task, with a button beside it for the request; Full has the link in its header (#81)', async () => {
  const request = { id: 'ntodo0001', title: 'Pricing page', ref: 'OPC-2' };
  const TRAFFIC = () => {
    DELEGATIONS();
    for (const m of MESSAGES) if (m.ticket === 'tworking1') m.request = request;
  };
  const group = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-traffic'])[1];
  for (const botMessages of ['line', 'short']) {
    await withLive({ state: { display: { botMessages } } }, () =>
      withFixtures(TRAFFIC, async () => {
        const v = await openTab('chat', 'bot-a');
        await v.rerender();
        const rows = findAll(group(v), (n) => n.props.className === 'dshb-tline');
        assert.equal(rows.length, 3);
        assert.ok(rows.every((r) => findAll(r, (n) => n.type === 'button').length === 1), 'no button inside a button');
        assert.deepEqual(findAll(group(v), (n) => n.type === 'button' && n.props['data-dsh-bots-msg-request']).map((n) => n.props.title), ['Open request: OPC-2 · Pricing page', 'Open request: OPC-2 · Pricing page']);
        assert.equal(findAll(group(v), (n) => n.props.className === 'dshb-taskopen').length, 3, 'a row for no request keeps the room, so the times line up');
        assert.equal(findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-traffic'])[0], (n) => n.props.className === 'dshb-taskopen').length, 0, 'a group with no request is as it was');
        rows[0].props.onClick({ stopPropagation() {} });
        await v.rerender();
        assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tworking1').length, 1);
        v.hooks.runCleanups();
      }),
    );
  }
  await withLive({ state: { display: { botMessages: 'full' } } }, () =>
    withFixtures(TRAFFIC, async () => {
      const v = await openTab('chat', 'bot-a');
      await v.rerender();
      assert.equal(findAll(group(v), (n) => n.type === 'button' && n.props['data-dsh-bots-msg-request']).length, 2);
      assert.match(collect(group(v)).join(' '), /Open task Open request/);
      click(group(v), 'data-dsh-bots-msg-request', 'ntodo0001');
      await v.rerender();
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'ntodo0001').length, 1);
      v.hooks.runCleanups();
    }),
  );
});

test('waiting cards: one whose wait is over but that did not start says why, on the board and on its page', async () => {
  const i = NEEDS.findIndex((r) => r.id === 'ntodo0001');
  const row = NEEDS[i];
  const reason = 'a file of this card was moved or deleted (notes.txt): put it back, or remove it from the card';
  NEEDS[i] = { ...row, after: [{ ...row.after[0], status: 'done' }], afterError: reason };
  try {
    const v = await openView('data-dsh-bots-needs-entry');
    const line = findAll(findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'ntodo0001')[0], (n) => n.props['data-dsh-bots-need-after'] === 'OPC-1')[0];
    assert.equal(line.props['data-error'], true);
    assert.equal(collect(line).join(''), `Did not start: ${reason}`);
    click(v.tree, 'data-dsh-bots-need', 'ntodo0001');
    await v.rerender();
    assert.ok(collect(v.tree).join(' ').includes(`They are done, but it did not start: ${reason}. Once that is fixed it starts by itself`));
    v.hooks.runCleanups();
  } finally {
    NEEDS[i] = row;
  }
});

test('waiting cards: a card in To do says what it waits for; its page adds and removes cards and names who takes it; a new card can start after one', async () => {
  const v = await openView('data-dsh-bots-needs-entry');
  const todo = findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === 'ntodo0001')[0];
  assert.equal(findAll(todo, (n) => n.props['data-dsh-bots-need-after'] === 'OPC-1').length, 1);
  assert.match(collect(todo).join(' '), /After OPC-1/);
  // A new card that starts after another: one button, saying when.
  click(v.tree, 'data-dsh-bots-board-new');
  await v.rerender(1);
  findAll(v.tree, (n) => n.props['data-dsh-bots-card-text'])[0].props.onChange({ target: { value: 'Launch post' } });
  await v.rerender(1);
  const select = findAll(v.tree, (n) => n.props['data-dsh-bots-card-after'])[0];
  assert.deepEqual(findAll(select, (n) => n.type === 'option').map((o) => o.props.value), ['', 'nwaiting1', 'nworking1', 'ntodo0001'], 'done and dropped cards are not waited for');
  select.props.onChange({ target: { value: 'nworking1' } });
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-card-later']).length, 0);
  assert.equal(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-card-start'])[0]).join(''), 'Start after OPC-1');
  click(v.tree, 'data-dsh-bots-card-start');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path.endsWith('/needs/create')).body, { title: 'Launch post', description: '', projectId: '', assignee: '', start: true, after: ['nworking1'] });
  // Its page: remove what it waits for, add another, and say who takes it then.
  click(v.tree, 'data-dsh-bots-need', 'ntodo0001');
  await v.rerender();
  assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-need-after-edit'] === 'ntodo0001')[0]).join(' '), /OPC-1 Q3 competitor pricing table In progress/);
  click(v.tree, 'data-dsh-bots-need-after-remove', 'nworking1');
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/needs/ntodo0001/save')).at(-1).body, { after: [] });
  const add = findAll(v.tree, (n) => n.props['data-dsh-bots-need-after-add'] === 'ntodo0001')[0];
  assert.deepEqual(findAll(add, (n) => n.type === 'option').map((o) => o.props.value), ['', 'nwaiting1'], 'nor offered here once done or dropped (#112), nor twice');
  add.props.onChange({ target: { value: 'nwaiting1' } });
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/needs/ntodo0001/save')).at(-1).body, { after: ['nworking1', 'nwaiting1'] });
  findAll(v.tree, (n) => n.props['data-dsh-bots-need-after-who'] === 'ntodo0001')[0].props.onChange({ target: { value: 'bot-b' } });
  await v.rerender();
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/needs/ntodo0001/save')).at(-1).body, { after: ['nworking1'], startWith: 'bot-b' });
  v.hooks.runCleanups();
});

test('channels: GitHub Issues pairs nobody: it shows the repositories it watches, the label, and who may start work', async () => {
  const GH_ENTRY = { ...TG_ENTRY, id: 'github-issues', channel: 'github', name: { en: 'GitHub Issues', zh: 'GitHub Issues' }, fields: [] };
  await withFixtures(() => {
    CATALOG.templates.push(GH_ENTRY);
    BOTS[0].apps = [{ id: 'gh1', template: 'github-issues', name: 'GitHub Issues', serverName: 'github-issues', enabled: true, values: { token: '••••••••', repos: 'acme/site' }, config: {} }];
    BOTS[0].channels = { gh1: { kind: 'github', state: 'connected', account: { username: 'acme-bots', name: '' }, paired: [], code: null, link: null, invite: null, scheduleReplies: true, ignored: { count: 3, lastName: 'drive-by' }, vouched: true, watching: { repos: ['acme/site'], label: 'bots' } } };
  }, async () => {
    const v = await openTab('connections', 'bot-a');
    const [panel] = findAll(v.tree, (n) => n.props['data-dsh-bots-channel'] === 'gh1');
    const text = collect(panel).join(' ');
    assert.match(text, /Online as @acme-bots/);
    assert.match(text, /Watching .*acme\/site/);
    assert.match(text, /gets the label bots becomes a card on the board/);
    assert.match(text, /Ignored 3 issues or comments from people who are not the repository's owner, members or collaborators \(last: drive-by\)/);
    assert.match(text, /Only the repository's owner, members and collaborators start work/);
    assert.doesNotMatch(text, /Paired people|Pair yourself|Nobody yet/);
    assert.equal(findAll(panel, (n) => n.props['data-dsh-bots-github-repo'] === 'acme/site')[0].props.href, 'https://github.com/acme/site/issues?q=is%3Aissue+is%3Aopen+label%3Abots');
    v.hooks.runCleanups();
  });
});

test('chat: a relayed file previews beside the draft and uses the producing task, not the displayed bot', async () => {
  const sessionId = 'ticket-release';
  const paths = ['/project/notes.txt', '/project/moved.md', '/project/report.docx', '/project/large.html', '/project/checklist.md'];
  const opened = [], reads = [];
  const files = { readBytes: async (sid, path, options, signal) => {
    reads.push([sid, path]);
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual(options, { range: { length: 256 * 1024 } });
    if (path === paths[1]) return { ok: false, error: { code: 'workspace-file/not-found' } };
    const text = path === paths[4] ? '## Review\n  - ![draft screenshot](./draft.png)' : 'Ready to ship';
    return { ok: true, value: { data: new TextEncoder().encode(text), eof: path !== paths[3] } };
  } };
  await withFixtures(() => MESSAGES.push({ id: 'relayed', at: Date.now(), kind: 'reply', from: 'bot-a', to: 'user', text: 'Ready', delivered: paths.map((path, index) => ({ path, sessionId, seq: 17, index })) }), async () => {
    const v = await openTab('chat', 'bot-a', { remote: { workspaceFiles: files }, uiWorkspace: { openSession: (sid) => opened.push(sid) } });
    const pane = () => findAll(v.tree, (n) => n.props['data-dsh-bots-preview-pane'])[0];
    const composer = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0];
    composer().props.onChange({ target: { value: 'Keep this draft' } });
    await v.rerender();
    for (const [i, expected] of [/Ready to ship/, /moved or deleted/, /No inline preview/, /too large/i, /draft screenshot/].entries()) {
      click(v.tree, 'data-dsh-bots-delivered-preview', paths[i].split('/').pop());
      await v.rerender();
      assert.ok(pane(), 'opens a Bots preview');
      assert.match(collect(pane()).join(' '), expected);
      assert.equal(composer().props.value, 'Keep this draft');
    }
    assert.equal(findAll(pane(), (n) => n.type === 'li').length, 1);
    assert.equal(findAll(pane(), (n) => n.type === 'img').length, 0, 'document images are not fetched');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-delivered-file'] === 'moved.md')[0].props['data-missing'], true);
    assert.deepEqual(reads, [paths[0], paths[1], paths[3], paths[4]].map((p) => [sessionId, p]));
    click(v.tree, 'data-dsh-bots-preview-close');
    await v.rerender();
    assert.equal(pane(), undefined);
    assert.equal(composer().props.value, 'Keep this draft');
    assert.deepEqual(opened, []);
  });
});

test('chat: hosts without workspace file reads keep the native preview, open and download actions (0.22)', async () => {
  const now = Date.now();
  const plan = { path: '/work/发布清单.md', name: '发布清单.md', sessionId: 'sess-a', seq: 12, index: 0 };
  const notes = { path: '/tmp/notes.txt', name: 'notes.txt', description: 'what I checked', sessionId: 'sess-a', seq: 12, index: 1, missing: true };
  await withFixtures(() => {
    MESSAGES.push(
      { id: 'd1', from: 'user', to: 'bot-a', text: 'Write the release checklist', at: now - 9_000, kind: 'user', thread: 'panel:sess-a' },
      { id: 'd2', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'The checklist is ready.', at: now - 8_000, kind: 'reply', thread: 'panel:sess-a', delivered: [plan] },
      { id: 'd3', from: 'bot-a', to: 'user', chat: 'bot-a', text: '', at: now - 7_000, kind: 'reply', thread: 'panel:sess-a', notSent: true, delivered: [notes] },
    );
  }, async () => {
    const opened = [];
    const resources = [];
    const asked = [];
    let mounted;
    const services = {
      uiWorkspace: {
        openSession: (id) => {
          opened.push(id);
          mounted = id;
        },
      },
      sidebarRight: { mounted: { getSnapshot: () => mounted }, openResource: (address) => resources.push(address) },
      sessions: { list: { getSnapshot: () => ({ byId: { 'sess-a': { cwd: '/work' } } }) } },
    };
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext({ services });
    exports.apply(ctx);
    mockFetch();
    const base = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const path = String(url);
      if (path === 'api/present.host') return { ok: true, json: async () => ({ name: 'Mac', available: true, fileManager: 'finder' }) };
      if (path.startsWith('api/present.open?')) {
        asked.push([init?.method, path]);
        return { ok: true, status: 204, json: async () => null };
      }
      return base(url, init);
    };
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    let tree = await renderSettled(panel, {}, hooks);
    const rerender = async (n = 3) => {
      for (let i = 0; i < n; i += 1) {
        hooks.rewind();
        tree = panel({});
        await flush();
      }
      hooks.rewind();
      tree = panel({});
    };
    findAll(tree, (n) => n.props['data-dsh-bots-row'] === 'bot-a')[0].props.onClick();
    await rerender();
    findAll(tree, (n) => n.props['data-dsh-bots-tab'] === 'chat')[0].props.onClick();
    await rerender();
    const row = (id) => findAll(tree, (n) => n.props['data-dsh-bots-msg-id'] === id)[0];
    const card = (name) => findAll(tree, (n) => n.props['data-dsh-bots-delivered-file'] === name)[0];
    assert.deepEqual(findAll(tree, (n) => n.props['data-dsh-bots-delivered-file']).map((n) => n.props['data-dsh-bots-delivered-file']), ['发布清单.md', 'notes.txt']);
    // Words and the card under them; files alone in the main chat say they reached no topic, and have no empty words.
    assert.equal(findAll(row('d2'), (n) => n.props['data-dsh-bots-reply-text']).length, 1);
    assert.equal(findAll(row('d2'), (n) => n.props['data-dsh-bots-files-not-sent']).length, 0);
    assert.equal(findAll(row('d3'), (n) => n.props['data-dsh-bots-reply-text']).length, 0);
    assert.equal(collect(findAll(row('d3'), (n) => n.props['data-dsh-bots-files-not-sent'])[0]).join(''), 'Not sent to a topic');
    assert.match(collect(card('发布清单.md')).join(' '), /发布清单\.md Preview in Harness/);
    // One that is gone says so, and does nothing.
    assert.match(collect(card('notes.txt')).join(' '), /notes\.txt No longer there: moved or deleted/);
    assert.equal(card('notes.txt').props['data-missing'], true);
    assert.equal(findAll(card('notes.txt'), (n) => n.props['data-dsh-bots-delivered-preview'])[0].props.disabled, true);
    assert.equal(findAll(card('notes.txt'), (n) => n.props['data-dsh-bots-delivered-open']).length, 0);
    assert.equal(findAll(card('notes.txt'), (n) => n.props['data-dsh-bots-delivered-save'])[0].props.disabled, true);
    // A click previews it in Harness: its conversation, and the file beside it by its path in that conversation's folder.
    findAll(card('发布清单.md'), (n) => n.props['data-dsh-bots-delivered-preview'])[0].props.onClick();
    assert.deepEqual(opened, ['sess-a']);
    assert.deepEqual(resources, [`dsh-resource://file/session/sess-a/${encodeURIComponent('发布清单.md')}`]);
    // Harness can open it on this computer: by where it recorded the file, never by its path.
    findAll(card('发布清单.md'), (n) => n.props['data-dsh-bots-delivered-open'])[0].props.onClick({ stopPropagation() {} });
    await flush();
    assert.deepEqual(asked, [['POST', 'api/present.open?sessionId=sess-a&seq=12&index=0']]);
    hooks.runCleanups();
  });
});

// Ada relays a file from a task whose session works in the project folder.
async function openWorkspacePreview(list, { name = 'result.md', services = {}, blob = false } = {}) {
  const sessionId = 'ticket-tworking1';
  const cwd = PROJECTS[0].dir;
  const file = { name, path: `${cwd}/${name}`, sessionId, seq: 12, index: 0 };
  const reads = [];
  const readBytes = async (id, path) => {
    reads.push([id, path]);
    const data = new TextEncoder().encode(path.path ?? path);
    return { ok: true, value: { data: blob ? new Blob([data]) : data, eof: true } };
  };
  const v = await threadsChat({
    items: [{ ...mainItems()[2], delivered: [file] }],
    services: {
      sessions: { list: { getSnapshot: () => ({ byId: { [sessionId]: { cwd } } }) } },
      remote: { workspaceFiles: { list, readBytes } },
      ...services,
    },
  });
  click(v.tree, 'data-dsh-bots-delivered-preview', file.name);
  await v.rerender();
  const pane = () => findAll(v.tree, (n) => n.props['data-dsh-bots-preview-pane'] !== undefined)[0];
  assert.ok(pane(), 'the file card opens the preview pane');
  const folderClick = async (attr, path) => {
    click(pane(), `data-dsh-bots-preview-folder-${attr}`, path);
    await v.rerender();
  };
  const entries = () => attrs(pane(), 'data-dsh-bots-preview-folder-entry');
  return { sessionId, pane, folderClick, entries, reads, rerender: v.rerender };
}

const folderListing = (path, entries, truncated = false) => ({ ok: true, value: { path, entries, truncated } });

test('preview folder browses the source task’s workspace from a delivered card and selects a nested file', async () => {
  const calls = [];
  const v = await openWorkspacePreview(async (sessionId, path, signal) => {
    calls.push([sessionId, path, signal]);
    if (path !== '.') return folderListing(path, [{ name: '设计 说明.md', type: 'file' }]);
    return folderListing('.', [
      { name: 'docs', type: 'directory' }, { name: '.gitignore', type: 'file' }, { name: 'link', type: 'other' },
      null, { name: '..', type: 'directory' }, { name: '/tmp', type: 'directory' }, { name: 'a/b', type: 'file' },
      { name: '..\\outside', type: 'file' }, { name: 'C:outside', type: 'directory' }, { name: 'a\0b', type: 'file' },
    ], true);
  });
  const expanded = () => findAll(v.pane(), (n) => n.props['data-dsh-bots-preview-folder-toggle'])[0].props['aria-expanded'];
  assert.equal(expanded(), false);
  assert.deepEqual(calls, []);
  await v.folderClick('toggle');
  assert.equal(expanded(), true);
  assert.deepEqual(v.entries().sort(), ['.gitignore', 'docs']);
  assert.match(collect(v.pane()).join(' '), /Only part of this folder is shown/);
  await v.folderClick('entry', 'docs');
  assert.deepEqual(v.entries(), ['docs/设计 说明.md']);
  await v.folderClick('up');
  assert.deepEqual(v.entries().sort(), ['.gitignore', 'docs']);
  await v.folderClick('entry', 'docs');
  await v.folderClick('entry', 'docs/设计 说明.md');
  assert.equal(expanded(), false);
  assert.deepEqual(v.entries(), []);
  assert.deepEqual(v.reads.at(-1), [v.sessionId, 'docs/设计 说明.md']);
  assert.deepEqual(calls.map(([id, path]) => [id, path]), ['.', 'docs', '.', 'docs'].map((path) => [v.sessionId, path]));
  assert.ok(calls.every(([, , signal]) => signal instanceof AbortSignal));
});

test('on Harness 0.4 a preview asks for files and folders by their full path, and reads the Blob it gets', async () => {
  const cwd = PROJECTS[0].dir;
  const calls = [];
  const v = await openWorkspacePreview(async (sessionId, at, signal) => {
    calls.push([sessionId, at]);
    assert.ok(signal instanceof AbortSignal);
    return folderListing('', at.path === cwd ? [{ name: 'docs', type: 'directory' }] : [{ name: 'notes.md', type: 'file' }]);
  }, { services: { 'remote:workspaceFiles': {} }, blob: true });
  await v.rerender();
  assert.deepEqual(v.reads, [[v.sessionId, { path: `${cwd}/result.md` }]]);
  assert.match(collect(v.pane()).join(' '), new RegExp(`${cwd}/result\\.md`));
  await v.folderClick('toggle');
  await v.folderClick('entry', 'docs');
  await v.folderClick('entry', 'docs/notes.md');
  assert.deepEqual(calls, [cwd, `${cwd}/docs`].map((path) => [v.sessionId, { path }]));
  assert.deepEqual(v.reads.at(-1), [v.sessionId, { path: `${cwd}/docs/notes.md` }]);
});

test('a file opened beside its conversation is addressed by its full path on Harness 0.4, by its path in the folder before', async () => {
  const cwd = PROJECTS[0].dir;
  for (const [services, path] of [[{ 'remote:workspaceFiles': {} }, `${cwd}/report.docx`], [{}, 'report.docx']]) {
    const resources = [];
    let mounted;
    const v = await openWorkspacePreview(undefined, { name: 'report.docx', services: {
      ...services,
      uiWorkspace: { openSession: (id) => { mounted = id; } },
      sidebarRight: { mounted: { getSnapshot: () => mounted }, openResource: (address) => resources.push(address) },
    } });
    findAll(v.pane(), (n) => n.type === 'button' && n.props.className === 'dshb-link').at(-1).props.onClick();
    assert.deepEqual(resources, [`dsh-resource://file/session/${v.sessionId}/${path}`]);
  }
});

test('preview folder cancels a collapsed request and ignores its late response after reopening', async () => {
  let finish, firstSignal;
  let calls = 0;
  const v = await openWorkspacePreview((_sessionId, path, signal) => {
    if (++calls > 1) return folderListing(path, [{ name: 'current.txt', type: 'file' }]);
    firstSignal = signal;
    return new Promise((resolve) => { finish = resolve; });
  });
  await v.folderClick('toggle');
  await v.folderClick('toggle');
  assert.equal(firstSignal.aborted, true);
  await v.folderClick('toggle');
  finish(folderListing('.', [{ name: 'old.txt', type: 'file' }]));
  await v.rerender();
  assert.deepEqual(v.entries(), ['current.txt']);
  assert.equal(calls, 2);
});

test('preview folder stays hidden on a host that can read files but cannot list them', async () => {
  const v = await openWorkspacePreview();
  assert.deepEqual(attrs(v.pane(), 'data-dsh-bots-preview-folder-toggle'), []);
  assert.ok(v.reads.some(([id]) => id === v.sessionId));
});

/** Outputs and drafts are local to one conversation; the underlying files keep their source. */
const resultFile = (sessionId, path, seq = 1) => ({ sessionId, path, seq, index: 0, name: path.split('/').pop() });
const resultServices = (reads = []) => ({
  remote: { workspaceFiles: {
    readBytes: async (sessionId, path) => {
      reads.push([sessionId, path]);
      return { ok: true, value: { data: new TextEncoder().encode('Document ' + reads.length), eof: true } };
    },
  } },
});

test('outputs group repeated deliveries by source and path, filter without reading files, then refresh on demand', async () => {
  const reads = [];
  const path = '/work/proposal.md';
  const files = [resultFile('first', path), resultFile('second', path), resultFile('first', path, 3),
    ...Array.from({ length: 5 }, (_, i) => resultFile('first', '/work/extra' + i + '.txt', 4 + i))];
  const v = await threadsChat({
    items: files.map((file, i) => ({ ...mainItems()[2], id: 'report' + i, delivered: [file] })),
    services: resultServices(reads),
  });
  click(v.tree, 'data-dsh-bots-workspace', 'chat');
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-result'), [...files.slice(3).reverse().map((f) => f.path), path, path]);
  findAll(v.tree, (n) => n.type === 'input' && n.props.type === 'search' && n.props.placeholder?.includes('description'))[0].props.onChange({ target: { value: 'PROPOSAL' } });
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-result'), [path, path]);
  assert.equal(reads.length, 0);
  findAll(v.tree, (n) => n.props['data-dsh-bots-result'] === path)[1].props.onClick();
  await v.rerender();
  assert.deepEqual(reads, [['second', path]]);
  click(v.tree, 'data-dsh-bots-result-refresh');
  await v.rerender();
  assert.deepEqual(reads[1], ['second', path]);
  click(v.tree, 'data-dsh-bots-results-back');
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-result'), [path, path], 'Back keeps the search');
  const search = findAll(v.tree, (n) => n.type === 'input' && n.props.type === 'search' && n.props.placeholder?.includes('description'))[0];
  assert.equal(search.props.value, 'PROPOSAL');
  search.props.onChange({ target: { value: '' } });
  await v.rerender();
  assert.equal(attrs(v.tree, 'data-dsh-bots-result').length, 7);
});

test('outputs: revising a relayed file appends to the draft and never sends; references deduplicate', async () => {
  const f = resultFile('ticket-delegate', '/project/设计稿.md');
  const v = await threadsChat({ items: [{ ...mainItems()[2], delivered: [f] }], services: resultServices() });
  const input = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props;
  input().onChange({ target: { value: 'Draft first' } });
  click(v.tree, 'data-dsh-bots-delivered-preview', f.name);
  await v.rerender();
  click(v.tree, 'data-dsh-bots-result-attach');
  await v.rerender();
  assert.equal(input().value, 'Draft first');
  click(v.tree, 'data-dsh-bots-result-revise');
  await v.rerender();
  assert.match(input().value, /^Draft first\n\nPlease revise/);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-file-ref'), [f.path]);
  assert.equal(v.posts.filter((p) => p.path.endsWith('/send')).length, 0);
  click(v.tree, 'data-dsh-bots-send');
  await v.rerender();
  const sent = v.posts.filter((p) => p.path.endsWith('/send'));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.files, [f.path]);
  assert.equal(sent[0].body.to, 'bot-a');
});

test('outputs in a thread add to that thread, not the home draft', async () => {
  const f = resultFile('ticket-writer', '/desk/notes.txt');
  const replies = beijingReplies();
  replies[1].delivered = [f];
  const v = await threadsChat({ replies: { pbeijing1: replies }, services: resultServices() });
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-workspace', 'thread');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-result', f.path);
  await v.rerender();
  click(v.tree, 'data-dsh-bots-result-revise');
  await v.rerender();
  assert.deepEqual(attrs(pane(v.tree), 'data-dsh-bots-file-ref'), [f.path]);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props.value, '');
  click(v.tree, 'data-dsh-bots-thread-send', 'pbeijing1');
  await v.rerender();
  const sent = v.posts.find((p) => p.path.endsWith('/send'));
  assert.equal(sent.body.replyTo, 'pbeijing1');
  assert.deepEqual(sent.body.files, [f.path]);
});

test('workspace files can open before the first delivery and the menu references the correct path', async () => {
  const services = resultServices();
  const requests = [];
  services.sessions = { list: { getSnapshot: () => ({ byId: { 'sess-a': { cwd: '/my project' } } }) } };
  services.remote.workspaceFiles.list = async (sid, path) => {
    requests.push([sid, path]);
    return folderListing(path, [{ name: 'hero.png', type: 'file' }]);
  };
  const v = await threadsChat({ services });
  click(v.tree, 'data-dsh-bots-workspace', 'chat');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-preview-folder-toggle');
  await v.rerender();
  assert.deepEqual(requests, [['sess-a', '.']]);
  findAll(v.tree, (n) => n.props['data-dsh-bots-preview-folder-entry'] === 'hero.png')[0].props.onContextMenu({ preventDefault() {} });
  await v.rerender();
  findAll(v.tree, (n) => n.props.role === 'menuitem' && collect(n).includes('Reference'))[0].props.onClick();
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-file-ref'), ['/my project/hero.png']);
  assert.equal(v.posts.filter((p) => p.path.endsWith('/send')).length, 0);
});

test('a relative path in another session without a known folder is never attached to the home draft', async () => {
  const services = resultServices();
  services.remote.workspaceFiles.list = async (sid, path) => folderListing(path, [{ name: 'other.txt', type: 'file' }]);
  const v = await threadsChat({ items: [{ ...mainItems()[2], delivered: [resultFile('ticket-remote', '/other/paper.md')] }], services });
  click(v.tree, 'data-dsh-bots-delivered-preview', 'paper.md');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-preview-folder-toggle');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-preview-folder-entry', 'other.txt');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-result-attach');
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-file-ref'), []);
  assert.match(collect(v.tree).join(' '), /Cannot safely reference/);
});

test('outputs: a new delivery signals an update without changing the current preview or draft', async () => {
  const f = resultFile('ticket-writer', '/project/brief.txt');
  const reads = [];
  const oldInterval = globalThis.setInterval;
  let poll;
  globalThis.setInterval = (fn, ms, ...args) => {
    if (ms === 3000) poll = fn;
    return oldInterval(fn, ms, ...args);
  };
  try {
    const v = await threadsChat({ items: [{ ...mainItems()[2], delivered: [f] }], services: resultServices(reads) });
    click(v.tree, 'data-dsh-bots-delivered-preview', f.name);
    await v.rerender();
    const input = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props;
    input().onChange({ target: { value: 'Do not replace me' } });
    v.host.items = [...v.host.items, { ...mainItems()[2], id: 'new', delivered: [{ ...f, seq: 2 }] }];
    poll();
    await v.rerender();
    assert.equal(reads.length, 1);
    assert.match(collect(v.tree).join(' '), /Document 1/);
    click(v.tree, 'data-dsh-bots-result-update');
    await v.rerender();
    assert.match(collect(v.tree).join(' '), /Document 2/);
    assert.equal(input().value, 'Do not replace me');
    assert.deepEqual(attrs(v.tree, 'data-dsh-bots-result-update'), []);
  } finally { globalThis.setInterval = oldInterval; }
});

for (const scope of ['ticket', 'need']) {
  test('outputs: a file on a ' + scope + ' report stays in that composer', async () => {
    const task = scope === 'ticket';
    const report = task ? TICKET_DETAIL.tquestion.reports[0] : NEED_HISTORY.nwaiting1.at(-1);
    const file = resultFile('ticket-tquestion', '/design/palette.md');
    const before = report.files;
    report.files = [file];
    try {
      const v = await openView(task ? 'data-dsh-bots-tasks-entry' : 'data-dsh-bots-needs-entry', resultServices());
      click(v.tree, task ? 'data-dsh-bots-task' : 'data-dsh-bots-need', task ? 'tquestion' : 'nwaiting1');
      await v.rerender();
      if (!task) {
        click(v.tree, 'data-dsh-bots-need-history-toggle', 'nwaiting1');
        await v.rerender();
      }
      click(v.tree, 'data-dsh-bots-workspace', scope);
      await v.rerender();
      click(v.tree, 'data-dsh-bots-result', file.path);
      await v.rerender();
      click(v.tree, 'data-dsh-bots-result-revise');
      await v.rerender();
      const composer = findAll(v.tree, (n) => n.props['data-dsh-bots-' + scope + '-composer'])[0];
      assert.match(composer.props.value, /Please revise/);
      assert.deepEqual(attrs(v.tree, 'data-dsh-bots-file-ref'), [file.path]);
      assert.ok(!v.posts.some((p) => p.path.endsWith('/message')));
    } finally {
      if (before === undefined) delete report.files;
      else report.files = before;
    }
  });
}

test('outputs: show a compact source folder but read and reference the full original path', async () => {
  const reads = [];
  const services = resultServices(reads);
  const cwd = '/long/home/path/launch';
  const f = resultFile('ticket-writer', cwd + '/reports/brief.md');
  const other = resultFile('ticket-review', 'C:\\work\\review\\brief.md');
  services.sessions = { list: { getSnapshot: () => ({ byId: {
    'ticket-writer': { cwd }, 'ticket-review': { cwd: 'C:\\work\\review' },
  } }) } };
  const v = await threadsChat({ items: [{ ...mainItems()[2], delivered: [f, other] }], services });
  click(v.tree, 'data-dsh-bots-workspace', 'chat');
  await v.rerender();
  const rows = findAll(v.tree, (n) => n.props['data-dsh-bots-result']);
  assert.deepEqual(rows.map((n) => collect(n).join(' ')), ['brief.md launch / reports', 'brief.md review']);
  assert.equal(rows[0].props.title, f.path);
  click(v.tree, 'data-dsh-bots-result', f.path);
  await v.rerender();
  click(v.tree, 'data-dsh-bots-result-attach');
  await v.rerender();
  assert.deepEqual(reads, [[f.sessionId, f.path]]);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-file-ref'), [f.path]);
});

const oaOrigin = 'https://artifacts.example';
const oaPage = oaOrigin + '/p/F8_abc-9';
const oaState = { apps: [{ template: 'open-agent-artifacts', values: { origin: oaOrigin, token: '••••••••' } }] };
const oaMessage = (text) => ({ id: 'oa1', kind: 'reply', text, from: 'bot-a', to: 'user', chat: 'bot-a', at: Date.now() });

test('OAA: a trusted page is opt-in, deduplicated, and edits are only staged as a link in its own draft', async () => {
  const v = await threadsChat({ items: [oaMessage('[Route plan](' + oaPage + ') ' + oaPage)], state: oaState });
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-artifact'), ['F8_abc-9']);
  assert.equal(findAll(v.tree, (n) => n.type === 'iframe').length, 0);
  click(v.tree, 'data-dsh-bots-workspace', 'chat');
  await v.rerender();
  const pane = findAll(v.tree, (n) => n.props['data-dsh-bots-preview-pane'])[0];
  assert.match(collect(pane).join(' '), /Route plan/);
  assert.deepEqual(attrs(pane, 'data-dsh-bots-artifact'), ['F8_abc-9']);
  click(pane, 'data-dsh-bots-artifact', 'F8_abc-9');
  await v.rerender();
  const frame = findAll(v.tree, (n) => n.type === 'iframe')[0];
  assert.equal(frame.props.src, oaPage + '?embed=1&lang=en');
  assert.equal(frame.props.referrerPolicy, 'no-referrer');
  assert.doesNotMatch(frame.props.sandbox, /allow-top-navigation|allow-popups/);
  click(v.tree, 'data-dsh-bots-artifact-revise');
  await v.rerender();
  const draft = findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props.value;
  assert.ok(draft.includes(oaPage));
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-file-ref'), []);
  assert.equal(v.posts.filter((x) => x.path.endsWith('/send')).length, 0);
});

test('OAA: unconfigured servers, lookalikes, credentials, shares and code do not create interactive previews', async () => {
  const urls = ['https://artifacts.example.evil/p/F8_abc-9', 'https://user@artifacts.example/p/F8_abc-9',
    oaPage + '#token=demo', oaPage + '?token=demo', oaOrigin + '/s/public', oaOrigin + '/p/a/b', '`' + oaPage + '`'];
  for (const [state, text] of [[{}, oaPage], [oaState, urls.join(' ')], [{ apps: [{ ...oaState.apps[0], issue: 'disabled' }] }, oaPage]]) {
    const v = await threadsChat({ items: [oaMessage(text)], state, services: resultServices() });
    assert.deepEqual(attrs(v.tree, 'data-dsh-bots-artifact'), []);
    assert.deepEqual(attrs(v.tree, 'data-dsh-bots-workspace'), []);
  }
});

test('OAA: pinned versions use viewer credentials and strictly numeric version links', async () => {
  const v = await threadsChat({ items: [oaMessage(oaPage)], state: oaState, services: resultServices() });
  click(v.tree, 'data-dsh-bots-artifact', 'F8_abc-9');
  await v.rerender();
  const initial = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, opts) => {
    if (!String(url).startsWith(oaOrigin)) return initial(url, opts);
    requests.push({ url, opts });
    return { ok: true, json: async () => ({ versions: [{ seq: 1 }, { seq: 3 }, { seq: '2' }, { seq: -1 }, { seq: 3 }] }) };
  };
  click(v.tree, 'data-dsh-bots-artifact-history');
  await v.rerender();
  assert.equal(requests[0].url, oaOrigin + '/api/v1/artifacts/F8_abc-9/versions');
  assert.equal(requests[0].opts.credentials, 'include');
  assert.equal(requests[0].opts.headers, undefined);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-artifact-version'), [3, 1]);
  click(v.tree, 'data-dsh-bots-artifact-version', 1);
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.type === 'iframe')[0].props.src, oaPage + '/full?version=1&embed=1&lang=en');
  click(v.tree, 'data-dsh-bots-artifact-revise');
  await v.rerender();
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props.value.includes(oaPage + '/full?version=1'));
});

test('local artifacts: no server settings, no startup before click, no viewer address or grant in the draft', async () => {
  const marker = '[[artifact:AB31|Route planner]]';
  const v = await threadsChat({ items: [oaMessage('Ready\n' + marker)], state: { apps: [], localArtifacts: true } });
  const base = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, options) => {
    if (!String(url).endsWith('/local-artifacts/view')) return base(url, options);
    seen.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ ok: true, origin: 'http://127.0.0.1:59088', token: 'test-viewer' }) };
  };
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-artifact'), ['AB31']);
  assert.doesNotMatch(collect(v.tree).join(' '), /\[\[artifact:/);
  click(v.tree, 'data-dsh-bots-workspace', 'chat');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-local-create');
  await v.rerender();
  assert.equal(seen.length, 0);
  const input = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props;
  assert.match(input().value, /interactive artifact/);
  click(v.tree, 'data-dsh-bots-artifact', 'AB31');
  await v.rerender();
  assert.deepEqual(seen, [{ id: 'AB31' }]);
  const frame = findAll(v.tree, (n) => n.type === 'iframe')[0];
  assert.match(frame.props.src, /^http:\/\/127\.0\.0\.1:59088\/p\/AB31/);
  click(v.tree, 'data-dsh-bots-artifact-revise');
  await v.rerender();
  assert.ok(input().value.includes(marker));
  assert.doesNotMatch(input().value, /127\.0\.0\.1|test-viewer/);
  assert.equal(v.posts.filter((p) => p.path.endsWith('/send')).length, 0);
});

test('local artifacts: refuse a non-loopback preview grant and leave ordinary HTML static', async () => {
  const v = await threadsChat({ items: [oaMessage('[[artifact:AB31|Planner]]')], state: { apps: [], localArtifacts: true } });
  const base = globalThis.fetch;
  globalThis.fetch = (url, options) => String(url).endsWith('/local-artifacts/view')
    ? Promise.resolve({ ok: true, json: async () => ({ ok: true, origin: 'https://remote.example', token: 'test-viewer' }) })
    : base(url, options);
  click(v.tree, 'data-dsh-bots-artifact', 'AB31');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.type === 'iframe').length, 0);
  assert.match(collect(v.tree).join(' '), /Cannot open this local artifact/);
});

test('chat: Outputs and New topic belong to the header, including when only file deliveries are enabled', async () => {
  const file = resultFile('ticket-a', '/report.md');
  const v = await threadsChat({
    state: { openArtifacts: { enabled: false, supported: true }, localArtifacts: false },
    items: [{ ...oaMessage('[[artifact:ab|Demo]]'), delivered: [file] }],
    services: resultServices(),
  });
  const actions = findAll(v.tree, (n) => n.props.className === 'dshb-detail-actions')[0];
  assert.deepEqual(attrs(actions, 'data-dsh-bots-workspace'), ['chat']);
  assert.deepEqual(attrs(actions, 'data-dsh-bots-new-topic'), ['chat']);
  assert.equal(attrs(v.tree, 'data-dsh-bots-new-topic').length, 1);
  assert.equal(attrs(v.tree, 'data-dsh-bots-workspace').length, 1);
  click(actions, 'data-dsh-bots-workspace', 'chat');
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-result'), [file.path]);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-local-create'), []);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-artifact'), []);
  click(v.tree, 'data-dsh-bots-result', file.path);
  await v.rerender();
  assert.match(collect(v.tree).join(' '), /Document 1/);
});

test('Apps: Open Artifacts is an ordinary installed app, searchable and configurable outside Featured', async () => {
  const state = { openArtifacts: { enabled: true, supported: true }, localArtifacts: true };
  const v = await threadsChat({ state });
  const base = globalThis.fetch;
  let changes = 0;
  globalThis.fetch = async (url, init) => {
    if (init?.method !== 'POST' || !String(url).endsWith('/settings')) return base(url, init);
    const patch = JSON.parse(init.body).patch;
    assert.deepEqual(patch, { openArtifacts: false });
    state.openArtifacts.enabled = state.localArtifacts = false;
    changes++;
    return { ok: true, json: async () => ({ ok: true, settings: patch }) };
  };
  click(v.tree, 'data-dsh-bots-apps-entry');
  await v.rerender();
  const toggle = () => findAll(v.tree, (n) => n.props['data-dsh-bots-oa-toggle'])[0];
  assert.equal(attrs(v.tree, 'data-dsh-bots-open-artifacts').length, 1);
  assert.equal(toggle().props['aria-checked'], true);
  const row = findAll(v.tree, (n) => n.props['data-dsh-bots-app'] === 'open-artifacts')[0];
  assert.ok(row);
  assert.match(collect(row).join(' '), /interactive pages and charts/);
  assert.doesNotMatch(collect(row).join(' '), /System plugin|downloadable|default|mcp__/i);
  assert.match(collect(v.tree).join(' '), /Added \(3\)/);
  click(v.tree, 'data-dsh-bots-cat', 'featured');
  await v.rerender();
  assert.equal(attrs(v.tree, 'data-dsh-bots-open-artifacts').length, 1);
  assert.ok(!attrs(v.tree, 'data-dsh-bots-template').includes('open-artifacts'));
  findAll(v.tree, (n) => n.props['data-dsh-bots-app-search'])[0].props.onChange({ target: { value: 'Open Artifacts' } });
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-manage-app'), ['open-artifacts']);
  assert.ok(!attrs(v.tree, 'data-dsh-bots-add-app').includes('open-artifacts'));
  toggle().props.onClick();
  await v.rerender();
  assert.equal(changes, 1);
  assert.equal(toggle().props['aria-checked'], false);
  assert.ok(!v.posts.some((x) => /apps\/(save|connect)/.test(x.path)));
});

test('Outputs toggles the actual open pane, including a direct file or artifact preview, without losing the draft', async () => {
  const file = resultFile('ticket-a', '/report.md');
  const v = await threadsChat({ items: [{ ...oaMessage('[[artifact:abc|Demo]]'), delivered: [file] }],
    state: { localArtifacts: true }, services: resultServices() });
  const button = () => findAll(v.tree, (n) => n.props['data-dsh-bots-workspace'] === 'chat')[0];
  const composer = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0];
  const toggle = async () => { button().props.onClick(); await v.rerender(); };
  const expanded = () => button().props['aria-expanded'];
  const idleStyle = findAll(v.tree, (n) => n.props['data-dsh-bots-new-topic'] === 'chat')[0].props.className;
  composer().props.onChange({ target: { value: 'keep typing' } });
  assert.equal(expanded(), false);
  assert.equal(button().props.className, idleStyle);
  await toggle();
  assert.equal(expanded(), true);
  assert.match(button().props.className, /\bdshb-btn-primary\b/);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-result'), ['/report.md']);
  await toggle();
  assert.equal(expanded(), false);
  assert.equal(button().props.className, idleStyle);
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-preview-pane'), []);
  click(v.tree, 'data-dsh-bots-delivered-preview', file.name);
  await v.rerender();
  assert.equal(expanded(), true);
  assert.match(button().props.className, /\bdshb-btn-primary\b/);
  await toggle();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-preview-pane'), []);
  click(v.tree, 'data-dsh-bots-artifact', 'abc');
  await v.rerender();
  assert.equal(expanded(), true);
  assert.match(button().props.className, /\bdshb-btn-primary\b/);
  await toggle();
  assert.equal(expanded(), false);
  assert.equal(button().props.className, idleStyle);
  await toggle();
  click(v.tree, 'data-dsh-bots-preview-close');
  await v.rerender();
  assert.equal(expanded(), false);
  assert.equal(button().props.className, idleStyle);
  assert.equal(composer().props.value, 'keep typing');
});

test('Outputs opens the other conversation when a thread and home share the sidebar', async () => {
  const v = await threadsChat({ state: { localArtifacts: true } });
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  const expanded = () => attrs(findAll(v.tree, (n) => n.props['data-dsh-bots-workspace'] && n.props['aria-expanded']), 'data-dsh-bots-workspace');
  for (const target of ['chat', 'thread', 'chat']) {
    click(v.tree, 'data-dsh-bots-workspace', target);
    await v.rerender();
    assert.deepEqual(expanded(), [target]);
  }
  click(v.tree, 'data-dsh-bots-workspace', 'chat');
  await v.rerender();
  assert.deepEqual(expanded(), []);
});

test('WorkingRow: expands and collapses current-turn steps in chat, updates live, and resets on bot switch or turn end', async (t) => {
  const now = Date.now();
  const homeA = { kind: 'tool', tool: 'bash', detail: 'npm test', startedAt: now - 15_000, stepAt: now - 4_000, steps: 2 };
  const homeB = { kind: 'thinking', startedAt: now - 5_000, stepAt: now - 5_000, steps: 1 };
  let traceA = {
    ok: true,
    at: now,
    active: true,
    activity: homeA,
    truncated: true,
    dropped: 3,
    items: [
      { id: 's1', kind: 'thinking', step: 1, startedAt: now - 15_000, endedAt: now - 12_000 },
      { id: 's2', kind: 'tool', tool: 'read', detail: 'index.js', step: 1, startedAt: now - 12_000, endedAt: now - 11_700 },
      { id: 's3', kind: 'tool', tool: 'bash', detail: 'npm test', step: 2, startedAt: now - 4_000 },
    ],
  };
  const stepRequests = [];
  const intervals = [];
  let cleared = 0;
  t.mock.method(globalThis, 'setInterval', (fn, ms) => {
    const rec = { fn, ms, active: true };
    intervals.push(rec);
    return rec;
  });
  t.mock.method(globalThis, 'clearInterval', (rec) => {
    if (rec && rec.active) {
      rec.active = false;
      cleared += 1;
    }
  });
  await withLive({ state: { at: now }, bots: [{ status: 'running', activity: homeA }, { status: 'running', activity: homeB }] }, async () => {
    mockFetch();
    const baseFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const path = String(url);
      if (path.startsWith('/__dsh_bots/activity/steps')) {
        stepRequests.push(path);
        return { ok: true, json: async () => (path.includes('bot=bot-a') ? traceA : { ok: true, at: now, active: true, activity: homeB, items: [{ id: 'b1', kind: 'thinking', step: 1, startedAt: now - 5_000 }] }) };
      }
      return baseFetch(url, init);
    };
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext();
    exports.apply(ctx);
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    const render = () => {
      hooks.rewind();
      return panel({});
    };
    let tree = await renderSettled(panel, {}, hooks);
    // Collapsed by default: no on-demand step request yet.
    assert.equal(stepRequests.length, 0);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-working-steps']).length, 0);
    const toggle = () => findAll(tree, (n) => n.props['data-dsh-bots-working-toggle'] === 'bot-a')[0];
    assert.equal(toggle().props['aria-expanded'], 'false');

    // Expand: fetches steps, renders completed (<1s + 3s) and active items plus truncated header.
    toggle().props.onClick();
    tree = render();
    await flush();
    await flush();
    tree = render();
    assert.deepEqual(stepRequests, ['/__dsh_bots/activity/steps?bot=bot-a']);
    assert.equal(toggle().props['aria-expanded'], 'true');
    const panelEl = findAll(tree, (n) => n.props['data-dsh-bots-working-steps'] === 'bot-a')[0];
    assert.ok(panelEl);
    assert.match(collect(findAll(panelEl, (n) => n.props['data-dsh-bots-steps-truncated'] === 3)[0]).join(''), /3 earlier hidden/);
    const steps = findAll(panelEl, (n) => n.props['data-dsh-bots-step']);
    assert.deepEqual(steps.map((s) => [s.props['data-dsh-bots-step'], s.props['data-state']]), [['s1', 'done'], ['s2', 'done'], ['s3', 'running']]);
    assert.match(collect(steps[1]).join(''), /Reading index\.js<1s/);
    assert.match(collect(steps[2]).join(''), /Running npm test[45]s/);

    // Live poll updates the expanded step list when a new step arrives.
    traceA = {
      ...traceA,
      items: [
        ...traceA.items.slice(0, 2),
        { id: 's3', kind: 'tool', tool: 'bash', detail: 'npm test', step: 2, startedAt: now - 4_000, endedAt: now - 1_000 },
        { id: 's4', kind: 'writing', step: 3, startedAt: now - 1_000 },
      ],
    };
    intervals.filter((x) => x.active && x.ms === 1500).forEach((x) => x.fn());
    await flush();
    await flush();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-step'] === 's4' && n.props['data-state'] === 'running').length, 1);

    // Collapse stops the step polling timer and hides the steps panel.
    const clearedBeforeCollapse = cleared;
    toggle().props.onClick();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-working-steps']).length, 0);
    assert.ok(cleared > clearedBeforeCollapse, 'collapsing clears the live step polling timer');

    // Re-expand bot-a, then switch to bot-b: bot-b starts collapsed with no leaked steps from bot-a.
    toggle().props.onClick();
    tree = render();
    await flush();
    await flush();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-working-steps'] === 'bot-a').length, 1);
    click(tree, 'data-dsh-bots-row', 'bot-b');
    tree = render();
    await flush();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-working-steps']).length, 0);
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-working-toggle'] === 'bot-b')[0].props['aria-expanded'], 'false');
    assert.doesNotMatch(collect(tree).join(''), /Reading index\.js/);

    // Switch back to bot-a, expand, then turn ends (`active: false`) -> shows ended state and collapses cleanly on click.
    click(tree, 'data-dsh-bots-row', 'bot-a');
    tree = render();
    await flush();
    tree = render();
    traceA = { ok: true, at: now, active: false, items: [] };
    toggle().props.onClick();
    tree = render();
    await flush();
    await flush();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-steps-ended']).length, 1);
    toggle().props.onClick();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-working-steps']).length, 0);
    hooks.runCleanups();
  });
});

test('WorkingRow: what the bot said it is doing stands in for "Thinking", and heads its steps; programs read as what they do (#115)', async () => {
  const now = Date.now();
  const note = 'Fields match. Now the tests.';
  const step = (id, x, start, end) => ({ id, step: 1, ...x, startedAt: now - start, ...(end === undefined ? {} : { endedAt: now - end }) });
  const items = [
    step('s1', { kind: 'thinking' }, 40_000, 39_000),
    step('s2', { kind: 'note', note: 'Reading the change first.' }, 39_000, 39_000),
    step('s3', { kind: 'tool', tool: 'run_code', detail: 'Read the changed files' }, 39_000, 38_500),
    step('s4', { kind: 'tool', tool: 'read', detail: 'app.ts', parent: 's3' }, 39_000, 38_800),
    step('s5', { kind: 'tool', tool: 'cua', parent: 's3' }, 38_800, 38_500),
    step('s6', { kind: 'thinking' }, 38_500, 16_000),
    step('s7', { kind: 'tool', tool: 'run_code' }, 16_000, 15_500),
    step('s8', { kind: 'thinking' }, 15_500, 13_000),
    step('s9', { kind: 'tool', tool: 'cua_run_code' }, 13_000, 12_000),
    step('s10', { kind: 'tool', tool: 'some_tool', parent: 's9' }, 13_000, 12_000),
    step('s11', { kind: 'note', note }, 12_000, 12_000),
    step('s12', { kind: 'tool', tool: 'bash', detail: 'npm test' }, 12_000, 2_000),
    step('s13', { kind: 'thinking' }, 2_000),
  ];
  const activity = { kind: 'thinking', note, startedAt: now - 40_000, stepAt: now - 2_000, steps: 5 };
  await withLive({ state: { at: now }, bots: [{ status: 'running', activity }] }, async () => {
    const v = await openTab('chat', 'bot-a');
    const baseFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => (String(url).startsWith('/__dsh_bots/activity/steps') ? { ok: true, json: async () => ({ ok: true, at: now, active: true, activity, items }) } : baseFetch(url, init));
    const [head] = findAll(v.tree, (n) => n.props['data-dsh-bots-live'] === 'working');
    assert.match(collect(head).join(''), /^Fields match\. Now the tests\. · [23]s$/);
    assert.equal(head.props.title, note, 'a long one is cut on screen: the whole of it shows on hover');
    click(v.tree, 'data-dsh-bots-working-toggle', 'bot-a');
    await v.rerender();
    await v.rerender();
    const rows = findAll(v.tree, (n) => n.props['data-dsh-bots-step']);
    // Left out: a second or two of thinking, a program without words whose calls are listed, a bare tool name under one with words.
    assert.deepEqual(rows.slice(0, -1).map((r) => [r.props['data-dsh-bots-step'], collect(r).join(''), r.props['data-inner']]), [
      ['s2', 'Reading the change first.', undefined],
      ['s3', 'Read the changed files<1s', undefined],
      ['s4', 'Reading app.ts<1s', 'true'],
      ['s6', 'Thinking22s', undefined],
      ['s7', 'Running code<1s', undefined],
      ['s10', 'Using some_tool1s', undefined],
      ['s11', note, undefined],
      ['s12', 'Running npm test10s', undefined],
    ]);
    assert.match(collect(rows.at(-1)).join(''), /^Thinking[23]s$/, 'what runs now always shows');
    v.hooks.runCleanups();
  });
});

test('WorkingRow: task detail and thread pane reuse expandable steps and handle fetch errors cleanly', async () => {
  const now = Date.now();
  const task = { kind: 'thinking', startedAt: now - 20_000, stepAt: now - 5_000, steps: 2, botId: 'bot-b', title: 'Fix the login bug' };
  const stepRequests = [];
  let failSteps = false;
  await withLive({ state: { at: now, taskActivity: { tworking1: task } } }, async () => {
    mockFetch();
    const baseFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const path = String(url);
      if (path.startsWith('/__dsh_bots/activity/steps')) {
        stepRequests.push(path);
        if (failSteps) return { ok: false, status: 500, json: async () => null };
        return {
          ok: true,
          json: async () => ({
            ok: true,
            at: now,
            active: true,
            activity: task,
            items: [
              { id: 'ts1', kind: 'tool', tool: 'grep', detail: 'login', step: 1, startedAt: now - 18_000, endedAt: now - 16_000 },
              { id: 'ts2', kind: 'thinking', step: 2, startedAt: now - 5_000 },
            ],
          }),
        };
      }
      return baseFetch(url, init);
    };
    const { exports, hooks } = await loadClient();
    const { ctx, seen } = fakeContext();
    exports.apply(ctx);
    const panel = seen.slots.find((s) => s.options.name === 'main').component;
    const render = () => {
      hooks.rewind();
      return panel({});
    };
    let tree = await renderSettled(panel, {}, hooks);
    click(tree, 'data-dsh-bots-tasks-entry');
    tree = render();
    await flush();
    await flush();
    tree = render();
    click(tree, 'data-dsh-bots-task', 'tworking1');
    tree = render();
    await flush();
    await flush();
    tree = render();
    const toggle = () => findAll(tree, (n) => n.props['data-dsh-bots-working-toggle'] === 'tworking1')[0];
    assert.ok(toggle(), 'task detail working row is expandable');
    toggle().props.onClick();
    tree = render();
    await flush();
    await flush();
    tree = render();
    assert.equal(stepRequests[0], '/__dsh_bots/activity/steps?ticket=tworking1&bot=bot-b');
    assert.match(collect(findAll(tree, (n) => n.props['data-dsh-bots-working-steps'] === 'tworking1')[0]).join(''), /Looking for login2sThinking[56]s/);
    toggle().props.onClick();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-working-steps'] === 'tworking1').length, 0);

    // Fetch failure shows an inline fallback note without breaking the row.
    failSteps = true;
    toggle().props.onClick();
    tree = render();
    await flush();
    await flush();
    tree = render();
    assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-steps-error']).length, 1);
    hooks.runCleanups();
  });

  // Thread pane answering: expands discussion steps by bot + topic.
  const state = { bots: BOTS.map((b) => (b.id === 'bot-a' ? { ...b, status: 'idle' } : b)) };
  const threads = threadSummaries();
  threads.pbeijing1 = { ...threads.pbeijing1, answering: true };
  const threadStepReqs = [];
  const v = await threadsChat({ threads, state });
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.startsWith('/__dsh_bots/activity/steps')) {
      threadStepReqs.push(path);
      return {
        ok: true,
        json: async () => ({
          ok: true,
          at: now,
          active: true,
          activity: { kind: 'tool', tool: 'web_search', detail: 'Beijing permit', startedAt: now - 6_000, stepAt: now - 2_000, steps: 1 },
          items: [{ id: 'd1', kind: 'tool', tool: 'web_search', detail: 'Beijing permit', step: 1, startedAt: now - 2_000 }],
        }),
      };
    }
    return prevFetch(url, init);
  };
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  const threadToggle = findAll(pane(v.tree), (n) => n.props['data-dsh-bots-working-toggle'] === 'thread:pbeijing1')[0];
  assert.ok(threadToggle, 'thread pane shows expandable working row while answering');
  threadToggle.props.onClick();
  await v.rerender();
  assert.equal(threadStepReqs[0], '/__dsh_bots/activity/steps?bot=bot-a&topic=pbeijing1');
  assert.match(collect(findAll(pane(v.tree), (n) => n.props['data-dsh-bots-working-steps'] === 'thread:pbeijing1')[0]).join(' '), /Beijing permit/);
  v.hooks.runCleanups();
});

test('issue #54 NeedDetail: delivered results sort newest first with files and latest unfolded, outputs sit beside history, asks fold, and tasks popover handles Escape and outside click', async (t) => {
  const savedDetail = NEED_DETAIL.ndone0001;
  const savedHist = NEED_HISTORY.ndone0001;
  const f1 = resultFile('ticket-tdone0001', '/docs/v1.md');
  const f2 = resultFile('ticket-tdone0001', '/docs/v2.md');
  const f3 = resultFile('ticket-tdone0001', '/docs/draft-note.md');
  const longBody = Array.from({ length: 16 }, (_, i) => `Line ${i + 1} of delivery summary.`).join('\n');
  NEED_DETAIL.ndone0001 = {
    asks: [{ at: Date.now() - 200 * MIN, text: 'How did we do this week?' }],
    results: [
      { at: Date.now() - 120 * MIN, botId: 'bot-b', ticket: 'tdone0001', text: `Older delivery.\n${longBody}`, files: [f1] },
      { at: Date.now() - 30 * MIN, botId: 'bot-b', ticket: 'tdone0001', text: `Latest delivery.\n${longBody}`, files: [f2] },
    ],
    tickets: [{ ...TICKETS[5], sessionId: 'ticket-tdone0001', need: { id: 'ndone0001', title: 'Weekly numbers', ref: 'OPC-2' } }],
  };
  NEED_HISTORY.ndone0001 = [
    { kind: 'ask', at: Date.now() - 200 * MIN, text: 'How did we do this week?' },
    { kind: 'report', at: Date.now() - 150 * MIN, ticket: 'tdone0001', botId: 'bot-b', status: 'question', text: 'Draft attached.', files: [f3] },
    { kind: 'report', at: Date.now() - 120 * MIN, ticket: 'tdone0001', botId: 'bot-b', status: 'done', text: 'Older delivery.', files: [f1] },
    { kind: 'report', at: Date.now() - 30 * MIN, ticket: 'tdone0001', botId: 'bot-b', status: 'done', text: 'Latest delivery.', files: [f2] },
  ];
  const listeners = {};
  const prevDoc = globalThis.document;
  globalThis.document = {
    addEventListener: (k, fn) => { listeners[k] = fn; },
    removeEventListener: (k, fn) => { if (listeners[k] === fn) delete listeners[k]; },
  };
  t.after(() => {
    NEED_DETAIL.ndone0001 = savedDetail;
    if (savedHist === undefined) delete NEED_HISTORY.ndone0001;
    else NEED_HISTORY.ndone0001 = savedHist;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  });
  const reads = [];
  const v = await openView('data-dsh-bots-needs-entry', resultServices(reads));
  click(v.tree, 'data-dsh-bots-need', 'ndone0001');
  await v.rerender();

  // Original words are collapsed by default once results exist, and expand on click.
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-asks-folded'] === 1).length, 1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-asks']).length, 0);
  click(v.tree, 'data-dsh-bots-need-asks-toggle', 'ndone0001');
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-asks'] === 1).length, 1);

  // Delivered results are sorted newest first; latest is unfolded, older is folded; delivered files preview & download.
  const resNodes = findAll(v.tree, (n) => n.props['data-dsh-bots-need-result']);
  assert.equal(resNodes.length, 2);
  assert.equal(resNodes[0].props['data-latest'], 'true');
  assert.match(collect(resNodes[0]).join(' '), /Latest delivery\./);
  assert.equal(findAll(resNodes[0], (n) => n.props['data-dsh-bots-folded'] === 'true').length, 0, 'latest delivery starts unfolded');
  assert.match(collect(resNodes[1]).join(' '), /Older delivery\./);
  assert.equal(findAll(resNodes[1], (n) => n.props['data-dsh-bots-folded'] === 'true').length, 1, 'older delivery starts folded');
  assert.deepEqual(attrs(resNodes[0], 'data-dsh-bots-delivered-preview'), ['v2.md']);
  assert.deepEqual(attrs(resNodes[0], 'data-dsh-bots-delivered-save'), ['v2.md']);

  // Outputs button sits in NeedDetail header beside History, preserving full history report scope (all 3 files), without opening History.
  const wsBtn = findAll(v.tree, (n) => n.props['data-dsh-bots-workspace'] === 'need');
  assert.equal(wsBtn.length, 1);
  assert.match(collect(wsBtn[0]).join(' '), /Outputs 3/);
  click(v.tree, 'data-dsh-bots-workspace', 'need');
  await v.rerender();
  assert.deepEqual(attrs(v.tree, 'data-dsh-bots-result'), [f2.path, f1.path, f3.path]);
  // Clicking a delivered file card directly in NeedDetail previews that file.
  click(resNodes[0], 'data-dsh-bots-delivered-preview', 'v2.md');
  await v.rerender();
  assert.deepEqual(reads, [[f2.sessionId, f2.path]]);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-preview-pane'] === 'v2.md').length, 1);
  // Opening History does not duplicate the Outputs button.
  click(v.tree, 'data-dsh-bots-need-history-toggle', 'ndone0001');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-workspace'] === 'need').length, 1);

  // Floating tasks popover opens, handles Escape, reopens and closes on outside click.
  click(v.tree, 'data-dsh-bots-need-tasks-toggle', 'ndone0001');
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-tasks-popover'] === 'ndone0001').length, 1);
  listeners.keydown?.({ key: 'Escape', preventDefault() {} });
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-tasks-popover'] === 'ndone0001').length, 0);
  click(v.tree, 'data-dsh-bots-need-tasks-toggle', 'ndone0001');
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-tasks-popover'] === 'ndone0001').length, 1);
  listeners.mousedown?.({ target: {} });
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-tasks-popover'] === 'ndone0001').length, 0);
  v.hooks.runCleanups();
});

test('issue #54 tasks: TasksView, BotTasksTab, ThreadPane, chat TaskCard and SendMessageView show need tags and open-conversation buttons; TicketDetail has Back to request', async (t) => {
  const savedTicket1 = TICKETS[1];
  const savedTicket5 = TICKETS[5];
  TICKETS[1] = { ...TICKETS[1], sessionId: 'ticket-tquestion', need: { id: 'nwaiting1', title: 'A logo for the launch', ref: 'OPC-3' } };
  TICKETS[5] = { ...TICKETS[5], sessionId: 'ticket-tdone0001', need: { id: 'ndone0001', title: 'Weekly numbers', ref: 'OPC-2' } };
  t.after(() => {
    TICKETS[1] = savedTicket1;
    TICKETS[5] = savedTicket5;
  });

  // TasksView: displays need tag and open-conversation button on TaskRow.
  const v = await openView('data-dsh-bots-tasks-entry');
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-task-need'] === 'nwaiting1').length >= 1);
  click(v.tree, 'data-dsh-bots-task-open', 'tquestion');
  assert.deepEqual(v.seen.opened, ['ticket-tquestion']);

  // TicketDetail: prominent Back to request button navigates to NeedDetail.
  click(v.tree, 'data-dsh-bots-task', 'tquestion');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket-need-back'] === 'nwaiting1').length, 1);
  click(v.tree, 'data-dsh-bots-ticket-need-back', 'nwaiting1');
  await v.rerender();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-need-detail'] === 'nwaiting1').length, 1);

  // BotTasksTab: displays need tag and open-conversation button on bot's own tasks tab.
  click(v.tree, 'data-dsh-bots-row', 'bot-b');
  await v.rerender();
  click(v.tree, 'data-dsh-bots-tab', 'tasks');
  await v.rerender();
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-task-need'] === 'nwaiting1').length >= 1);
  click(v.tree, 'data-dsh-bots-task-open', 'tquestion');
  assert.equal(v.seen.opened.at(-1), 'ticket-tquestion');
  v.hooks.runCleanups();

  // ThreadPane and chat worker TaskCard: show need tag and open-conversation button.
  const threads = threadSummaries();
  threads.pbeijing1 = { ...threads.pbeijing1, tickets: [{ ...TICKETS[5] }] };
  const c = await threadsChat({ threads });
  const workerCard = findAll(mainOf(c.tree), (n) => n.props['data-dsh-bots-worker-task'] === 'tdone0001')[0];
  assert.ok(workerCard);
  click(workerCard, 'data-dsh-bots-task-open', 'tdone0001');
  assert.deepEqual(c.seen.opened, ['ticket-tdone0001']);
  click(c.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await c.rerender();
  assert.ok(findAll(pane(c.tree), (n) => n.props['data-dsh-bots-task-need'] === 'ndone0001').length >= 1);
  click(pane(c.tree), 'data-dsh-bots-task-open', 'tdone0001');
  assert.equal(c.seen.opened.at(-1), 'ticket-tdone0001');
  c.hooks.runCleanups();

  // SendMessageView tool card: passes env, sessionId and need to TaskCard.
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const view = seen.slots.find((s) => s.options.key === 'bot_send_message').component;
  const node = view({
    phase: 'result',
    block: {
      argsRaw: JSON.stringify({ to: '@bob', text: 'Check numbers' }),
      meta: {
        to: BOTS[1],
        from: BOTS[0],
        ticket: { id: 'tdone0001', title: 'Weekly numbers', stage: 'done', sessionId: 'ticket-tdone0001', need: { id: 'ndone0001', title: 'Weekly numbers', ref: 'OPC-2' } },
      },
    },
  });
  assert.equal(findAll(node, (n) => n.props['data-dsh-bots-task-need'] === 'ndone0001').length, 1);
  click(node, 'data-dsh-bots-task-open', 'tdone0001');
  assert.deepEqual(seen.opened, ['ticket-tdone0001']);
});

test('issue #54 chat: bottom-right actions, delivery mark-read button, jump-to-bottom in chat and thread, and clickable question options', async () => {
  const deliveryMsg = {
    ...mainItems()[2],
    id: 'mdeliv01',
    review: { need: 'ndone0001', completion: 2, title: 'Weekly numbers', ref: 'OPC-2' },
  };
  const singleQ = {
    id: 'mqsingle',
    from: 'bot-b',
    to: 'user',
    chat: 'bot-a',
    kind: 'reply',
    ticket: 'tquestion',
    status: 'question',
    text: 'Which color?',
    options: [{ label: 'Blue', description: 'Calm' }, { label: 'Green' }],
    at: T0 + 20 * MIN,
  };
  const multiQ = {
    id: 'mqmulti1',
    from: 'bot-b',
    to: 'user',
    chat: 'bot-a',
    kind: 'reply',
    ticket: 'tquestion',
    status: 'question',
    text: 'Select channels:',
    options: [{ label: 'Email' }, { label: 'Slack' }],
    multiSelect: true,
    at: T0 + 21 * MIN,
  };
  const legacyQ = {
    id: 'mqlegacy',
    from: 'bot-b',
    to: 'user',
    chat: 'bot-a',
    kind: 'reply',
    ticket: 'tquestion',
    status: 'question',
    text: '1. Option X\n2. Option Y',
    at: T0 + 22 * MIN,
  };
  const v = await threadsChat({ items: [...mainItems(), deliveryMsg, singleQ, multiQ, legacyQ] });

  // Actions sit in the bottom-right footer container (`dshb-msg-foot`) rather than top-right overlay.
  assert.ok(findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-msg-actions'] === 'mdeliv01').length === 1);
  assert.equal(findAll(mainOf(v.tree), (n) => n.props.className === 'dshb-msg-actbox').length, 0);

  // Mark-read button appears only on the delivery message with `review` and posts exact completion round.
  const markBtns = findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-mark-read']);
  assert.equal(markBtns.length, 1);
  assert.equal(markBtns[0].props['data-dsh-bots-mark-read'], 'ndone0001');
  assert.equal(markBtns[0].props['data-completion'], 2);
  click(mainOf(v.tree), 'data-dsh-bots-mark-read', 'ndone0001');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path === '/__dsh_bots/needs/ndone0001/viewed').body, { completion: 2 });
  assert.equal(findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-mark-read']).length, 0, 'button hides after marking read');

  // Legacy plain-text question shows no guessed options; structured single-select and multi-select do.
  assert.equal(findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-question-options'] === 'mqlegacy').length, 0);
  click(findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-question-options'] === 'mqsingle')[0], 'data-dsh-bots-question-option', 'Blue');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path === '/__dsh_bots/send' && p.body.replyTo === 'mqsingle').body, { to: 'bot-a', text: 'Blue', replyTo: 'mqsingle' });

  // Multi-select + custom text combines selections cleanly on submit.
  const multiNode = () => findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-question-options'] === 'mqmulti1')[0];
  click(multiNode(), 'data-dsh-bots-question-option', 'Email');
  await v.rerender(1);
  findAll(multiNode(), (n) => n.props['data-dsh-bots-question-other'] === 'mqmulti1')[0].props.onChange({ target: { value: 'SMS' } });
  await v.rerender(1);
  click(multiNode(), 'data-dsh-bots-question-submit', 'mqmulti1');
  await v.rerender();
  assert.deepEqual(v.posts.find((p) => p.path === '/__dsh_bots/send' && p.body.replyTo === 'mqmulti1').body, { to: 'bot-a', text: 'Email, SMS', replyTo: 'mqmulti1' });

  // Main chat jump-to-bottom button appears when scrolled up and calls `stick()` to return to bottom.
  const scrollerNode = mainOf(v.tree);
  const el = { scrollHeight: 2000, clientHeight: 500, scrollTop: 1500 };
  scrollerNode.props.ref.current = el;
  scrollerNode.props.onScroll({ currentTarget: el });
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-jump-bottom']).length, 0, 'hidden at bottom');
  el.scrollTop = 400;
  scrollerNode.props.onScroll({ currentTarget: el });
  await v.rerender(1);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-jump-bottom']).length, 1, 'shown when scrolled up');
  click(v.tree, 'data-dsh-bots-jump-bottom');
  await v.rerender(1);
  assert.equal(el.scrollTop, 2000, 'stick() jumps back to scrollHeight');
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-jump-bottom']).length, 0, 'hidden again after stick()');

  // Thread pane also shows jump-to-bottom when scrolled up and returns to bottom on click.
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  const threadScroll = findAll(pane(v.tree), (n) => n.props['data-dsh-bots-thread-body'] === 'pbeijing1')[0];
  const tel = { scrollHeight: 1600, clientHeight: 400, scrollTop: 1200 };
  threadScroll.props.ref.current = tel;
  threadScroll.props.onScroll({ currentTarget: tel });
  await v.rerender(1);
  assert.equal(findAll(pane(v.tree), (n) => n.props['data-dsh-bots-thread-jump-bottom']).length, 0);
  tel.scrollTop = 200;
  threadScroll.props.onScroll({ currentTarget: tel });
  await v.rerender(1);
  assert.equal(findAll(pane(v.tree), (n) => n.props['data-dsh-bots-thread-jump-bottom']).length, 1);
  click(pane(v.tree), 'data-dsh-bots-thread-jump-bottom');
  await v.rerender(1);
  assert.equal(tel.scrollTop, 1600);
  assert.equal(findAll(pane(v.tree), (n) => n.props['data-dsh-bots-thread-jump-bottom']).length, 0);
  v.hooks.runCleanups();
});

for (const kind of ['chat', 'thread']) {
  test(`${kind}: an answer being typed under a question stays where it is as messages arrive; otherwise the bottom is followed (#77)`, async (t) => {
    const timers = [];
    t.mock.method(globalThis, 'setInterval', (fn, ms) => timers.push({ fn, ms }));
    t.mock.method(globalThis, 'clearInterval', () => {});
    const shim = (key, value) => {
      const old = Object.getOwnPropertyDescriptor(globalThis, key);
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
      t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
    };
    shim('ResizeObserver', class {
      constructor(measure) { this.measure = measure; }
      observe(el) { el.grow = () => this.measure([{ contentRect: { width: 0 } }]); }
      disconnect() {}
    });
    const events = { addEventListener() {}, removeEventListener() {} };
    shim('document', { ...events, visibilityState: 'visible', hasFocus: () => false, activeElement: null });
    shim('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    const chat = kind === 'chat';
    const question = { id: 'mtyping1', from: 'bot-a', to: 'user', chat: 'bot-a', kind: 'reply', ticket: 'tquestion', status: 'question', text: 'Which color?', options: [{ label: 'Blue' }, { label: 'Green' }], at: T0 + 20 * MIN, ...(chat ? {} : { topic: 'pbeijing1' }) };
    const v = await threadsChat(chat ? { items: [...mainItems(), question] } : { replies: { pbeijing1: [...beijingReplies(), question] } });
    Object.assign(window, events);
    if (!chat) {
      click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
      await v.rerender();
    }
    const scroller = () => (chat ? mainOf(v.tree) : findAll(pane(v.tree), (n) => n.props['data-dsh-bots-thread-body'] !== undefined)[0]);
    const jump = () => findAll(v.tree, (n) => n.props[chat ? 'data-dsh-bots-jump-bottom' : 'data-dsh-bots-thread-jump-bottom']).length;
    const field = { tagName: 'TEXTAREA' };
    let unread = null;
    const el = { ...events, scrollHeight: 2000, clientHeight: 500, scrollTop: 1500, contains: (x) => x === field, querySelector: () => unread, querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0 }) };
    const content = { nodeType: 1, childNodes: [], getBoundingClientRect: () => ({ top: 0, bottom: 0, height: 0 }) };
    scroller().props.ref.current = el;
    scroller().children[0].props.ref.current = content;
    await v.rerender(1);
    /** One more message, `height` tall. */
    let n = 0;
    const arrive = async (height, extra = {}) => {
      n += 1;
      const m = { id: `mlater${n}`, from: 'bot-a', to: 'user', chat: 'bot-a', kind: 'reply', text: `Update ${n}`, at: T0 + (20 + n) * MIN, ...(chat ? {} : { topic: 'pbeijing1' }), ...extra };
      if (chat) v.host.items = [...v.host.items, m];
      else v.host.replies = { pbeijing1: [...v.host.replies.pbeijing1, m] };
      el.scrollHeight += height;
      timers.filter((x) => x.ms === 3000).forEach((x) => x.fn());
      await v.rerender();
      content.grow();
      await v.rerender(1);
    };

    // Nobody typing: the bottom is followed.
    await arrive(200);
    assert.equal(el.scrollTop, 2200);
    assert.equal(jump(), 0);

    // Typing: nothing moves, and the way to the latest message shows once it is out of view.
    el.scrollTop = 1700;
    document.activeElement = field;
    await arrive(40);
    assert.equal(el.scrollTop, 1700);
    assert.equal(jump(), 0, 'still about at the bottom');
    await arrive(200);
    assert.equal(el.scrollTop, 1700);
    assert.equal(jump(), 1);
    // Something shown already that grows (a picture, a link card) moves nothing either.
    el.scrollHeight += 300;
    content.grow();
    await v.rerender(1);
    assert.equal(el.scrollTop, 1700);
    // Nor does the first unread message, which is otherwise brought to the top.
    if (chat) {
      unread = { getBoundingClientRect: () => ({ top: 400 }) };
      await arrive(100, { unread: true });
      assert.deepEqual(attrs(v.tree, 'data-dsh-bots-unread-start'), [`mlater${n}`]);
      assert.equal(el.scrollTop, 1700);
    }

    // Leaving the field makes no jump; from here it is the reader who goes back.
    document.activeElement = null;
    await arrive(100);
    assert.equal(el.scrollTop, 1700);
    click(v.tree, chat ? 'data-dsh-bots-jump-bottom' : 'data-dsh-bots-thread-jump-bottom');
    await v.rerender(1);
    assert.equal(el.scrollTop, el.scrollHeight);
    assert.equal(jump(), 0);
    await arrive(100);
    assert.equal(el.scrollTop, el.scrollHeight, 'followed again');

    // Sending the answer goes to the bottom, and stays there.
    el.scrollTop = el.scrollHeight - el.clientHeight;
    document.activeElement = field;
    await arrive(200);
    assert.equal(jump(), 1);
    const other = () => findAll(scroller(), (x) => x.props['data-dsh-bots-question-other'] === 'mtyping1')[0];
    other().props.onChange({ target: { value: 'Red' } });
    await v.rerender(1);
    other().props.onKeyDown({ key: 'Enter', preventDefault() {} });
    // Disabled while it is being sent, the field is no longer typed in.
    field.disabled = true;
    await v.rerender();
    assert.equal(v.posts.find((p) => p.path === '/__dsh_bots/send').body.text, 'Red');
    assert.equal(el.scrollTop, el.scrollHeight);
    assert.equal(jump(), 0);
    await arrive(100);
    assert.equal(el.scrollTop, el.scrollHeight);
    v.hooks.runCleanups();
  });
}

/**
 * A thread as a browser lays it out, 500px of it in view from y = 100: `rows` are cards (60px tall) or texts
 * (how many 10px characters, on 20px lines) that wrap at the room it has, or at the chat's column when narrower.
 */
function laidOutThread(rows) {
  const page = { room: 1000, column: 800 };
  const perLine = () => Math.floor(Math.min(page.room, page.column) / 10);
  const heightOf = (n) => (n === 'card' ? 60 : Math.ceil(n / perLine()) * 20);
  const total = (list) => list.reduce((sum, n) => sum + heightOf(n), 0);
  const rect = (top, height) => ({ top, bottom: top + height, height });
  let scrolled = 0;
  const topOf = (i) => 100 - page.box.scrollTop + total(page.rows.slice(0, i));
  const row = (n, i) => {
    const el = { nodeType: 1, childNodes: [], getBoundingClientRect: () => rect(topOf(i), heightOf(n)) };
    if (n !== 'card') {
      el.childNodes.push({
        nodeType: 3,
        childNodes: [],
        length: n,
        rectOf: (from, to) => rect(topOf(i) + Math.floor(from / perLine()) * 20, (Math.ceil(to / perLine()) - Math.floor(from / perLine())) * 20),
      });
    }
    return el;
  };
  page.rows = [...rows];
  page.content = { nodeType: 1, childNodes: rows.map(row), get clientWidth() { return page.room; }, getBoundingClientRect: () => rect(topOf(0), total(page.rows)) };
  page.box = {
    clientHeight: 500,
    get scrollHeight() { return total(page.rows); },
    get scrollTop() { return Math.max(0, Math.min(scrolled, this.scrollHeight - 500)); },
    set scrollTop(px) { scrolled = Math.max(0, Math.min(px, this.scrollHeight - 500)); },
    contains: (x) => page.content.childNodes.some((el) => el === x || el.childNodes.includes(x)),
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => rect(100, 500),
    addEventListener() {},
    removeEventListener() {},
  };
  page.add = (n) => {
    page.content.childNodes.push(row(n, page.rows.length));
    page.rows.push(n);
  };
  /** Where character `at` of row `i` is, or the row itself. */
  page.at = (i, at) => (at === undefined ? topOf(i) : page.content.childNodes[i].childNodes[0].rectOf(at, at + 1).top);
  return page;
}

for (const kind of ['chat', 'thread', 'history']) {
  test(`${kind}: a pane opening or closing beside it leaves the reader where they are; at the bottom it stays there (#88)`, async (t) => {
    const timers = [];
    t.mock.method(globalThis, 'setInterval', (fn, ms) => timers.push({ fn, ms }));
    t.mock.method(globalThis, 'clearInterval', () => {});
    const shim = (key, value) => {
      const old = Object.getOwnPropertyDescriptor(globalThis, key);
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
      t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
    };
    shim('ResizeObserver', class {
      constructor(measure) { this.measure = measure; }
      observe(el) { el.resized = () => this.measure([{ contentRect: { width: 0 } }]); }
      disconnect() {}
    });
    const page = laidOutThread([900, 'card', 1500, 'card', 700, 2000, 'card', 1200, 'card', 640]);
    const { box, content } = page;
    const events = { addEventListener() {}, removeEventListener() {} };
    shim('document', {
      ...events, visibilityState: 'visible', hasFocus: () => false, activeElement: null,
      createRange: () => ({
        setStart(node, from) { Object.assign(this, { node, from }); },
        setEnd(node, to) { this.to = to; },
        getBoundingClientRect() { return this.node.rectOf(this.from, this.to); },
      }),
    });
    shim('getComputedStyle', () => ({ getPropertyValue: () => `${page.column}px` }));
    const v = kind === 'history' ? await openView('data-dsh-bots-needs-entry') : await threadsChat();
    Object.assign(window, events);
    if (kind === 'thread') click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
    if (kind === 'history') {
      click(v.tree, 'data-dsh-bots-need', 'nwaiting1');
      await v.rerender();
      click(v.tree, 'data-dsh-bots-need-history-toggle', 'nwaiting1');
    }
    await v.rerender();
    const body = { chat: 'data-dsh-bots-thread', thread: 'data-dsh-bots-thread-body', history: 'data-dsh-bots-need-history-body' }[kind];
    const scroller = () => findAll(v.tree, (n) => n.props[body] !== undefined)[0];
    scroller().props.ref.current = box;
    scroller().children[0].props.ref.current = content;
    await v.rerender(1);
    const scrolled = () => scroller().props.onScroll({ currentTarget: box });
    const readAt = (px) => {
      box.scrollTop = px;
      scrolled();
    };
    /** The room changes, and the chat's column a moment after it, as a pane opens (600) or closes (1000). */
    const resize = (room) => {
      page.room = room;
      content.resized();
      page.column = Math.min(800, room - 80);
      content.resized();
    };
    const bottom = () => box.scrollHeight - box.clientHeight;
    content.resized();
    assert.equal(box.scrollTop, bottom());

    // At the bottom: still there, both ways.
    resize(600);
    assert.equal(box.scrollTop, bottom());
    resize(1000);
    assert.equal(box.scrollTop, bottom());

    // Reading in the middle of a long message: the same line stays at the top, and comes back to the pixel.
    const start = page.at(5) + box.scrollTop - 100;
    readAt(start + 207); // 7px into the 11th line of row 5
    assert.equal(page.at(5, 800), 93);
    for (let i = 0; i < 3; i += 1) {
      resize(600);
      assert.equal(page.at(5, 800), 93);
      resize(1000);
      assert.equal(page.at(5, 800), 93);
      assert.equal(box.scrollTop, start + 207);
    }

    // The browser's own scroll anchoring may move it first, and its scroll event may come before the resize is seen.
    page.room = 600;
    box.scrollTop += 150;
    scrolled();
    content.resized();
    assert.equal(page.at(5, 800), 93);
    resize(1000);
    assert.equal(box.scrollTop, start + 207);

    // A card clicked further down stays under the pointer, not what was at the top; closing goes back.
    readAt(page.at(6) + box.scrollTop - 100 - 300);
    const before = box.scrollTop;
    assert.equal(page.at(6), 400);
    scroller().props.onClickCapture({ currentTarget: box, target: content.childNodes[6] });
    resize(600);
    assert.equal(page.at(6), 400);
    scrolled(); // of what was set here, not by the reader
    resize(1000);
    assert.equal(page.at(6), 400);
    assert.equal(box.scrollTop, before);
    // Something clicked in a menu over the thread is no place in it.
    scroller().props.onClickCapture({ currentTarget: box, target: { nodeType: 1, childNodes: [], getBoundingClientRect: () => ({ top: 300, bottom: 320, height: 20 }) } });
    resize(600);
    assert.equal(page.at(6), 400);

    // Read up a little in the narrow thread; closing the pane leaves less than that under it. It is not taken
    // for being at the bottom: what comes next does not pull the reader down.
    readAt(bottom() - 130);
    resize(1000);
    scrolled();
    const left = box.scrollTop;
    assert.ok(bottom() - left < 80);
    page.add(4000);
    content.resized();
    assert.equal(box.scrollTop, left);

    // The reader going back to the bottom follows it again.
    readAt(bottom());
    page.add(400);
    content.resized();
    assert.equal(box.scrollTop, bottom());
    v.hooks.runCleanups();
  });
}

test('the preview pane is first shown at its remembered width, and so is that of the next file (#88)', async (t) => {
  const shim = (key, value) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  };
  shim('localStorage', { getItem: (k) => (k === 'dsh-bots:width:preview' ? '420' : null), setItem() {} });
  // The observer reports after the first layout, too late for it: here, never.
  shim('ResizeObserver', class { observe() {} disconnect() {} });
  const files = ['plan.txt', 'notes.txt'].map((name, index) => ({ name, path: `/work/${name}`, sessionId: 'sess-a', seq: 2, index }));
  const v = await threadsChat({
    items: [...mainItems(), { ...mainItems()[2], id: 'file', delivered: files }],
    services: { remote: { workspaceFiles: { readBytes: async () => ({ ok: true, value: { data: new Uint8Array(), eof: true } }) } } },
  });
  const aside = () => findAll(v.tree, (n) => n.props['data-dsh-bots-preview-pane'] !== undefined)[0];
  const width = () => aside().props.style['--dshb-pane-width'];
  click(v.tree, 'data-dsh-bots-delivered-preview', 'plan.txt');
  await v.rerender(1);
  aside().props.ref({ parentElement: { clientWidth: 1500 } });
  await v.rerender(1);
  assert.equal(width(), '420px');
  // Another file is another pane: right from its first render, before it is measured.
  click(v.tree, 'data-dsh-bots-delivered-preview', 'notes.txt');
  await v.rerender(1);
  assert.equal(aside().props['data-dsh-bots-preview-pane'], 'notes.txt');
  assert.equal(width(), '420px');
  // The window got too narrow for both meanwhile: it is measured again as it mounts.
  aside().props.ref({ parentElement: { clientWidth: 600 } });
  await v.rerender(1);
  assert.equal(width(), undefined);
  v.hooks.runCleanups();
});

test('questions: your own answer takes several lines; Enter sends it, Shift+Enter and an input method do not (#77)', async () => {
  const question = { id: 'mlines01', from: 'bot-b', to: 'user', chat: 'bot-a', kind: 'reply', ticket: 'tquestion', status: 'question', text: 'Which color?', options: [{ label: 'Blue' }, { label: 'Green' }], at: T0 + 20 * MIN };
  const check = async (v, other, sent) => {
    assert.equal(other().type, 'textarea');
    assert.equal(other().props.rows, 1);
    assert.equal(other().props['aria-label'], 'Or type your own answer');
    other().props.onChange({ target: { value: 'Red,\nor nearly' } });
    await v.rerender(1);
    assert.equal(other().props.value, 'Red,\nor nearly');
    // What it is as tall as.
    assert.deepEqual(attrs(v.tree, 'data-dsh-bots-grow').filter(Boolean), ['Red,\nor nearly']);
    let stopped = 0;
    const press = (e) => other().props.onKeyDown({ key: 'Enter', preventDefault: () => { stopped += 1; }, ...e });
    press({ shiftKey: true });
    press({ nativeEvent: { isComposing: true } });
    await v.rerender();
    assert.equal(stopped, 0, 'left to the field');
    assert.equal(sent().length, 0);
    press({});
    await v.rerender();
    assert.equal(stopped, 1);
    assert.equal(sent().length, 1);
    return sent()[0].body;
  };
  const v = await threadsChat({ items: [...mainItems(), question] });
  const body = await check(v, () => findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-question-other'] === 'mlines01')[0], () => v.posts.filter((p) => p.path === '/__dsh_bots/send'));
  assert.deepEqual(body, { to: 'bot-a', text: 'Red,\nor nearly', replyTo: 'mlines01' });
  v.hooks.runCleanups();
  await withAsks({ asks: [DB_ASK] }, async (w) => {
    const answer = await check(w, () => findAll(w.tree, (n) => n.props['data-dsh-bots-ask-other'] === 'db')[0], () => w.posts.filter((p) => p.path.includes('/asks/')));
    assert.deepEqual(answer, { answers: [{ id: 'db', selected: [], custom: 'Red,\nor nearly' }] });
  });
});

test('preview: Markdown documents fill the preview pane width while keeping padding, wrapping, and code/table scrolling (#49)', async () => {
  const file = resultFile('ticket-doc', '/work/design-spec.md');
  const markdown = [
    '# Design spec',
    '',
    'See https://example.com/very/long/path/without/spaces/for/layout/wrapping/verification',
    '',
    '| Column A | Column B | Column C | Column D |',
    '| --- | --- | --- | --- |',
    '| alpha | beta | gamma | delta |',
    '',
    '```js',
    'const longLine = "a".repeat(120);',
    '```',
  ].join('\n');
  const v = await threadsChat({
    items: [{ ...mainItems()[2], delivered: [file] }],
    services: {
      remote: {
        workspaceFiles: {
          readBytes: async () => ({ ok: true, value: { data: new TextEncoder().encode(markdown), eof: true } }),
        },
      },
    },
  });
  click(v.tree, 'data-dsh-bots-delivered-preview', file.name);
  await v.rerender();
  const previewPane = findAll(v.tree, (n) => n.props['data-dsh-bots-preview-pane'] === file.name)[0];
  assert.ok(previewPane, 'opens the Markdown preview pane');
  const body = findAll(previewPane, (n) => typeof n.props.className === 'string' && n.props.className.split(/\s+/).includes('dshb-mdf'))[0];
  assert.ok(body, 'renders the Markdown body inside the preview pane');
  assert.equal(body.props.style?.padding, '16px 22px');
  assert.equal(body.props.style?.maxWidth, undefined);
  assert.equal(body.props.style?.margin, undefined);
  assert.equal(findAll(body, (n) => n.props.className === 'dshb-mdf-table').length, 1);
  assert.equal(findAll(body, (n) => n.type === 'pre').length, 1);

  const styleNode = findAll(v.tree, (n) => n.type === 'style' && n.props['data-dsh-bots-style'])[0];
  assert.ok(styleNode, 'injects panel styles');
  const css = collect(styleNode).join('');
  const rule = css.match(/\.dshb-preview\s+\.dshb-mdf\{([^}]*)\}/)?.[1];
  assert.ok(rule, 'keeps the preview Markdown rule');
  assert.doesNotMatch(rule, /\bmax-width\s*:/i);
  assert.doesNotMatch(rule, /\bmargin\s*:/i);
  assert.match(rule, /\boverflow-wrap\s*:\s*anywhere\b/i);
  assert.match(css, /\.dshb-mdf\s+pre\{[^}]*\boverflow\s*:\s*auto\b/i);
  assert.match(css, /\.dshb-mdf-table\{[^}]*\boverflow-x\s*:\s*auto\b/i);
  v.hooks.runCleanups();
});

test('theme readability: fixed accent badges, warnings, and icons mix toward body text while theme tokens stay unchanged (#58)', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  mockFetch();
  const baseFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('/__dsh_bots/state') && !init?.method) {
      return {
        ok: true,
        json: async () => ({
          ...STATE,
          bots: STATE.bots.map((b) =>
            b.id === 'bot-b'
              ? { ...b, skills: [{ id: 's-imp', name: 'gh-skill', description: 'Imported', source: 'import', origin: 'https://github.com/anthropics/skills', enabled: true }] }
              : b,
          ),
        }),
      };
    }
    return baseFetch(url, init);
  };
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  const rerender = async (n = 3) => {
    let t;
    for (let i = 0; i < n; i += 1) {
      await flush();
      hooks.rewind();
      t = panel({});
    }
    return t;
  };
  let tree = await renderSettled(panel, {}, hooks);

  // Panel CSS adapts the interactive artifact icon colour instead of leaving raw #0d9488.
  const styleNode = findAll(tree, (n) => n.type === 'style' && n.props['data-dsh-bots-style'])[0];
  const css = collect(styleNode).join('');
  assert.match(css, /\.dshb-oaa\s+\.dshb-result-icon\{[^}]*color:color-mix\(in srgb,\s*#0d9488\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)/);

  // Tasks view: Slack source badge mixes #4a154b toward C.primary while keeping raw tint background; C.* stage chips stay unchanged.
  findAll(tree, (n) => n.props['data-dsh-bots-tasks-entry'])[0].props.onClick();
  tree = await rerender();
  const slackVia = findAll(tree, (n) => n.props['data-dsh-bots-task-via'] === 'slack')[0];
  assert.ok(slackVia, 'renders the Slack source badge on the task row');
  assert.notEqual(slackVia.props.style.color, '#4a154b');
  assert.match(slackVia.props.style.color, /^color-mix\(in srgb,\s*#4a154b\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);
  assert.equal(slackVia.props.style.background, 'color-mix(in srgb, #4a154b 13%, transparent)');
  const workingStage = findAll(tree, (n) => n.props['data-dsh-bots-stage'] === 'working')[0];
  assert.equal(workingStage.props.style.color, 'var(--dsw-alias-state-success-primary, #22c55e)');

  // Apps view: needs-setup badge, issue text (#b45309), and external import icon (#0f766e) adapt to theme text.
  findAll(tree, (n) => n.props['data-dsh-bots-apps-entry'])[0].props.onClick();
  tree = await rerender();
  const appIssueBadge = findAll(tree, (n) => n.props['data-dsh-bots-app-issue'] === 'app2')[0];
  assert.ok(appIssueBadge, 'renders the needs-setup badge');
  assert.notEqual(appIssueBadge.props.style.color, '#d97706');
  assert.match(appIssueBadge.props.style.color, /^color-mix\(in srgb,\s*#d97706\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);
  const appIssueLine = findAll(tree, (n) => n.type === 'div' && n.props.title === 'Tavily Search needs: API key')[0];
  assert.ok(appIssueLine, 'renders the app setup issue message');
  assert.notEqual(appIssueLine.props.style.color, '#b45309');
  assert.match(appIssueLine.props.style.color, /^color-mix\(in srgb,\s*#b45309\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);
  const extCard = findAll(tree, (n) => n.props['data-dsh-bots-external'])[0];
  assert.ok(extCard, 'renders the external MCP import banner');
  const extIcon = findAll(extCard, (n) => n.type === 'span' && n.props.style?.width === 38 && n.props.style?.height === 38)[0];
  assert.ok(extIcon, 'renders the external import icon box');
  assert.notEqual(extIcon.props.style.color, '#0f766e');
  assert.match(extIcon.props.style.color, /^color-mix\(in srgb,\s*#0f766e\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);

  // Bot profile (Bob): risky ability icon (#b45309) and auto-approve warning note (#b45309) adapt when enabled.
  findAll(tree, (n) => n.props['data-dsh-bots-row'] === 'bot-b')[0].props.onClick();
  tree = await rerender();
  findAll(tree, (n) => n.props['data-dsh-bots-tab'] === 'profile')[0].props.onClick();
  tree = await rerender();
  const pluginsRow = findAll(tree, (n) => n.props['data-dsh-bots-ability'] === 'plugins')[0];
  assert.ok(pluginsRow, 'renders the risky plugins ability row');
  const pluginsIcon = findAll(pluginsRow, (n) => n.type === 'span' && n.props.style?.width === 30 && n.props.style?.height === 30)[0];
  assert.ok(pluginsIcon, 'renders the risky ability icon box');
  assert.notEqual(pluginsIcon.props.style.color, '#b45309');
  assert.match(pluginsIcon.props.style.color, /^color-mix\(in srgb,\s*#b45309\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);
  findAll(tree, (n) => n.props['data-dsh-bots-auto-approve-switch'])[0].props.onClick();
  tree = await rerender(2);
  const autoNote = findAll(tree, (n) => n.props['data-dsh-bots-auto-approve-note'])[0];
  assert.ok(autoNote, 'renders the auto-approve note');
  assert.notEqual(autoNote.props.style.color, '#b45309');
  assert.match(autoNote.props.style.color, /^color-mix\(in srgb,\s*#b45309\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);

  // Skills tab (Bob): imported skill source badge adapts #475569 toward body text.
  findAll(tree, (n) => n.props['data-dsh-bots-tab'] === 'skills')[0].props.onClick();
  tree = await rerender();
  const importBadge = findAll(tree, (n) => n.props['data-dsh-bots-skill-source'] === 'import')[0];
  assert.ok(importBadge, 'renders the imported skill source badge');
  assert.notEqual(importBadge.props.style.color, '#475569');
  assert.match(importBadge.props.style.color, /^color-mix\(in srgb,\s*#475569\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);
  assert.equal(importBadge.props.style.background, 'color-mix(in srgb, #475569 13%, transparent)');

  // Team template detail modal: Harness SkillChip adapts #2563eb toward body text.
  findAll(tree, (n) => n.props['data-dsh-bots-teams-entry'])[0].props.onClick();
  tree = await rerender();
  findAll(tree, (n) => n.props['data-dsh-bots-team-detail'] === 'opc')[0].props.onClick();
  tree = await rerender();
  const dshChip = findAll(tree, (n) => n.props['data-dsh-bots-team-skill'] === 'deep-research')[0];
  assert.ok(dshChip, 'renders the Harness skill chip in the team modal');
  assert.notEqual(dshChip.props.style.color, '#2563eb');
  assert.match(dshChip.props.style.color, /^color-mix\(in srgb,\s*#2563eb\s+\d+%,\s*var\(--dsw-alias-label-primary\)\)$/);
  hooks.runCleanups();
});

test('settings → phone: unified Direct via QR switch merges LAN and Tailscale, supports custom host override and address chips, and syncs locale', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const enLocale = JSON.parse(readFileSync(join(root, 'locale', 'en.json'), 'utf8'));
  const zhLocale = JSON.parse(readFileSync(join(root, 'locale', 'zh.json'), 'utf8'));
  const phoneKeys = [
    'phonePortHint',
    'phoneDirect',
    'phoneDirectHint',
    'phoneDirectLanOn',
    'phoneDirectTailscaleOn',
    'phoneDirectCert',
    'phoneDirectNone',
    'phoneDirectHost',
    'phoneDirectHostHint',
    'phoneDirectReset',
    'phonePairTarget',
    'phonePairModeLan',
    'phonePairModeTailscale',
    'phonePairRefresh',
    'phoneDeviceViaLan',
    'phoneDeviceViaTailscale',
  ];
  for (const k of phoneKeys) {
    assert.ok(en[k] && zh[k], `client dictionary has ${k}`);
    assert.equal(enLocale[k], en[k], `locale/en.json ${k}`);
    assert.equal(zhLocale[k], zh[k], `locale/zh.json ${k}`);
  }

  let mobileState = {
    ok: true,
    apiVersion: 1,
    port: 7878,
    local: { on: true, running: true, port: 7878, file: '/tmp/mobile.json' },
    direct: { on: false, lan: [], tailscale: [], host: '' },
    devices: [
      { id: 'dev-lan', name: 'Work iPhone', via: 'lan', host: 'bots.home.arpa', createdAt: Date.now() - 86_400_000, lastSeenAt: Date.now() - 60_000 },
      { id: 'dev-ts', name: 'Travel Phone', via: 'tailscale', createdAt: Date.now() - 86_400_000, lastSeenAt: Date.now() - 60_000 },
    ],
  };
  const posts = [];
  mockFetch(posts);
  const baseFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    if (path === '/__dsh_bots/mobile') return { ok: true, json: async () => mobileState };
    if (path === '/__dsh_bots/mobile/push') return { ok: true, json: async () => ({ ok: true, vapid: 'v', relay: 'https://r', phones: [] }) };
    if (path === '/__dsh_bots/mobile/settings') {
      const body = JSON.parse(init?.body ?? '{}');
      posts.push({ path, body });
      const nextDirectOn = body.direct !== undefined ? body.direct : mobileState.direct.on;
      let nextHost = mobileState.direct.host;
      let nextPort = mobileState.direct.port;
      if (body.directHost !== undefined) {
        const [h0, p0] = String(body.directHost).split(':');
        nextHost = h0 || '';
        nextPort = p0 ? Number(p0) : undefined;
      }
      if (body.directPort === null) nextPort = undefined;
      mobileState = {
        ...mobileState,
        pairing: undefined,
        direct: {
          on: nextDirectOn,
          tailscale: nextDirectOn ? ['100.101.102.103'] : [],
          lan: nextDirectOn ? ['192.168.2.205', '10.0.0.8'] : [],
          host: nextHost,
          ...(nextPort ? { port: nextPort } : {}),
          ...(nextDirectOn ? { fingerprint: '1OhPSBS9Bl6S4geV1WwCrDeu5yLh-SnsycMWKAYmpwU' } : {}),
        },
      };
      return { ok: true, json: async () => mobileState };
    }
    if (path === '/__dsh_bots/mobile/pair') {
      const body = JSON.parse(init?.body ?? '{}');
      posts.push({ path, body });
      const host = mobileState.direct.host;
      const isTs = host ? mobileState.direct.tailscale.includes(host) : mobileState.direct.tailscale.length > 0;
      const via = isTs ? 'tailscale' : 'lan';
      const addr = host || (isTs ? mobileState.direct.tailscale[0] : mobileState.direct.lan[0]);
      const pairPort = mobileState.direct.port || mobileState.port;
      const link = isTs
        ? `dshbots://pair?h=${encodeURIComponent(addr)}&p=${pairPort}&c=ts123&n=mini`
        : `dshbots://pair?h=${encodeURIComponent(addr)}&p=${pairPort}&c=abc123&fp=${mobileState.direct.fingerprint}&n=mini`;
      mobileState = { ...mobileState, pairing: { expiresAt: Date.now() + 300_000, via } };
      return {
        ok: true,
        json: async () => ({
          ok: true,
          via,
          link,
          svg: '<svg/>',
          address: addr,
          port: pairPort,
          ...(isTs ? {} : { fingerprint: mobileState.direct.fingerprint }),
          expiresAt: Date.now() + 300_000,
        }),
      };
    }
    return baseFetch(url, init);
  };

  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  const rerender = async (n = 3) => {
    let t;
    for (let i = 0; i < n; i += 1) {
      await flush();
      hooks.rewind();
      t = panel({});
    }
    return t;
  };
  let tree = await renderSettled(panel, {}, hooks);
  findAll(tree, (n) => n.props['data-dsh-bots-settings'])[0].props.onClick();
  tree = await rerender(4);

  // Only one direct switch exists (no separate Tailscale direct switch), and paired devices show their transport.
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-setting'] === 'phoneDirect').length, 1);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-setting'] === 'phoneTailscale').length, 0);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-setting'] === 'phoneLan').length, 0);
  let text = collect(tree).join(' ');
  assert.match(text, /Direct via QR/);
  assert.match(text, /Local network \(bots\.home\.arpa\)/);
  assert.match(text, /Travel Phone/);

  // Turn on Direct via QR: shows both Tailscale and LAN listening addresses, pinned cert fingerprint, and 3 address chips.
  findAll(tree, (n) => n.props['data-dsh-bots-setting'] === 'phoneDirect')[0].props.onClick();
  tree = await rerender(4);
  text = collect(tree).join(' ');
  assert.match(text, /100\.101\.102\.103/);
  assert.match(text, /192\.168\.2\.205, 10\.0\.0\.8/);
  assert.ok(findAll(tree, (n) => n.props['data-dsh-bots-phone-direct-cert'] === '1OhPSBS9Bl6S4geV1WwCrDeu5yLh-SnsycMWKAYmpwU').length);
  const chips = findAll(tree, (n) => n.props['data-dsh-bots-phone-direct-addr']);
  assert.equal(chips.length, 3);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-phone-pair']).length, 1);

  // Clicking Pair with default empty host pairs over Tailscale when present.
  findAll(tree, (n) => n.props['data-dsh-bots-phone-pair'])[0].props.onClick();
  tree = await rerender(4);
  let card = findAll(tree, (n) => n.props['data-dsh-bots-phone-pairing'] === 'tailscale')[0];
  assert.ok(card, 'renders Tailscale QR pairing card by default when Tailscale is available');
  assert.match(collect(card).join(' '), /Address: 100\.101\.102\.103:7878 \(Tailscale\)/);

  // Clicking a LAN chip updates directHost and clears the stale Tailscale QR card.
  findAll(tree, (n) => n.props['data-dsh-bots-phone-direct-addr'] === '192.168.2.205')[0].props.onClick();
  tree = await rerender(4);
  assert.equal(findAll(tree, (n) => n.props['data-dsh-bots-phone-pairing']).length, 0);

  // Enter a custom domain:port and click Pair directly (auto-saves directHost then generates LAN HTTPS QR card).
  findAll(tree, (n) => n.props['data-dsh-bots-setting'] === 'phoneDirectHost')[0].props.onChange({ target: { value: 'bots.home.arpa:8443' } });
  tree = await rerender(2);
  findAll(tree, (n) => n.props['data-dsh-bots-phone-pair'])[0].props.onClick();
  tree = await rerender(5);

  const settingsPost = posts.find((p) => p.path === '/__dsh_bots/mobile/settings' && p.body.directHost === 'bots.home.arpa:8443');
  const pairPost = posts.filter((p) => p.path === '/__dsh_bots/mobile/pair').at(-1);
  assert.ok(settingsPost, 'saves custom directHost before generating pairing QR');
  assert.deepEqual(pairPost?.body, {});
  card = findAll(tree, (n) => n.props['data-dsh-bots-phone-pairing'] === 'lan')[0];
  assert.ok(card, 'renders the LAN HTTPS QR pairing card');
  assert.match(collect(card).join(' '), /Address: bots\.home\.arpa:8443 \(Local network · HTTPS\)/);
  assert.match(collect(card).join(' '), /fp=1OhPSBS9Bl6S4geV1WwCrDeu5yLh-SnsycMWKAYmpwU/);
  hooks.runCleanups();
});

test('settings → hooks: a hook is made and enabled in one step, its token is shown once, and what can go wrong is said', async () => {
  const { exports, hooks } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const enLocale = JSON.parse(readFileSync(join(root, 'locale', 'en.json'), 'utf8'));
  const zhLocale = JSON.parse(readFileSync(join(root, 'locale', 'zh.json'), 'utf8'));
  const keys = Object.keys(en).filter((k) => /^(?:hook[A-Z]|setHooks|needHookWords)/.test(k));
  assert.ok(keys.length > 30);
  for (const k of keys) {
    assert.ok(zh[k], k);
    assert.equal(enLocale[k], en[k], `locale/en.json ${k}`);
    assert.equal(zhLocale[k], zh[k], `locale/zh.json ${k}`);
  }

  const url = (id) => `http://127.0.0.1:7878/__dsh_bots/hooks/${id}`;
  // One a bot made from chat waits for the person; the bot of the other was removed.
  let items = [
    { id: 'hpending01', name: 'Backup', botId: 'bot-b', projectId: 'pjopc00001', autoStart: true, createdBy: 'bot-a', state: 'pending', url: url('hpending01') },
    { id: 'hgone00001', name: 'Monitor', botId: 'bot-gone', projectId: '', autoStart: false, createdBy: 'user', state: 'on', lastUsedAt: Date.now() - 60_000, url: url('hgone00001') },
  ];
  let port = { on: true, running: true, port: 7878, configured: 7878 };
  const posts = [];
  mockFetch(posts);
  const baseFetch = globalThis.fetch;
  globalThis.fetch = async (path, init) => {
    const json = (v) => ({ ok: true, json: async () => v });
    if (path === '/__dsh_bots/hooks') return json({ items, max: 50, port });
    if (init?.method === 'POST' && String(path).startsWith('/__dsh_bots/hooks/')) {
      const body = JSON.parse(init.body);
      const act = String(path).split('/').at(-1);
      posts.push({ path: String(path), body });
      if (act === 'save' && !body.id) items = [...items, { ...body, id: 'hnew000001', createdBy: 'user', state: 'pending', url: url('hnew000001') }];
      if (act === 'delete') items = items.filter((x) => x.id !== body.id);
      items = items.map((x) => (x.id !== (body.id ?? 'hnew000001') ? x : { ...x, ...(act === 'save' ? body : {}), ...(act === 'enable' ? { state: 'on' } : act === 'revoke' ? { state: 'off' } : {}) }));
      const hook = items.find((x) => x.id === (body.id ?? 'hnew000001'));
      return json({ ok: true, ...(hook ? { hook } : {}), ...(act === 'enable' ? { token: `secret-${body.id}` } : {}) });
    }
    return baseFetch(path, init);
  };
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  let tree = await renderSettled(panel, {}, hooks);
  const rerender = async (n = 5) => {
    for (let i = 0; i < n; i += 1) {
      await flush();
      hooks.rewind();
      tree = panel({});
    }
  };
  const one = (attr, value) => findAll(tree, (n) => (value === undefined ? n.props[attr] !== undefined : n.props[attr] === value))[0];
  const row = (id) => one('data-dsh-bots-hook', id);
  const press = async (id, act) => {
    findAll(row(id), (n) => n.props['data-dsh-bots-hook-act'] === act)[0].props.onClick();
    await rerender();
  };
  one('data-dsh-bots-settings').props.onClick();
  await rerender();
  assert.match(collect(row('hpending01')).join(' '), /Backup.*Not enabled yet/s);
  assert.match(collect(row('hpending01')).join(' '), /OPC · starts by itself · made by/);
  assert.ok(findAll(row('hpending01'), (n) => n.props['data-dsh-bots-hook-warning']).length, 'one that starts by itself says what that means before it is enabled');
  assert.match(collect(row('hgone00001')).join(' '), /The bot that took its cards was removed/);
  assert.equal(findAll(row('hpending01'), (n) => n.props['data-dsh-bots-hook-act'] === 'revoke').length, 0);

  // Enabled: the token and an example that does not hold it.
  await press('hpending01', 'enable');
  assert.deepEqual(posts.at(-1), { path: '/__dsh_bots/hooks/enable', body: { id: 'hpending01' } });
  assert.match(collect(one('data-dsh-bots-hook-token', 'hpending01')).join(' '), /only this once.*secret-hpending01/s);
  const example = collect(one('data-dsh-bots-hook-code', 'example')).join('');
  assert.ok(example.includes(url('hpending01')) && example.includes('$HOOK_TOKEN') && !example.includes('secret-'), example);
  assert.deepEqual(JSON.parse(/-d '(.*)'$/s.exec(example)[1]), { title: 'Build failed', text: 'Build 7 of main did not pass', key: 'build-7' });
  one('data-dsh-bots-hook-token-done').props.onClick();
  await rerender();
  assert.ok(!collect(tree).join(' ').includes('secret-'));

  // Revoking and deleting ask first.
  await press('hgone00001', 'revoke');
  assert.ok(!posts.some((p) => p.path.endsWith('/revoke')));
  one('data-dsh-bots-hook-yes', 'revoke').props.onClick();
  await rerender();
  assert.deepEqual(posts.at(-1).body, { id: 'hgone00001' });
  assert.equal(row('hgone00001').props['data-state'], 'off');
  await press('hgone00001', 'remove');
  one('data-dsh-bots-hook-yes', 'remove').props.onClick();
  await rerender();
  assert.equal(row('hgone00001'), undefined);

  // A new one: automatic start is off unless switched on, which says what it risks; made, it is on at once.
  one('data-dsh-bots-hook-new').props.onClick();
  await rerender();
  assert.equal(one('data-dsh-bots-hook-save').props.disabled, true);
  assert.equal(one('data-dsh-bots-hook-field', 'autoStart').props['data-on'], false);
  one('data-dsh-bots-hook-field', 'name').props.onChange({ target: { value: ' CI ' } });
  one('data-dsh-bots-hook-field', 'autoStart').props.onClick();
  await rerender(2);
  assert.ok(findAll(one('data-dsh-bots-hook-form', 'new'), (n) => n.props['data-dsh-bots-hook-warning']).length);
  one('data-dsh-bots-hook-field', 'autoStart').props.onClick();
  await rerender(2);
  one('data-dsh-bots-hook-save').props.onClick();
  await rerender();
  assert.deepEqual(posts.slice(-2), [
    { path: '/__dsh_bots/hooks/save', body: { name: 'CI', botId: '', projectId: '', autoStart: false } },
    { path: '/__dsh_bots/hooks/enable', body: { id: 'hnew000001' } },
  ]);
  assert.match(collect(one('data-dsh-bots-hook-token', 'hnew000001')).join(' '), /secret-hnew000001/);

  // Changed in place: no new token.
  await press('hnew000001', 'edit');
  one('data-dsh-bots-hook-field', 'bot').props.onChange({ target: { value: 'bot-b' } });
  await rerender(2);
  one('data-dsh-bots-hook-save').props.onClick();
  await rerender();
  assert.deepEqual(posts.at(-1), { path: '/__dsh_bots/hooks/save', body: { id: 'hnew000001', name: 'CI', botId: 'bot-b', projectId: '', autoStart: false } });

  // The local port off, or on another number than the scripts know.
  assert.equal(one('data-dsh-bots-hook-port'), undefined);
  port = { on: true, running: true, port: 50123, configured: 7878, moved: true };
  await press('hnew000001', 'revoke');
  one('data-dsh-bots-hook-yes', 'revoke').props.onClick();
  await rerender();
  assert.match(collect(one('data-dsh-bots-hook-port', 'moved')).join(' '), /Port 7878 is taken.*50123/);
  port = { on: false, running: false, port: 7878, configured: 7878 };
  await press('hnew000001', 'enable');
  assert.match(collect(one('data-dsh-bots-hook-port', 'off')).join(' '), /The local port is off/);
  hooks.runCleanups();
});

/** The panel over a Host that keeps `items` as its hooks, with a way to open a bot's page (#85). */
async function hooksPanel(items, { max = 50, port = { on: true, running: true, port: 7878, configured: 7878 } } = {}) {
  const v = await mountPanel();
  const posts = [];
  const base = globalThis.fetch;
  let clock = 1000;
  globalThis.fetch = async (path, init) => {
    const json = (x) => ({ ok: true, json: async () => x });
    if (path === '/__dsh_bots/hooks') return json({ items, max, port });
    const act = /^\/__dsh_bots\/hooks\/(\w+)$/.exec(String(path))?.[1];
    if (init?.method !== 'POST' || !act) {
      if (init?.method === 'POST') posts.push({ path: String(path), body: JSON.parse(init.body) });
      return base(path, init);
    }
    const body = JSON.parse(init.body);
    posts.push({ path: String(path), body });
    const id = body.id ?? 'hnew000001';
    if (act === 'save' && !body.id) items = [...items, { ...body, id, createdBy: 'user', state: 'pending', url: hookUrl(id) }];
    const patch = act === 'save' ? body : act === 'enable' ? { state: 'on', enabledAt: (clock += 1) } : act === 'revoke' ? { state: 'off' } : {};
    items = act === 'delete' ? items.filter((x) => x.id !== id) : items.map((x) => (x.id === id ? { ...x, ...patch } : x));
    const hook = items.find((x) => x.id === id);
    return json({ ok: true, ...(hook ? { hook } : {}), ...(act === 'enable' ? { token: `secret-${id}-${clock}` } : {}) });
  };
  const all = (attr, value, root = v.tree) => findAll(root, (n) => (value === undefined ? n.props[attr] !== undefined : n.props[attr] === value));
  const press = async (node, n = 4) => {
    assert.ok(node, 'there to click');
    node.props.onClick();
    await v.rerender(n);
  };
  const open = async (botId, tab = 'connections') => {
    await press(all('data-dsh-bots-row', botId)[0], 1);
    await press(all('data-dsh-bots-tab', tab)[0]);
  };
  return { ...v, posts, all, press, open, get tree() { return v.tree; }, text: () => collect(v.tree).join(' '), ids: (root) => all('data-dsh-bots-hook', undefined, root).map((n) => n.props['data-dsh-bots-hook']) };
}
const hookUrl = (id) => `http://127.0.0.1:7878/__dsh_bots/hooks/${id}`;
const hookItem = (id, name, botId, extra = {}) => ({ id, name, botId, projectId: '', autoStart: false, createdBy: 'user', state: 'on', enabledAt: 500, url: hookUrl(id), ...extra });

test('connections: a bot\'s page has the hooks whose cards it takes, apart from its apps, and adds one for it (#85)', async () => {
  const v = await hooksPanel([hookItem('hdesk00001', 'Cron', ''), hookItem('hbob000001', 'CI', 'bot-b'), hookItem('hgone00001', 'Monitor', 'bot-gone'), hookItem('hada000001', 'Old desk', 'bot-a')]);
  await v.open('bot-b');
  assert.deepEqual(v.ids(), ['hbob000001']);
  assert.match(v.text(), /Webhooks \(1\).*a card for Bob appears on the board\. Only this computer can call it/s);
  assert.match(v.text(), /Connections \(2\/20\)/, 'a hook is no app of the bot');
  assert.match(collect(v.all('data-dsh-bots-hook-add', 'bot-b')[0]).join(' '), /Add a webhook.*Events from any tool or script/s);
  // The dispatcher takes what names no bot; the one whose bot is gone is in Settings only.
  await v.open('bot-a');
  assert.deepEqual(v.ids(), ['hdesk00001', 'hada000001']);
  await v.open('bot-c');
  assert.deepEqual(v.ids(), []);
  assert.equal(v.all('data-dsh-bots-hook-add', 'bot-c').length, 1);

  // Made with the form: for the bot whose page it is, on at once.
  await v.press(v.all('data-dsh-bots-hook-new')[0]);
  assert.equal(v.all('data-dsh-bots-hook-add').length, 0, 'the form is in place of the card');
  assert.equal(v.all('data-dsh-bots-hook-field', 'bot')[0].props.value, 'bot-c');
  v.all('data-dsh-bots-hook-field', 'name')[0].props.onChange({ target: { value: 'Backup' } });
  await v.rerender(1);
  // Handed to another bot instead: its token shows here all the same, until it is put away.
  v.all('data-dsh-bots-hook-field', 'bot')[0].props.onChange({ target: { value: 'bot-b' } });
  await v.rerender(1);
  await v.press(v.all('data-dsh-bots-hook-save')[0]);
  assert.deepEqual(v.posts.filter((p) => p.path.includes('/hooks/')), [
    { path: '/__dsh_bots/hooks/save', body: { name: 'Backup', botId: 'bot-b', projectId: '', autoStart: false } },
    { path: '/__dsh_bots/hooks/enable', body: { id: 'hnew000001' } },
  ]);
  assert.match(collect(v.all('data-dsh-bots-hook-token', 'hnew000001')[0]).join(' '), /secret-hnew000001/);
  await v.press(v.all('data-dsh-bots-hook-token-done')[0]);
  assert.deepEqual(v.ids(), []);
  await v.open('bot-b');
  assert.deepEqual(v.ids(), ['hbob000001', 'hnew000001']);
  v.hooks.runCleanups();
});

test('connections → set up in chat: the message is written for this bot, once, and the person sends it (#85)', async () => {
  const v = await hooksPanel([]);
  await v.open('bot-b');
  // Looked at as it opens: when the messages arrive, the stand-in for React mounts the message box anew, which React does not.
  await v.press(v.all('data-dsh-bots-hook-chat', 'bot-b')[0], 0);
  assert.equal(v.all('data-dsh-bots-chat', 'bot-b').length, 1, 'the chat of the same bot is open');
  const box = () => v.all('data-dsh-bots-composer')[0];
  assert.match(box().props.value, /tool or script on this computer can give @bob work\./);
  assert.match(box().props.value, /automatically: no/);
  assert.match(box().props.value, /What will call it: $/);
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/send') || p.path.includes('/hooks/')), [], 'nothing is sent or made by the click');
  // Sent by the person, with what they added.
  const words = `${box().props.value}the nightly backup`;
  await v.rerender();
  box().props.onChange({ target: { value: words } });
  await v.rerender(1);
  await v.press(v.all('data-dsh-bots-send')[0]);
  assert.deepEqual(v.posts.filter((p) => p.path.endsWith('/send')).map((p) => p.body), [{ to: 'bot-b', text: words }]);
  // It does not come back, in this chat or another.
  await v.open('bot-b');
  await v.open('bot-b', 'chat');
  assert.equal(box().props.value, '');
  await v.open('bot-c', 'chat');
  assert.equal(box().props.value, '');
  v.hooks.runCleanups();
});

test('connections and settings show the same hooks: a change in one is in the other at once, and a token only where it was made (#85)', async () => {
  const v = await hooksPanel([hookItem('hbob000001', 'CI', 'bot-b', { state: 'pending', enabledAt: undefined }), hookItem('hdesk00001', 'Cron', '')]);
  await v.open('bot-b');
  await v.press(v.all('data-dsh-bots-hook-act', 'enable')[0]);
  assert.match(v.text(), /secret-hbob000001-1001/);
  await v.press(v.all('data-dsh-bots-settings')[0]);
  const page = () => v.all('data-dsh-bots-connections')[0];
  const rows = (id) => v.all('data-dsh-bots-hook', id);
  const inSettings = (id) => rows(id).find((n) => !v.all('data-dsh-bots-hook', id, page()).includes(n));
  assert.deepEqual([v.ids(page()), v.ids().length], [['hbob000001'], 3], 'settings lists them all');
  assert.deepEqual(rows('hbob000001').map((n) => n.props['data-state']), ['on', 'on']);
  assert.equal(v.all('data-dsh-bots-hook-token').length, 1);
  assert.ok(!collect(inSettings('hbob000001')).join(' ').includes('secret-'));

  // Another token made in Settings: the page under it no longer shows the one that stopped working.
  await v.press(v.all('data-dsh-bots-hook-act', 'renew', inSettings('hbob000001'))[0]);
  await v.press(v.all('data-dsh-bots-hook-yes', 'renew')[0]);
  assert.ok(!collect(page()).join(' ').includes('secret-'));
  assert.match(collect(inSettings('hbob000001')).join(' '), /secret-hbob000001-1002/);
  // Revoked there, deleted there: so it is here.
  await v.press(v.all('data-dsh-bots-hook-act', 'revoke', inSettings('hbob000001'))[0]);
  await v.press(v.all('data-dsh-bots-hook-yes', 'revoke')[0]);
  assert.deepEqual(rows('hbob000001').map((n) => n.props['data-state']), ['off', 'off']);
  assert.ok(!v.text().includes('secret-'));
  await v.press(v.all('data-dsh-bots-hook-act', 'remove', inSettings('hbob000001'))[0]);
  await v.press(v.all('data-dsh-bots-hook-yes', 'remove')[0]);
  assert.deepEqual(v.ids(), ['hdesk00001']);
  v.hooks.runCleanups();
});

test('connections: with as many hooks as Bots keeps there is none to add, and a port no script can reach is said there too (#85)', async () => {
  const v = await hooksPanel([hookItem('hdesk00001', 'Cron', '')], { max: 1, port: { on: false, running: false, port: 7878, configured: 7878 } });
  await v.open('bot-b');
  assert.equal(v.all('data-dsh-bots-hook-add').length + v.all('data-dsh-bots-hook-new').length, 0);
  assert.match(v.text(), /The local port is off.*There are 1 hooks, as many as Bots keeps/s);
  v.hooks.runCleanups();
});

test('a card a hook filed says so on the board and on its page, and what the script added is marked as its own', async () => {
  const row = { id: 'nhook00001', title: 'Build failed', ref: 'OPC-20', projectId: 'pjopc00001', number: 20, status: 'working', done: 0, total: 1, bots: ['bot-b'], via: 'hook', who: 'CI', createdAt: Date.now() - 60_000, updatedAt: Date.now() - 30_000 };
  const task = { id: 'thook0001', title: 'Build failed', botId: 'bot-b', stage: 'working', requester: { kind: 'bot', botId: 'bot-a' }, via: 'hook', board: true, createdAt: Date.now() - 60_000, updatedAt: Date.now() - 30_000 };
  NEEDS.push(row);
  NEED_DETAIL[row.id] = {
    description: 'main is red',
    tickets: [task],
    asks: [
      { at: Date.now() - 60_000, text: 'Build failed\n\nmain is red', via: 'hook', who: 'CI' },
      { at: Date.now() - 30_000, text: 'Still red after a rerun', via: 'hook', who: 'CI' },
    ],
  };
  try {
    const v = await openView('data-dsh-bots-needs-entry');
    const card = findAll(v.tree, (n) => n.props['data-dsh-bots-need'] === row.id)[0];
    assert.match(collect(card).join(' '), /Hook · CI/);
    card.props.onClick();
    await v.rerender();
    const page = collect(v.tree).join(' ');
    assert.match(page, /filed /);
    assert.match(page, /What the script added/);
    assert.doesNotMatch(page, /What you said/);
    const asks = findAll(v.tree, (n) => n.props['data-dsh-bots-need-asks'] !== undefined)[0];
    assert.equal(asks.props['data-dsh-bots-need-asks'], 1);
    assert.match(collect(asks).join(' '), /Hook · CI.*Still red after a rerun/);
    // Its task, among the tasks: the hook asked for it, not the person.
    TICKETS.push(task);
    const tasks = await openView('data-dsh-bots-tasks-entry');
    const line = collect(findAll(tasks.tree, (n) => n.props['data-dsh-bots-task'] === task.id)[0]).join(' ');
    assert.match(line, /asked by Hook/);
    assert.doesNotMatch(line, /asked by you/);
  } finally {
    NEEDS.splice(NEEDS.indexOf(row), 1);
    if (TICKETS.includes(task)) TICKETS.splice(TICKETS.indexOf(task), 1);
    delete NEED_DETAIL[row.id];
  }
});

/** The chat with a message box to type in: `type` puts text there (the caret at `caret`, or its end), `press` a key; `items` is what the list offers. */
async function openComposer(state = {}) {
  const v = await threadsChat({ state });
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-composer'])[0].props;
  return {
    v,
    text: () => box().value,
    items: () => attrs(v.tree, 'data-dsh-bots-suggest-item'),
    chosen: () => findAll(v.tree, (n) => n.props['data-dsh-bots-suggest-item'] !== undefined && n.props['aria-selected'] === 'true').map((n) => n.props['data-dsh-bots-suggest-item'])[0],
    note: () => findAll(v.tree, (n) => n.props['data-dsh-bots-suggest-note']).length,
    async type(value, { caret = value.length, composing = false } = {}) {
      box().onChange({ target: { value, selectionStart: caret, selectionEnd: caret }, nativeEvent: { isComposing: composing } });
      await v.rerender(1);
    },
    async press(key, extra = {}) {
      const seen = { prevented: false, stopped: false };
      box().onKeyDown({ key, shiftKey: false, preventDefault: () => (seen.prevented = true), stopPropagation: () => (seen.stopped = true), ...extra });
      await v.rerender(1);
      return seen;
    },
    sent: () => v.posts.filter((p) => p.path.endsWith('/send')).map((p) => p.body.text),
  };
}

test('quick commands: / at the start lists them; one chosen fills the message box and is not sent (#67)', async () => {
  const c = await openComposer({ commands: [{ name: 'weekly', hint: 'The weekly report', text: 'Write the weekly report.\nInclude:' }, { name: '复盘', text: '复盘昨天的任务' }] });
  await c.type('/');
  assert.deepEqual(c.items(), ['/new', '/weekly', '/复盘']);
  assert.match(collect(c.v.tree).join(' '), /\/weekly The weekly report/);
  assert.equal(c.note(), 0);
  // Arrows go round; typing on narrows and starts at the top again.
  await c.press('ArrowUp');
  assert.equal(c.chosen(), '/复盘');
  await c.type('/WEE');
  assert.deepEqual([c.items(), c.chosen()], [['/weekly'], '/weekly']);
  const enter = await c.press('Enter');
  assert.deepEqual([enter.prevented, c.text(), c.items(), c.sent()], [true, 'Write the weekly report.\nInclude:', [], []]);
  await c.press('Enter');
  assert.deepEqual(c.sent(), ['Write the weekly report.\nInclude:'], 'sent once the person sends it');
  // Not at the start, or past its word: no command.
  for (const text of ['see /wee', 'a/b', '/weekly ', '/nothing']) {
    await c.type(text);
    assert.deepEqual(c.items(), [], text);
  }
  // Esc closes the list and nothing else, for as long as the same word is typed; a new one opens it again.
  await c.type('/w');
  assert.equal((await c.press('Escape')).stopped, true);
  await c.type('/we');
  assert.deepEqual(c.items(), []);
  await c.type('');
  await c.type('/we');
  assert.deepEqual(c.items(), ['/weekly']);
  c.v.hooks.runCleanups();
});

test('quick commands: /new and its other words are sent with one Enter, as before; with none of your own the list says where to add them (#67)', async () => {
  const c = await openComposer({ commands: [] });
  await c.type('/');
  assert.deepEqual([c.items(), c.note()], [['/new'], 1]);
  await c.press('Tab');
  assert.equal(c.text(), '/new ');
  for (const word of ['/new', '/clear', '/新话题']) {
    await c.type(word);
    await c.press('Enter');
  }
  assert.deepEqual(c.sent(), ['/new', '/clear', '/新话题']);
  c.v.hooks.runCleanups();
});

test('mentions: @ lists the other bots and the teams, a team through its lead; an address, a path or a word being composed does not (#67)', async () => {
  const team = (id, en) => ({ id, name: { en, zh: en }, tagline: { en: '', zh: '' }, color: '#10b981', members: [] });
  const bots = STATE.bots.map((b) => (b.id === 'bot-b' ? { ...b, team: 'dev', lead: true } : b.id === 'bot-c' ? { ...b, team: 'growth' } : b));
  const c = await openComposer({ bots, teams: [team('dev', 'Builders'), team('growth', 'Growth desk'), team('empty', 'Nobody')] });
  await c.type('@');
  assert.deepEqual(c.items(), ['bot-b', 'bot-c', 'team:dev', 'team:growth'], 'not the bot of this chat, nor a team of nobody');
  await c.type('让@研');
  assert.deepEqual(c.items(), ['bot-c'], 'by name too, right after Chinese');
  await c.press('Enter');
  assert.equal(c.text(), '让@yj ');
  // In the middle of a message: what follows stays.
  await c.type('ask @bu to check', { caret: 7 });
  await c.press('Enter');
  assert.equal(c.text(), 'ask @bob to check', 'a team goes to its lead');
  await c.type('@growth');
  await c.press('Enter');
  assert.equal(c.text(), 'Growth desk ', 'without one, by name: the dispatcher picks who');
  for (const text of ['me@bob', 'src/@bob', '@bob please', '@nobody']) {
    await c.type(text);
    assert.deepEqual(c.items(), [], text);
  }
  await c.type('@b', { composing: true });
  assert.deepEqual(c.items(), []);
  // Typed out in full: Enter sends.
  await c.type('ping @bob');
  await c.press('Enter');
  assert.deepEqual(c.sent(), ['ping @bob']);
  c.v.hooks.runCleanups();
});

test('settings: quick commands are added, changed and removed, and save as a whole; a bad one is said, not saved (#67)', async () => {
  SETTINGS.commands = [{ name: 'weekly', text: 'Write the weekly report.' }, { name: 'old', text: 'x' }];
  try {
    const v = await openView('data-dsh-bots-settings');
    const field = (part, i) => findAll(v.tree, (n) => n.props[`data-dsh-bots-command-${part}`] === i)[0].props;
    const fill = async (part, i, value) => (field(part, i).onChange({ target: { value } }), v.rerender(1));
    const saved = () => v.posts.filter((p) => p.path.endsWith('/settings')).map((p) => p.body.patch.commands);
    field('remove', 1).onClick();
    await v.rerender(1);
    click(v.tree, 'data-dsh-bots-command-add');
    await v.rerender(1);
    await fill('name', 1, '/Weekly');
    await fill('text', 1, 'Again');
    click(v.tree, 'data-dsh-bots-settings-save');
    await v.rerender(1);
    assert.deepEqual(saved(), []);
    assert.match(collect(v.tree).join(' '), /\/Weekly is there twice/);
    await fill('name', 1, 'reset');
    click(v.tree, 'data-dsh-bots-settings-save');
    await v.rerender(1);
    assert.match(collect(v.tree).join(' '), /\/reset is built in/);
    await fill('name', 1, '复盘');
    await fill('hint', 1, ' 昨天 ');
    // One left blank is no command.
    click(v.tree, 'data-dsh-bots-command-add');
    await v.rerender(1);
    click(v.tree, 'data-dsh-bots-settings-save');
    await v.rerender();
    assert.deepEqual(saved(), [[{ name: 'weekly', hint: '', text: 'Write the weekly report.' }, { name: '复盘', hint: '昨天', text: 'Again' }]]);
    v.hooks.runCleanups();
  } finally {
    delete SETTINGS.commands;
  }
});

/** Settings as it shows: the tab it is on, what is hidden, and its foot (#92). */
function settingsOf(tree) {
  const all = (attr) => findAll(tree(), (n) => n.props[attr] !== undefined);
  return {
    tabs: () => all('data-dsh-bots-settings-tab').map((n) => n.props['data-dsh-bots-settings-tab']),
    on: () => all('data-dsh-bots-settings-tab').filter((n) => n.props['aria-selected']).map((n) => n.props['data-dsh-bots-settings-tab']),
    shown: () => all('data-dsh-bots-settings-pane').filter((n) => n.props.style.display !== 'none').map((n) => n.props['data-dsh-bots-settings-pane']),
    pane: (id) => all('data-dsh-bots-settings-pane').find((n) => n.props['data-dsh-bots-settings-pane'] === id),
    field: (id) => all('data-dsh-bots-setting').find((n) => n.props['data-dsh-bots-setting'] === id).props,
    foot: () => ['save', 'close', 'unsaved'].filter((x) => all(`data-dsh-bots-settings-${x}`).length),
  };
}

test('settings: a tab for each kind, one shown at a time, and what is changed in several is saved at once (#92)', async () => {
  SETTINGS.commands = [];
  try {
    const v = await openView('data-dsh-bots-settings');
    const s = settingsOf(() => v.tree);
    const go = async (id) => (click(v.tree, 'data-dsh-bots-settings-tab', id), v.rerender(1));
    assert.deepEqual(s.tabs(), ['general', 'commands', 'tasks', 'memory', 'hooks', 'phone']);
    assert.deepEqual([s.on(), s.shown(), s.foot()], [['general'], ['general'], ['save']], 'the gear opens the first');
    for (const [id, words] of Object.entries({ general: /Messages between bots/, commands: /Add/, tasks: /Tasks worked on at once.*New topic after this many quiet hours/s, memory: /Model for memory work/, hooks: /Hooks/, phone: /Phone/ })) assert.match(collect(s.pane(id)).join(' '), words, id);

    // What scrolled in one tab starts at its top in the next.
    const [body] = findAll(v.tree, (n) => n.props.ref && findAll(n, (x) => x.props['data-dsh-bots-settings-pane']).length > 0);
    body.props.ref.current = { scrollTop: 300 };
    await go('tasks');
    assert.equal(body.props.ref.current.scrollTop, 0);
    assert.deepEqual([s.on(), s.shown()], [['tasks'], ['tasks']]);

    // Changed on two tabs; the ones whose changes need no Save offer it only while something waits for it.
    await go('hooks');
    assert.deepEqual(s.foot(), ['close']);
    await go('tasks');
    s.field('idleHours').onChange({ target: { value: '3' } });
    await v.rerender(1);
    await go('phone');
    assert.deepEqual(s.foot(), ['save', 'unsaved']);
    await go('tasks');
    assert.equal(s.field('idleHours').value, '3', 'still there');
    s.field('idleHours').onChange({ target: { value: '6' } });
    await v.rerender(1);
    assert.deepEqual(s.foot(), ['save'], 'typed back as it was: nothing to save');
    s.field('idleHours').onChange({ target: { value: '3' } });
    await go('general');
    click(v.tree, 'data-dsh-bots-bot-messages', 'full');
    await go('phone');
    click(v.tree, 'data-dsh-bots-settings-save');
    await v.rerender();
    const posts = v.posts.filter((p) => p.path.endsWith('/settings'));
    assert.equal(posts.length, 1);
    assert.deepEqual([posts[0].body.patch.topics.idleHours, posts[0].body.patch.display.botMessages], [3, 'full']);
    assert.deepEqual(s.tabs(), [], 'saved and closed');
    v.hooks.runCleanups();
  } finally {
    delete SETTINGS.commands;
  }
  // A Host from before quick commands has no tab for them.
  const old = await openView('data-dsh-bots-settings');
  assert.ok(!settingsOf(() => old.tree).tabs().includes('commands'));
  old.hooks.runCleanups();
});

test('settings: a bad quick command brings its tab up from wherever Save was pressed (#92)', async () => {
  SETTINGS.commands = [{ name: 'weekly', text: 'x' }];
  try {
    const v = await openView('data-dsh-bots-settings');
    const s = settingsOf(() => v.tree);
    findAll(v.tree, (n) => n.props['data-dsh-bots-command-text'] === 0)[0].props.onChange({ target: { value: '' } });
    await v.rerender(1);
    click(v.tree, 'data-dsh-bots-settings-tab', 'memory');
    await v.rerender(1);
    click(v.tree, 'data-dsh-bots-settings-save');
    await v.rerender(1);
    assert.deepEqual(s.shown(), ['commands']);
    assert.equal(v.posts.filter((p) => p.path.endsWith('/settings')).length, 0);
    v.hooks.runCleanups();
  } finally {
    delete SETTINGS.commands;
  }
});

test('settings: a hook\'s token and a hook half filled in are still there after a look at another tab (#92)', async () => {
  const v = await hooksPanel([hookItem('hdesk00001', 'Cron', '', { state: 'pending', enabledAt: undefined })]);
  const s = settingsOf(() => v.tree);
  const go = (id) => v.press(v.all('data-dsh-bots-settings-tab', id)[0]);
  await v.press(v.all('data-dsh-bots-settings')[0]);
  await go('hooks');
  await v.press(v.all('data-dsh-bots-hook-act', 'enable')[0]);
  await v.press(v.all('data-dsh-bots-hook-new')[0]);
  v.all('data-dsh-bots-hook-field', 'name')[0].props.onChange({ target: { value: 'Back' } });
  // To the other tab with the same foot: the stand-in for React goes by position, and another count of buttons there moves it.
  await go('phone');
  assert.deepEqual(s.shown(), ['phone']);
  await go('hooks');
  assert.match(collect(s.pane('hooks')).join(' '), /secret-hdesk00001-1001/);
  assert.equal(v.all('data-dsh-bots-hook-field', 'name')[0].props.value, 'Back');
  v.hooks.runCleanups();
});

test('settings: opened from a bot\'s memory or the team\'s, it is on Memory; from the gear after that, on General (#92)', async () => {
  const v = await hooksPanel([]);
  const s = settingsOf(() => v.tree);
  const link = (attr, words) => findAll(v.all(attr)[0], (n) => n.type === 'button' && words.test(collect(n).join('')))[0];
  await v.open('bot-b', 'memory');
  await v.press(link('data-dsh-bots-memory', /model/i));
  assert.deepEqual([s.on(), s.shown()], [['memory'], ['memory']]);
  await v.press(findAll(v.tree, (n) => n.type === 'button' && n.props.title === 'Close')[0]);
  await v.press(v.all('data-dsh-bots-memory-entry')[0]);
  await v.press(link('data-dsh-bots-team-memory', /^Settings$/));
  assert.deepEqual(s.shown(), ['memory']);
  await v.press(findAll(v.tree, (n) => n.type === 'button' && n.props.title === 'Close')[0]);
  await v.press(v.all('data-dsh-bots-settings')[0]);
  assert.deepEqual(s.shown(), ['general']);
  v.hooks.runCleanups();
});

test('the names of the settings tabs: English and Chinese, in the client and in locale/ (#92)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  for (const k of ['setGeneral', 'setTasksTopics']) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});

/**
 * Go through what loads or sends something of Bots with the page at `baseURI`, and give back the addresses it used.
 * The Host is behind `mount`: it gets paths without it, and names its pictures without it.
 */
async function addressesAt(baseURI, mount) {
  const kept = NEED_DETAIL.ntodo0001;
  const image = (id) => ({ id, url: `/__dsh_bots/image/${id}`, width: 800, height: 600, name: `${id}.png` });
  const file = { path: '/work/plan.md', name: 'plan.md', sessionId: 'sess-a', seq: 12, index: 0 };
  const reader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsDataURL() {
      this.result = 'data:image/png;base64,iVBORw0KGgo=';
      setTimeout(() => this.onload?.(), 0);
    }
  };
  const out = { asked: [], shown: {} };
  try {
    await withFixtures(() => {
      NEED_DETAIL.ntodo0001 = { ...kept, images: [image('attneed')] };
      CATALOG.templates[0] = { ...CATALOG.templates[0], logo: 'github' };
      MESSAGES.push({ id: 'm9', from: 'bot-a', to: 'user', chat: 'bot-a', text: 'Done', at: Date.now() - 5_000, kind: 'reply', images: [image('attmsg')], delivered: [file] });
    }, async () => {
      const { exports, hooks } = await loadClient({ baseURI });
      const { ctx, seen } = fakeContext();
      exports.apply(ctx);
      const posts = mockFetch();
      const host = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        const path = String(url);
        if (path.startsWith('api/')) return { ok: false, status: 404, json: async () => null };
        out.asked.push(`${init?.method ?? 'GET'} ${path}`);
        if (!path.startsWith(`${mount}/__dsh_bots/`)) return { ok: false, status: 404, json: async () => null };
        if (init?.method === 'HEAD') return { ok: true, status: 200 };
        if (path.endsWith('/images')) return { ok: true, json: async () => ({ ok: true, image: image('attnew') }) };
        return host(path.slice(mount.length), init);
      };
      const panel = seen.slots.find((s) => s.options.name === 'main').component;
      let tree = await renderSettled(panel, {}, hooks);
      const rerender = async (n = 3) => {
        for (let i = 0; i < n; i += 1) {
          hooks.rewind();
          tree = panel({});
          await flush();
        }
        hooks.rewind();
        tree = panel({});
      };
      const srcs = (attr, value) => findAll(findAll(tree, (n) => (value === undefined ? n.props[attr] !== undefined : n.props[attr] === value)), (n) => n.type === 'img').map((n) => n.props.src);

      // The chat: an avatar, a message's image, the same one opened large and in a new tab, one being attached, a file saved.
      out.shown.avatar = srcs('data-dsh-bots-row', 'bot-b');
      out.shown.message = srcs('data-dsh-bots-msg-image', 'attmsg');
      const [input] = findAll(tree, (n) => n.props['data-dsh-bots-attach-input'] === 'chat');
      input.props.onChange({ target: { files: [{ name: 'shot.png', type: 'image/png' }] } });
      await new Promise((r) => setTimeout(r, 5));
      await rerender();
      out.shown.attached = srcs('data-dsh-bots-attached-item', 'ready');
      const link = { click: () => (out.saved = link.href), remove() {} };
      globalThis.document = { createElement: () => link, body: { appendChild() {} } };
      try {
        click(tree, 'data-dsh-bots-delivered-save', 'plan.md');
        await flush();
      } finally {
        delete globalThis.document;
      }
      click(tree, 'data-dsh-bots-msg-image', 'attmsg');
      await rerender(1);
      const [large] = findAll(tree, (n) => n.props['data-dsh-bots-lightbox'] === 'attmsg');
      out.shown.large = [...srcs('data-dsh-bots-lightbox', 'attmsg'), ...findAll(large, (n) => n.type === 'a').map((n) => n.props.href)];

      // A bot with a picture, saved from its Profile tab.
      click(tree, 'data-dsh-bots-row', 'bot-b');
      await rerender();
      click(tree, 'data-dsh-bots-tab', 'profile');
      await rerender();
      click(tree, 'data-dsh-bots-auto-approve-switch');
      await rerender(1);
      click(tree, 'data-dsh-bots-save');
      await flush();
      out.savedAvatar = posts.find((p) => p.path === '/__dsh_bots/save')?.body.bot.avatar.url;

      // The logos of the apps, and what a card in To do was filed with.
      click(tree, 'data-dsh-bots-apps-entry');
      await rerender();
      out.shown.logo = [...new Set(srcs('data-dsh-bots-app-logo', 'github'))];
      click(tree, 'data-dsh-bots-needs-entry');
      await rerender();
      click(tree, 'data-dsh-bots-need', 'ntodo0001');
      await rerender();
      out.shown.need = srcs('data-dsh-bots-need-image', 'attneed');
      hooks.runCleanups();
    });
  } finally {
    NEED_DETAIL.ntodo0001 = kept;
    globalThis.FileReader = reader;
  }
  return out;
}

for (const [where, baseURI, mount] of [
  ['under a path of a reverse proxy', 'https://host/dsh/', '/dsh'],
  ['under a longer path, at its index.html', 'https://host/a/dsh/index.html?x=1#y', '/a/dsh'],
  ['at the root of a host', 'http://127.0.0.1:3080/', ''],
  ['in the desktop app', 'dsh-app://app/', ''],
  ['at an address nothing can be resolved against', 'about:blank', ''],
  ['without a document', undefined, ''],
]) {
  test(`addresses: what Bots loads and sends with the page ${where} (#96)`, async () => {
    const at = await addressesAt(baseURI, mount);
    const R = `${mount}/__dsh_bots/`;
    assert.deepEqual(at.asked.filter((x) => !x.split(' ')[1].startsWith(R)), []);
    for (const x of [`GET ${R}state`, `POST ${R}images`, `POST ${R}save`, `HEAD ${R}delivered/sess-a/12/0`]) assert.ok(at.asked.includes(x), x);
    assert.equal(at.saved, `${R}delivered/sess-a/12/0`);
    assert.deepEqual(at.shown, {
      avatar: [`${R}avatar/bot-b?v=1`],
      message: [`${R}image/attmsg`],
      attached: [`${R}image/attnew`],
      large: [`${R}image/attmsg`, `${R}image/attmsg`],
      logo: [`${R}logo/github.png`],
      need: [`${R}image/attneed`],
    });
    // The Host keeps a picture only by its own address.
    assert.equal(at.savedAvatar, '/__dsh_bots/avatar/bot-b?v=1');
  });
}

test('Stop on the working row ends the round of a chat or a thread, says what comes next, and marks where it stopped', async () => {
  const now = Date.now();
  const home = { kind: 'thinking', startedAt: now - 9_000, stepAt: now - 2_000, steps: 2 };
  const threads = threadSummaries();
  threads.pbeijing1 = { ...threads.pbeijing1, answering: true };
  const state = { bots: BOTS.map((b) => (b.id === 'bot-a' ? { ...b, status: 'running', activity: home } : b)) };
  const v = await threadsChat({ threads, state });
  const posts = [];
  const answers = [{ ok: true, stopped: true, queued: 2 }, { ok: true, stopped: true, queued: 0 }];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/turn/stop')) {
      posts.push(JSON.parse(init.body));
      return { ok: true, json: async () => answers[posts.length - 1] };
    }
    return prevFetch(url, init);
  };
  const button = (key) => findAll(v.tree, (n) => n.props['data-dsh-bots-turn-stop'] === key)[0];
  await v.rerender();
  assert.ok(button('bot-a'), 'the chat has it while the bot works');
  button('bot-a').props.onClick();
  await v.rerender();
  assert.deepEqual(posts[0], { bot: 'bot-a', turn: home.startedAt });
  assert.equal(button('bot-a').props.disabled, true, 'until the round has ended');
  assert.match(collect(v.tree).join(' '), /goes on with the 2 messages/);
  click(v.tree, 'data-dsh-bots-thread-bar', 'pbeijing1');
  await v.rerender();
  button('thread:pbeijing1').props.onClick();
  await v.rerender();
  assert.deepEqual(posts[1], { bot: 'bot-a', topic: 'pbeijing1' });
  v.hooks.runCleanups();
  const list = mainItems();
  const mine = list.findLast((m) => m.from === 'user');
  const said = list.findLast((m) => m.from === 'bot-a' && m.kind === 'reply');
  for (const m of [mine, said]) m.stopped = true;
  const marked = await threadsChat({ items: list });
  assert.deepEqual(findAll(marked.tree, (n) => n.props['data-dsh-bots-stopped']).map((n) => n.props['data-dsh-bots-stopped']).sort(), [mine.id, said.id].sort());
  marked.hooks.runCleanups();
});

test('the search box finds messages too: words marked, an input method left alone, a click opens the chat at that message', async (t) => {
  const list = mainItems();
  const target = list.find((m) => m.from === 'user');
  const v = await threadsChat({ items: list });
  const asked = [];
  let answer = { ok: true, total: 40, items: [{ id: target.id, bot: 'bot-a', from: 'user', at: target.at, text: 'The Visa (Beijing) visa' }] };
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/messages/search')) {
      asked.push(new URL(u, 'http://x').searchParams.get('q'));
      return { ok: true, json: async () => answer };
    }
    if (u.includes('/messages?') && u.includes('at=')) asked.push(new URL(u, 'http://x').searchParams.get('at'));
    return prevFetch(url, init);
  };
  const box = () => findAll(v.tree, (n) => n.props['data-dsh-bots-search'])[0];
  const wait = async () => {
    await new Promise((r) => setTimeout(r, 260));
    await v.rerender();
  };
  await v.rerender();
  box().props.onChange({ target: { value: 'v' } });
  await v.rerender();
  await wait();
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-hits'] !== undefined).length, 0, 'one letter is not searched for');
  box().props.onChange({ target: { value: 'qian' }, nativeEvent: { isComposing: true } });
  await v.rerender();
  await wait();
  assert.deepEqual(asked, [], 'nor is unfinished text');
  box().props.onChange({ target: { value: 'visa (bei' } });
  await v.rerender();
  await wait();
  assert.deepEqual(asked, ['visa (bei']);
  const hit = () => findAll(v.tree, (n) => n.props['data-dsh-bots-hit'] === target.id)[0];
  assert.deepEqual(findAll(hit(), (n) => n.type === 'mark').map((n) => collect(n).join('')), ['Visa', '(Bei', 'visa']);
  assert.match(collect(v.tree).join(' '), /The latest 1 are shown/);
  hit().props.onClick();
  await v.rerender();
  assert.equal(asked.at(-1), target.id, 'the chat asks for its messages back to it');
  assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-msg-id'] === target.id)[0].props['data-found'], 'and marks it');
  answer = { ok: true, total: 0, items: [] };
  box().props.onChange({ target: { value: 'nothing here' } });
  await v.rerender();
  await wait();
  assert.match(collect(v.tree).join(' '), /No message has these words/);
  box().props.onKeyDown({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  await v.rerender();
  assert.equal(box().props.value, '');
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-hits'] !== undefined).length, 0);
  v.hooks.runCleanups();
});

test('a message found by a search is scrolled to: its middle, or the word itself in one taller than the view', async (t) => {
  const shim = (key, value) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => (old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]));
  };
  const events = { addEventListener() {}, removeEventListener() {} };
  const text = { nodeType: 3, data: 'and so the Zebra budget', length: 23 };
  shim('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  shim('document', {
    ...events,
    visibilityState: 'visible',
    hasFocus: () => false,
    activeElement: null,
    createTreeWalker: () => ({ left: [text], nextNode() { return this.left.shift() ?? null; } }),
    createRange: () => ({ setStart(node, at) { this.at = [node, at]; }, setEnd() {}, getBoundingClientRect() { assert.deepEqual(this.at, [text, 11]); return { top: 1900 - el.scrollTop, bottom: 1920 - el.scrollTop, height: 20 }; } }),
  });
  const v = await threadsChat({ items: mainItems() });
  Object.assign(window, events);
  const target = mainItems().find((m) => m.from === 'user');
  let tall = 100;
  const row = { nodeType: 1, childNodes: [], getAttribute: () => target.id, getBoundingClientRect: () => ({ top: 1000 - el.scrollTop, bottom: 1000 + tall - el.scrollTop, height: tall }) };
  const el = { ...events, scrollHeight: 3000, clientHeight: 500, scrollTop: 2500, contains: () => true, querySelector: () => null, querySelectorAll: (s) => (s === '[data-dsh-bots-msg-id]' ? [row] : []), getBoundingClientRect: () => ({ top: 0 }) };
  mainOf(v.tree).props.ref.current = el;
  mainOf(v.tree).children[0].props.ref.current = { nodeType: 1, childNodes: [], clientWidth: 1, getBoundingClientRect: () => ({ top: 0, bottom: 0, height: 0 }) };
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).includes('/messages/search') ? { ok: true, json: async () => ({ ok: true, total: 1, items: [{ id: target.id, bot: 'bot-a', from: 'user', at: target.at, text: 'Zebra' }] }) } : prevFetch(url, init));
  findAll(v.tree, (n) => n.props['data-dsh-bots-search'])[0].props.onChange({ target: { value: 'zebra' } });
  await v.rerender();
  await new Promise((r) => setTimeout(r, 260));
  await v.rerender();
  const go = async () => {
    findAll(v.tree, (n) => n.props['data-dsh-bots-hit'] === target.id)[0].props.onClick();
    await v.rerender();
  };
  await go();
  assert.equal(el.scrollTop, 800, 'the message in the middle of the view');
  el.scrollTop = 0;
  await v.rerender();
  assert.equal(el.scrollTop, 0, 'gone to once: the reader may scroll on');
  tall = 1500;
  await go();
  assert.equal(el.scrollTop, 1660, 'the word in the middle of the view');
  v.hooks.runCleanups();
});

test('0.39: a bot asking for a key shows a card; the app\'s form opens over the chat, and one click tells the bot to go on', async () => {
  const ask = (id, extra = {}) => ({ id, from: 'bot-b', to: 'user', chat: 'bot-a', kind: 'reply', text: 'I need the key.', askKey: { app: 'app2', name: 'Tavily Search', missing: true }, at: T0 + 30 * MIN, ...extra });
  const card = (v, id) => findAll(findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-msg-id'] === id)[0], (n) => n.props['data-dsh-bots-ask-key'])[0];
  const v = await threadsChat({ items: [...mainItems(), ask('mkey1')] });
  assert.equal(card(v, 'mkey1').props['data-state'], 'missing');
  assert.match(collect(card(v, 'mkey1')).join(' '), /Tavily Search.*Needs: API key.*Fill in/);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-app-save']).length, 0);
  click(card(v, 'mkey1'), 'data-dsh-bots-ask-key-fill', 'app2');
  await v.rerender(3);
  assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-app-save']).length, 1, 'its form is open');
  assert.equal(findAll(mainOf(v.tree), (n) => n.props['data-dsh-bots-msg-id'] === 'mkey1').length, 1, 'over the chat, which stays');
  v.hooks.runCleanups();

  const filled = (over = {}) => TEAM_APPS.map((a) => (a.id === 'app2' ? { ...a, issue: '', values: { TAVILY_API_KEY: '••••••••' }, changedAt: T0 + 31 * MIN, ...over } : a));
  const old = { askKey: { app: 'app2', name: 'Tavily Search' } };
  const w = await threadsChat({ state: { apps: filled() }, items: [...mainItems(), ask('mkey1'), ask('mkey2', { answered: true }), ask('mkey3', { ticket: 'tquestion', status: 'question' }), ask('mkey4', { ...old, at: T0 + 32 * MIN }), ask('mkey5', { from: 'bot-c' })] });
  assert.deepEqual(['mkey1', 'mkey2', 'mkey3', 'mkey4', 'mkey5'].map((id) => card(w, id).props['data-state']), ['ready', 'ready', 'ready', 'check', 'gone']);
  assert.deepEqual(['mkey1', 'mkey2', 'mkey3', 'mkey4', 'mkey5'].map((id) => findAll(card(w, id), (n) => n.type === 'button').map((n) => collect(n).join(''))), [['Tell it to go on'], [], ['Tell it to go on'], ['Check the key'], []]);
  // In the main chat it is said there, not in a thread; on a task, as the answer to its question.
  click(card(w, 'mkey1'), 'data-dsh-bots-ask-key-tell', 'app2');
  await w.rerender();
  click(card(w, 'mkey3'), 'data-dsh-bots-ask-key-tell', 'app2');
  await w.rerender();
  assert.deepEqual(w.posts.filter((p) => p.path.endsWith('/send')).map((p) => p.body), [
    { to: 'bot-a', text: 'Tavily Search is set up now. Please go on.' },
    { to: 'bot-a', text: 'Tavily Search is set up now. Please go on.', replyTo: 'mkey3' },
  ]);
  assert.equal(findAll(card(w, 'mkey1'), (n) => n.type === 'button').length, 0, 'told once');
  w.hooks.runCleanups();
});

// --- updates that install themselves (#100) ---------------------------------------------------------

const HOUR = 60 * MIN;
/**
 * The client with Harness's plugin manager offering `version`, out for `age` ms, over 0.39.0. `host` is what the
 * Host says: whether it is switched on, and its answer to a claim; `asked` and `installed` are what it and the
 * plugin manager were asked for. Time stands still until `tick`, which also lets the page read its state.
 */
async function updating(t, { version = '0.40.0', age = 25 * HOUR, host = {}, update, access = true, bundle = {}, chosen, into, fresh = false } = {}) {
  if (!into) t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-12-28T12:00:00Z') });
  const env = into ?? { host: { on: true, last: null, tried: '', busy: [], claim: { ok: true }, version: '0.39.0', ...host }, asked: [], installed: [], has: '0.39.0' };
  const kept = into ? globalThis.window : null;
  const { exports, hooks } = await loadClient();
  // A copy that takes over does so in the same window.
  if (kept) globalThis.window = kept;
  // What Later or Skip left in this browser.
  if (chosen) globalThis.window.localStorage = { getItem: () => JSON.stringify({ v: 1, ...chosen }), setItem() {} };
  const publishedAt = age === null ? undefined : new Date(Date.now() - age).toISOString();
  const remote = {
    $on: () => () => {},
    pluginManager: {
      listBundles: async () => ({ ok: true, value: [{ name: '@kadaliao/dsh-bots', version: env.has, installed: true, enabled: true, update: 'registry', meta: { title: { en: 'Bots', zh: 'Bots' } }, ...bundle }] }),
      listVersions: async () => ({ ok: true, value: { status: 'listed', installed: env.has, registry: null, attempts: [], omitted: 0, versions: env.has === version ? [] : [{ version, publishedAt, tags: [], prerelease: false, bundle: true }] } }),
      updateBundle: async (name, to) => {
        env.installed.push(to);
        return update ? update(to) : ((env.has = to), { ok: true, value: { result: { application: 'applied' } } });
      },
    },
  };
  const { ctx, seen } = fakeContext({ services: { remote, remoteAccess: { whenAccess: (_, fn) => (access ? fn() : undefined) } } });
  const offs = [];
  ctx.effect = (fn) => void offs.push(fn());
  const posts = mockFetch();
  const rest = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const path = String(url).replace('/__dsh_bots/', '');
    const json = (value) => ({ ok: true, json: async () => value });
    const { on, last, tried, busy, claim } = env.host;
    if (path === 'state') return json({ ...STATE, bots: BOTS.map((b) => ({ ...b, status: 'idle' })), botsVersion: undefined, autoUpdate: { on, last, tried } });
    if (path === 'updates/auto') return json({ ok: true, on, last, tried, busy, version: env.host.version });
    if (path.startsWith('updates/auto/')) {
      env.asked.push([path.slice('updates/auto/'.length), JSON.parse(init.body)]);
      return json(path.endsWith('/start') ? await (typeof claim === 'function' ? claim() : claim) : { ok: true });
    }
    return rest(url, init);
  };
  exports.apply(ctx);
  const settle = async () => {
    for (let i = 0; i < 12; i += 1) await flush();
  };
  const panel = seen.slots.find((s) => s.options.name === 'main').component;
  env.settle = settle;
  env.posts = posts;
  env.phases = () => globalThis.window.__kadaliaoDshSelfUpdate.phases;
  env.tick = async (ms) => (t.mock.timers.tick(ms), settle());
  env.dispose = () => offs.splice(0).forEach((off) => off?.());
  env.render = async (n = 3) => {
    for (let i = 0; i < n; i += 1) {
      hooks.rewind();
      env.tree = panel({});
      await settle();
    }
    return env.tree;
  };
  /** The panel opens; what closes it again. */
  env.open = async () => {
    hooks.reset();
    await env.render();
    return async () => (hooks.runCleanups(), settle());
  };
  env.all = (attr) => findAll(env.tree, (n) => n.props[attr] !== undefined);
  env.notice = () => env.all('data-dsh-bots-auto-update').map((n) => collect(n).join('')).join('|');
  env.waits = () => env.all('data-dsh-bots-auto-update-waits').map((n) => collect(n).join('')).join('|');
  await settle();
  // Past the minute after the page opens.
  if (!fresh) await env.tick(MIN + 5000);
  return env;
}
const claimed = { from: '0.39.0', to: '0.40.0' };

test('#100: switched on, a version out for a day installs itself while nothing runs, and the Host hears how it went', async (t) => {
  const env = await updating(t, { fresh: true });
  await env.tick(30_000);
  assert.deepEqual(env.asked, [], 'the page has only just opened: the person may be on the way to Bots');
  await env.tick(35_000);
  assert.deepEqual(env.installed, ['0.40.0']);
  assert.deepEqual(env.asked, [['start', claimed], ['done', { to: '0.40.0', step: 'done', restart: false, reason: '' }]]);
  assert.deepEqual(env.phases(), {}, 'the panel says it from here, not the update bar for 15 seconds');
  env.dispose();
});

test('#100: nothing installs itself while it is off, too new, undated, tried, put off, skipped, not from npm or not allowed', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-12-28T12:00:00Z') });
  const cases = {
    off: { host: { on: false } },
    'a Host from before': { host: { on: undefined } },
    'out for less than a day': { age: 23 * HOUR },
    'no date': { age: null },
    tried: { host: { tried: '0.40.0' } },
    'put off': { chosen: { snoozed: '0.40.0', snoozedUntil: Date.now() + HOUR } },
    skipped: { chosen: { skipped: '0.40.0' } },
    'from Git': { bundle: { update: 'git' } },
    'a folder': { bundle: { update: undefined } },
    'switched off in Harness': { bundle: { enabled: false } },
    'no access': { access: false },
  };
  for (const [name, options] of Object.entries(cases)) {
    t.mock.timers.reset();
    const env = await updating(t, options);
    await env.tick(5 * MIN);
    assert.deepEqual([env.asked, env.installed], [[], []], name);
    env.dispose();
  }
});

test('#100: while something runs it waits, asks again a minute later at the earliest, and installs once that is over', async (t) => {
  const env = await updating(t, { host: { claim: { ok: false, why: 'busy', busy: [{ kind: 'tasks', n: 1 }] } } });
  assert.deepEqual([env.asked.length, env.installed], [1, []]);
  env.host.claim = { ok: true };
  await env.tick(30_000);
  assert.equal(env.asked.length, 1, 'the page read its state meanwhile; the Host is not asked each time');
  await env.tick(35_000);
  assert.deepEqual(env.asked.map(([what]) => what), ['start', 'start', 'done']);
  assert.deepEqual(env.installed, ['0.40.0']);
  env.dispose();
});

test('#100: not while the panel is open, nor right after; opened while the Host is asked, the claim is given back', async (t) => {
  let answer;
  const env = await updating(t, { host: { on: false, claim: () => new Promise((resolve) => { answer = resolve; }) } });
  let close = await env.open();
  env.host.on = true;
  await env.tick(5 * MIN);
  assert.deepEqual(env.asked, [], 'open');
  await close();
  await env.tick(30_000);
  assert.deepEqual(env.asked, [], 'the person may be back in a moment');
  await env.tick(35_000);
  assert.deepEqual(env.asked, [['start', claimed]]);
  close = await env.open();
  answer({ ok: true });
  await env.settle();
  assert.deepEqual(env.asked.at(-1), ['done', { to: '0.40.0', step: 'cancelled' }]);
  assert.deepEqual(env.installed, []);
  await close();
  env.dispose();
});

test('#100: a version that fails is not tried again by itself; the bar keeps its Try again', async (t) => {
  const env = await updating(t, { update: () => ({ ok: true, value: { result: { application: 'failed', error: { diagnostic: 'Progress: 1\nERR_PNPM_FETCH_404 not found' } }, restore: { application: 'applied' } } }) });
  assert.deepEqual(env.asked.at(-1), ['done', { to: '0.40.0', step: 'failed', restart: false, reason: 'ERR_PNPM_FETCH_404 not found' }]);
  env.host.tried = '0.40.0';
  env.host.last = { ...claimed, at: 1, step: 'failed', reason: 'ERR_PNPM_FETCH_404 not found' };
  await env.tick(10 * MIN);
  assert.equal(env.installed.length, 1);
  await env.open();
  assert.equal(env.phases()['@kadaliao/dsh-bots'].step, 'failed');
  assert.equal(env.notice(), '', 'the bar says it');
  const later = findAll(env.tree, (n) => n.props['data-kadaliao-update-action'] === 'later')[0];
  assert.ok(findAll(env.tree, (n) => n.props['data-kadaliao-update-action'] === 'update').length, 'Try again');
  later.props.onClick();
  await env.render();
  assert.deepEqual(env.asked.at(-1), ['dismiss', {}], 'closed there, it is not said a second time');
  env.dispose();
});

test('#100: a restart that is due stays on the sidebar entry', async (t) => {
  const env = await updating(t, { update: () => ({ ok: true, value: { result: { application: 'restart-required' } } }) });
  assert.deepEqual(env.asked.at(-1), ['done', { to: '0.40.0', step: 'done', restart: true, reason: '' }]);
  assert.equal(env.phases()['@kadaliao/dsh-bots'].restart, true);
  env.dispose();
});

test('#100: the copy of Bots replaced by its own update still says how it went, and the next one does not start over', async (t) => {
  let finish;
  const env = await updating(t, { update: () => new Promise((resolve) => { finish = resolve; }) });
  assert.deepEqual(env.installed, ['0.40.0']);
  env.dispose();
  env.has = '0.40.0';
  await updating(t, { into: env });
  finish({ ok: true, value: { result: { application: 'applied' } } });
  await env.settle();
  assert.deepEqual(env.asked, [['start', claimed], ['done', { to: '0.40.0', step: 'done', restart: false, reason: '' }]]);
  assert.deepEqual(env.phases(), {});
  await env.tick(5 * MIN);
  assert.equal(env.installed.length, 1);
  env.dispose();
});

test('#100: the panel says how the last one went until it is closed, and what a waiting version waits for', async (t) => {
  const env = await updating(t, { host: { on: true, tried: '0.39.0', last: { from: '0.38.0', to: '0.39.0', at: 5, step: 'done' }, busy: [{ kind: 'chats', n: 1 }, { kind: 'tasks', n: 2 }], claim: { ok: false } } });
  const close = await env.open();
  assert.equal(env.notice(), 'Bots updated itself: 0.38.0 → 0.39.0');
  assert.equal(env.waits(), '0.40.0 will install itself once nothing runs. Still running: conversations (1), tasks in progress or queued (2).');
  env.host.busy = [];
  await env.tick(5000);
  await env.render();
  assert.equal(env.waits(), '0.40.0 will install itself about a minute after you leave Bots.');
  env.host.version = '0.38.0';
  await env.tick(5000);
  await env.render();
  assert.match(env.waits(), /after DeepSeek Harness is restarted/);
  env.all('data-dsh-bots-auto-update-close')[0].props.onClick();
  await env.render();
  assert.equal(env.notice(), '');
  assert.deepEqual(env.asked.at(-1), ['dismiss', {}]);
  for (const [last, words] of [
    [{ step: 'done', restart: true }, /0\.38\.0 → 0\.39\.0\. Restart DeepSeek Harness/],
    [{ step: 'failed', reason: 'ERR_X' }, /could not update itself to 0\.39\.0 and is still 0\.38\.0\. It will not try this version again; .+ Reason: ERR_X$/],
    [{ step: 'unknown' }, /did not finish updating itself to 0\.39\.0 .+ yourself\.$/],
  ]) {
    env.host.last = { from: '0.38.0', to: '0.39.0', at: env.host.last.at + 1, ...last };
    await env.tick(5000);
    await env.render();
    assert.match(env.notice(), words);
  }
  await close();
  env.dispose();
  t.mock.timers.reset();

  const young = await updating(t, { age: 2 * HOUR });
  await young.open();
  assert.match(young.waits(), /^0\.40\.0 will install itself while nothing runs, once it has been out for 24 hours \(from .+\)\.$/);
  assert.equal(young.notice(), '');
  young.host.on = false;
  await young.tick(5000);
  await young.render();
  assert.equal(young.waits(), '', 'nothing about it while it is off');
  young.dispose();
});

test('#100: the switch is in Settings → General, saved with the rest; a Host from before has none', async () => {
  const old = await openView('data-dsh-bots-settings');
  assert.equal(findAll(old.tree, (n) => n.props['data-dsh-bots-setting'] === 'autoUpdate').length, 0);
  old.hooks.runCleanups();
  SETTINGS.updates = { auto: false };
  try {
    const v = await openView('data-dsh-bots-settings');
    const s = settingsOf(() => v.tree);
    assert.equal(s.field('autoUpdate')['aria-checked'], false);
    findAll(s.pane('general'), (n) => n.props['data-dsh-bots-setting'] === 'autoUpdate')[0].props.onClick();
    await v.rerender(1);
    assert.deepEqual(s.foot(), ['save', 'unsaved']);
    click(v.tree, 'data-dsh-bots-settings-save');
    await v.rerender();
    assert.deepEqual(v.posts.find((p) => p.path.endsWith('/settings')).body.patch.updates, { auto: true });
    v.hooks.runCleanups();
  } finally {
    delete SETTINGS.updates;
  }
});

test('the headcount switch is in Settings → General, saved with the rest; a Host from before has none', async () => {
  const old = await openView('data-dsh-bots-settings');
  assert.equal(findAll(old.tree, (n) => n.props['data-dsh-bots-setting'] === 'headcount').length, 0);
  old.hooks.runCleanups();
  SETTINGS.headcount = true;
  try {
    const v = await openView('data-dsh-bots-settings');
    const s = settingsOf(() => v.tree);
    assert.equal(s.field('headcount')['aria-checked'], true);
    findAll(s.pane('general'), (n) => n.props['data-dsh-bots-setting'] === 'headcount')[0].props.onClick();
    await v.rerender(1);
    assert.deepEqual(s.foot(), ['save', 'unsaved']);
    click(v.tree, 'data-dsh-bots-settings-save');
    await v.rerender(1);
    assert.equal(v.posts.find((p) => p.path.endsWith('/settings')).body.patch.headcount, false);
    v.hooks.runCleanups();
  } finally {
    delete SETTINGS.headcount;
  }
});

test('the words of updates that install themselves: English and Chinese, in the client and in locale/ (#100)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  const keys = Object.keys(en).filter((k) => /^(autoUpdate|setAutoUpdate|setUpdates|setPrivacy|setHeadcount)/.test(k));
  assert.ok(keys.length > 15);
  for (const k of keys) {
    assert.ok(en[k] && zh[k] && en[k] !== zh[k], k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});

// --- the office (#101) ---------------------------------------------------------------------------

const officeOf = (tree) => Object.fromEntries(findAll(tree, (n) => n.props['data-dsh-bots-office-bot']).map((n) => [n.props['data-dsh-bots-office-bot'], n]));
const officeAreas = (tree) => Object.fromEntries(Object.entries(officeOf(tree)).map(([id, n]) => [id, n.props['data-area']]));
const RUNNING = (more = {}) => ({ kind: 'tool', tool: 'bash', detail: 'npm test', startedAt: Date.now() - 9_000, stepAt: Date.now() - 4_000, steps: 2, ...more });

test('office: a bot is at its desk while it or a task of it runs, with what waits for you when something does, else at rest (#101)', async () => {
  const cases = [
    ['nothing to do', {}, 'rest', 'Bob: Idle'],
    ['not started since Harness was', { bots: [null, { status: 'offline' }] }, 'rest', 'Bob: Offline'],
    ['its own conversation runs', { bots: [null, { status: 'running', activity: RUNNING() }] }, 'desk', 'Bob: Running npm test'],
    ['its turn has just begun', { bots: [null, { status: 'running' }] }, 'desk', 'Bob: Working…'],
    ['a task of it runs', { state: { taskActivity: { tworking1: RUNNING({ botId: 'bot-b', title: 'Fix the login bug' }) } }, bots: [null, { status: 'offline' }] }, 'desk', 'Bob: Running npm test'],
    ['it asks something in its chat', { state: { asks: [{ ...DB_ASK, botId: 'bot-b', sessionId: 'sess-b' }] }, bots: [null, { status: 'running', activity: RUNNING() }] }, 'waiting', 'Bob: Asks you'],
    ['a task of it waits for an approval', { state: { asks: [{ ...DB_ASK, botId: 'bot-b', sessionId: 'ticket-tworking1', ticketId: 'tworking1', approval: { tool: 'bash' } }], attention: [{ ...TICKETS[3], asking: true, askingApproval: true }] } }, 'waiting', 'Bob: Needs your approval · Fix the login bug'],
    ['a task of it failed', { state: { attention: [TICKETS[0]] } }, 'waiting', 'Bob: Failed · Deploy the site'],
  ];
  for (const [what, patch, area, label] of cases) {
    await withLive(patch, async () => {
      const v = await openView('data-dsh-bots-office-entry');
      const bob = officeOf(v.tree)['bot-b'];
      assert.equal(bob.props['data-area'], area, what);
      const [button] = findAll(bob, (n) => n.props['data-dsh-bots-office-open'] === 'bot-b');
      assert.equal(button.type, 'button', 'reached with the keyboard');
      assert.equal(button.props['aria-label'], label, what);
      assert.equal(findAll(bob, (n) => n.props.className === 'dshb-office-bubble').length, area === 'rest' ? 0 : 1, what);
      // The others have nothing to do with it (Ada is at work all along).
      assert.deepEqual(officeAreas(v.tree), { 'bot-a': 'desk', 'bot-b': area, 'bot-c': 'rest' }, what);
      v.hooks.runCleanups();
    });
  }
});

test('office: a bot with several tasks shows once, with how many run; the bubble opens the one it tells of, the number its tasks (#101)', async () => {
  const taskActivity = {
    tworking1: RUNNING({ botId: 'bot-b', title: 'Fix the login bug', stepAt: Date.now() - 2_000 }),
    tqueued01: RUNNING({ botId: 'bot-b', title: 'Translate the docs', stepAt: Date.now() - 8_000 }),
  };
  await withLive({ state: { taskActivity } }, async () => {
    const v = await openView('data-dsh-bots-office-entry');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-office-bot'] === 'bot-b').length, 1);
    const [badge] = findAll(v.tree, (n) => n.props['data-dsh-bots-office-tasks']);
    assert.equal(badge.props['data-dsh-bots-office-tasks'], 2);
    assert.equal(badge.props['aria-label'], 'Bob: Tasks running: 2');
    assert.match(collect(findAll(v.tree, (n) => n.props['data-dsh-bots-office-task'] === 'tworking1')[0]).join(''), /^Running npm test· [23]s$/);
    badge.props.onClick();
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-tasks-bot'])[0].props.value, 'bot-b');
    v.hooks.runCleanups();
    const w = await openView('data-dsh-bots-office-entry');
    click(w.tree, 'data-dsh-bots-office-task', 'tworking1');
    await w.rerender();
    assert.equal(findAll(w.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tworking1').length, 1);
    w.hooks.runCleanups();
  });
  // One task is what the bubble says already.
  await withLive({ state: { taskActivity: { tworking1: taskActivity.tworking1 } } }, async () => {
    const v = await openView('data-dsh-bots-office-entry');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-office-tasks']).length, 0);
    v.hooks.runCleanups();
  });
});

test('office: a click on a bot opens its chat, or what it wants from you (#101)', async () => {
  const opened = async (patch, id) => {
    let out;
    await withLive(patch, async () => {
      const v = await openView('data-dsh-bots-office-entry');
      click(v.tree, 'data-dsh-bots-office-open', id);
      await v.rerender();
      assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-office']).length, 0, 'leaves the office');
      const [task] = findAll(v.tree, (n) => n.props['data-dsh-bots-ticket']);
      const [row] = findAll(v.tree, (n) => n.props['data-dsh-bots-row'] && n.props['data-active']);
      out = task ? `task ${task.props['data-dsh-bots-ticket']}` : `chat ${row?.props['data-dsh-bots-row']}${askCard(v.tree, 'ask-1') ? ' with its question' : ''}`;
      v.hooks.runCleanups();
    });
    return out;
  };
  assert.equal(await opened({}, 'bot-b'), 'chat bot-b');
  assert.equal(await opened({ bots: [null, { status: 'running', activity: RUNNING() }] }, 'bot-b'), 'chat bot-b');
  assert.equal(await opened({ state: { asks: [DB_ASK] } }, 'bot-a'), 'chat bot-a with its question');
  assert.equal(await opened({ state: { attention: ATTENTION } }, 'bot-c'), 'task tstalled1');
  // Of several, the question first; the bubble says how many there are.
  await withLive({ state: { attention: ATTENTION, asks: [{ ...DB_ASK, botId: 'bot-b', sessionId: 'ticket-tquestion', ticketId: 'tquestion' }] } }, async () => {
    const v = await openView('data-dsh-bots-office-entry');
    const [says] = findAll(v.tree, (n) => n.props['data-dsh-bots-office-says'] === 'bot-b');
    assert.equal(collect(says).join(' '), 'Asks you Which logo do you prefer? 2');
    says.props.onClick();
    await v.rerender();
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-ticket'] === 'tquestion').length, 1);
    v.hooks.runCleanups();
  });
});

test('office: a pause between two turns keeps a bot at its desk; it goes to rest once the pause lasts (#101)', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-12-28T12:00:00Z') });
  const at = async (v, status, ms) => {
    BOTS[1].status = status;
    t.mock.timers.tick(ms);
    await flush();
    await v.rerender();
    return officeAreas(v.tree)['bot-b'];
  };
  await withLive({ bots: [null, { status: 'running' }] }, async () => {
    const v = await openView('data-dsh-bots-office-entry');
    assert.equal(officeAreas(v.tree)['bot-b'], 'desk');
    assert.equal(await at(v, 'idle', 5_000), 'desk', 'it has only just stopped');
    assert.equal(findAll(officeOf(v.tree)['bot-b'], (n) => n.props.className === 'dshb-office-bubble').length, 0, 'and says no more that it works');
    assert.equal(await at(v, 'running', 5_000), 'desk');
    assert.equal(await at(v, 'idle', 5_000), 'desk', 'counted from when it last worked');
    assert.equal(await at(v, 'idle', 5_000), 'rest');
    assert.equal(await at(v, 'running', 5_000), 'desk', 'back to work at once');
    v.hooks.runCleanups();
  });
});

test('office: desks stand by team, the dispatcher at the front desk; everyone has a desk and a seat (#101)', async () => {
  const saved = STATE.teams;
  const crew = Array.from({ length: 12 }, (_, i) => ({ ...BOTS[2], id: `bot-${i}`, handle: `b${i}`, name: `Bot ${i}`, team: i < 7 ? 'opc' : 'dev' }));
  STATE.teams = [{ id: 'opc', name: { en: 'One-person company', zh: '一人公司' }, color: '#7c5cff' }, { id: 'dev', name: { en: 'Software squad', zh: '研发小队' }, color: '#0f766e' }, { id: 'none', name: { en: 'Nobody yet', zh: '空' }, custom: true, color: '#000000' }];
  const signs = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-office-area']).map((n) => [n.props['data-dsh-bots-office-area'], collect(n).join(' ')]);
  const spots = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-office-bot']).map((n) => n.props.style.transform);
  try {
    await withRoster([BOTS[0], ...crew], async () => {
      const v = await openView('data-dsh-bots-office-entry');
      assert.deepEqual(Object.fromEntries(signs(v)), { desk: 'Front desk', waiting: 'Waiting for you nothing right now', rest: 'Break area 12', 'team:opc': 'One-person company 7', 'team:dev': 'Software squad 5' });
      assert.match(collect(v.tree).join(' '), /1 working · 0 waiting for you · 12 resting/);
      assert.equal(new Set(spots(v)).size, 13, 'no two in one spot');
      v.hooks.runCleanups();
      // Eight wait, in more than one row: still nobody shares a spot.
      await withLive({ state: { attention: crew.slice(0, 8).map((b, i) => ticketRow(`tstuck${i}`, b.id, 'stalled', `Work ${i}`)) } }, async () => {
        const w = await openView('data-dsh-bots-office-entry');
        assert.equal(Object.values(officeAreas(w.tree)).filter((a) => a === 'waiting').length, 8);
        assert.equal(new Set(spots(w)).size, 13);
        w.hooks.runCleanups();
      });
    });
  } finally {
    if (saved === undefined) delete STATE.teams;
    else STATE.teams = saved;
  }
  // Without teams the bots share one room of desks.
  const v = await openView('data-dsh-bots-office-entry');
  assert.deepEqual(signs(v).map(([, words]) => words).sort(), ['Break area 2', 'Desks 2', 'Front desk', 'Waiting for you nothing right now']);
  v.hooks.runCleanups();
});

test('office: with the dispatcher alone it offers to hire a team (#101)', async () => {
  await withRoster([BOTS[0]], async () => {
    const v = await openView('data-dsh-bots-office-entry');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-office-scene']).length, 0);
    assert.match(collect(v.tree).join(' '), /No teammates here yet/);
    click(v.tree, 'data-dsh-bots-office-hire');
    await v.rerender();
    assert.ok(findAll(v.tree, (n) => n.props['data-dsh-bots-team-detail'] === 'opc').length > 0, 'the team templates');
    v.hooks.runCleanups();
  });
});

/** The page the office is on, `width` px wide. */
const officeWide = (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  globalThis.ResizeObserver = class {
    constructor(measure) { this.measure = measure; }
    observe(el) { this.measure([{ contentRect: { width: el.width } }]); }
    disconnect() {}
  };
  t.after(() => old ? Object.defineProperty(globalThis, 'ResizeObserver', old) : delete globalThis.ResizeObserver);
  return async (width) => {
    const v = await openView('data-dsh-bots-office-entry');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-office-scene']).length, 0, 'laid out once the width is known');
    findAll(v.tree, (n) => /dshb-office-sky/.test(n.props.className))[0].props.ref({ width });
    await v.rerender();
    return v;
  };
};
const officeScene = (tree) => findAll(tree, (n) => n.props['data-dsh-bots-office-scene'])[0].props.style;
const movedTo = (transform) => /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)/.exec(transform).slice(1).map(Number);
/** Where on the floor something stands that is seen at (x, y). */
const onFloor = ([x, y]) => [(y / 0.45 + x / 0.9) / 2, (y / 0.45 - x / 0.9) / 2];
const officeCrew = (n, per = 9) => Array.from({ length: n }, (_, i) => ({ ...BOTS[2], id: `bot-${i}`, handle: `b${i}`, name: `Bot ${i}`, status: 'idle', team: `t${Math.floor(i / per)}` }));
const withTeams = async (n, fn) => {
  const saved = STATE.teams;
  STATE.teams = Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: { en: `Team ${i}`, zh: `团队 ${i}` }, color: '#7c5cff' }));
  try {
    await fn();
  } finally {
    if (saved === undefined) delete STATE.teams;
    else STATE.teams = saved;
  }
};

test('office: whatever the page and the crew, nobody stands on anybody, and all of it fits the width (#110)', async (t) => {
  const open = officeWide(t);
  const heights = {};
  for (const n of [1, 5, 36]) {
    const crew = officeCrew(n);
    const doing = { rest: ['idle', []], desk: ['running', []], waiting: ['idle', crew.map((b, i) => ticketRow(`tstuck${i}`, b.id, 'stalled', `Work ${i}`))] };
    await withTeams(4, () => withRoster([BOTS[0], ...crew], async () => {
      for (const [area, [status, attention]] of Object.entries(doing)) {
        for (const b of crew) b.status = status;
        await withLive({ state: { attention } }, async () => {
          for (const width of [400, 640, 960, 1600]) {
            const what = `${n} bots, ${area}, ${width} px`;
            const v = await open(width);
            const bots = officeOf(v.tree);
            assert.deepEqual(new Set(crew.map((b) => bots[b.id].props['data-area'])), new Set([area]), what);
            const scene = officeScene(v.tree);
            assert.ok(scene.width <= width, `${what}: ${scene.width} wide`);
            heights[what] = scene.height;
            const [left, top] = ['left', 'top'].map((side) => findAll(v.tree, (x) => x.props.className === 'dshb-office-floor')[0].props.style[side]);
            const at = Object.values(bots).map((b) => movedTo(b.props.style.transform));
            for (const [x, y] of at) assert.ok(x + left > 20 && x + left < scene.width - 20 && y + top > 60 && y + top < scene.height, `${what}: one stands outside, at ${x},${y}`);
            // Seen from where you are, a figure is 46 px wide: beside each other they are clear, behind each other their heads are.
            at.forEach(([x, y], i) => at.slice(0, i).forEach(([a, b]) => assert.ok(Math.abs(x - a) >= 46 || Math.abs(y - b) >= 28, `${what}: ${x},${y} on ${a},${b}`)));
            v.hooks.runCleanups();
          }
        });
      }
    }));
  }
  assert.ok(heights['36 bots, rest, 400 px'] > heights['36 bots, rest, 1600 px'], 'a narrow page is longer instead');
});

test('office: a bot types at its desk, raises its hand for you, rests with a coffee, and sleeps while it is off (#110)', async () => {
  const cases = [
    ['desk', { bots: [null, { status: 'running', activity: RUNNING() }] }],
    ['waiting', { state: { asks: [{ ...DB_ASK, botId: 'bot-b', sessionId: 'sess-b' }] } }],
    ['rest', { bots: [null, { status: 'idle' }] }],
    ['sleep', { bots: [null, { status: 'offline' }] }],
    // A task of it runs in a session of its own: it is at work, whatever its chat is.
    ['desk', { state: { taskActivity: { tworking1: RUNNING({ botId: 'bot-b' }) } }, bots: [null, { status: 'offline' }] }],
  ];
  for (const [pose, patch] of cases) {
    await withLive(patch, async () => {
      const v = await openView('data-dsh-bots-office-entry');
      const bob = officeOf(v.tree)['bot-b'];
      const has = (cls) => findAll(bob, (n) => n.props.className === cls).length;
      assert.equal(bob.props['data-pose'], pose);
      assert.deepEqual([has('dshb-office-beam'), has('dshb-bot-cup'), has('dshb-bot-zz')], [pose === 'waiting', pose === 'rest', pose === 'sleep'].map(Number), pose);
      v.hooks.runCleanups();
      for (const p of ['desk', 'waiting', 'sleep', 'walk']) assert.ok(source.includes(`.dshb-office-bot[data-pose=${p}]`), `${p} has a look of its own`);
    });
  }
});

test('office: a picture shows in the window of the helmet, else the bot has a face of its own; without the sheet, avatars (#120)', async (t) => {
  const plain = { ...BOTS[2], id: 'bot-p', avatar: { kind: 'initials', color: '#16a34a' }, status: 'idle' };
  const drawn = (node) => findAll(node, (n) => n.props['data-art']).map((n) => n.props['data-art']);
  await withRoster([BOTS[0], { ...BOTS[1], status: 'idle' }, plain], async () => {
    const heads = async (what, wants) => {
      const v = await openView('data-dsh-bots-office-entry');
      for (const [id, head] of Object.entries(wants)) {
        const bot = officeOf(v.tree)[id];
        assert.deepEqual(drawn(bot).filter((n) => /head|eyes|shut/.test(n)), head, `${what}: ${id}`);
        assert.equal(bot.props.style['--bot'], id === 'bot-b' ? '#3b82f6' : '#16a34a', 'it wears its colour');
        const shown = findAll(bot, (n) => n.props.src === '/__dsh_bots/avatar/bot-b?v=1');
        assert.equal(shown.length, id === 'bot-b' ? 1 : 0, `${what}: ${id}`);
      }
      return v;
    };
    (await heads('idle', { 'bot-b': ['bot-pic-head'], 'bot-p': ['bot-type-head', 'bot-eyes'] })).hooks.runCleanups();
    plain.status = 'offline';
    (await heads('offline', { 'bot-p': ['bot-type-head', 'bot-shut'] })).hooks.runCleanups();
    // Nothing shows until the sheet that fits the appearance is there, both as a picture and as a mask.
    const sheets = [];
    for (const [name, value] of [['Image', class { constructor() { sheets.push(this); } }], ['document', { body: { hasAttribute: () => true } }]]) {
      const was = Object.getOwnPropertyDescriptor(globalThis, name);
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
      t.after(() => (was ? Object.defineProperty(globalThis, name, was) : delete globalThis[name]));
    }
    const opened = async (how) => {
      sheets.length = 0;
      const v = await openView('data-dsh-bots-office-entry');
      const hidden = async () => {
        await v.rerender();
        return findAll(v.tree, (n) => n.props['data-dsh-bots-office-scene'])[0].props['data-loading'] === true;
      };
      assert.deepEqual(sheets.map((x) => x.crossOrigin), [undefined, 'anonymous']);
      for (const x of sheets) assert.match(x.src, /^\/__dsh_bots\/office\/night\.webp\?v=[0-9a-f]{10}$/);
      assert.equal(await hidden(), true);
      sheets[0].onload();
      assert.equal(await hidden(), true, 'one of the two is not enough');
      sheets[1][how]();
      assert.equal(await hidden(), false);
      return v;
    };
    let v = await opened('onload');
    assert.ok(drawn(v.tree).length > 20);
    v.hooks.runCleanups();
    // It does not load, as right after an upgrade.
    v = await opened('onerror');
    assert.equal(findAll(v.tree, (n) => n.props['data-dsh-bots-office-scene'])[0].props['data-plain'], true, 'nothing is left of the furniture');
    for (const id of ['bot-b', 'bot-p']) {
      const bot = officeOf(v.tree)[id];
      assert.deepEqual([drawn(bot).length, findAll(bot, (n) => n.props['data-dsh-bots-avatar']).length], [0, 1], `${id} is still there to see and to click`);
    }
    v.hooks.runCleanups();
  });
});

test('office: who has work walks to it round the desks, and what stays put is not laid out anew (#110)', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-12-28T12:00:00Z') });
  const open = officeWide(t);
  const lead = { ...BOTS[0], status: 'idle' };
  const crew = officeCrew(12, 6);
  const polled = async (v) => {
    t.mock.timers.tick(5_000);
    await flush();
    await v.rerender();
  };
  const walks = {};
  const stand = (tree) => {
    for (const [id, bot] of Object.entries(officeOf(tree))) {
      const walk = (part) => (frames, timing) => {
        const a = { frames, timing, cancel() { a.cancelled = true; } };
        (walks[id] ??= []).push(a);
        return a;
      };
      bot.props.ref.current ??= { animate: walk() };
      findAll(bot, (n) => n.props.className === 'dshb-bot')[0].props.ref.current ??= { animate: walk() };
    }
  };
  const posed = (v) => Object.fromEntries(Object.entries(officeOf(v.tree)).map(([id, b]) => [id, b.props['data-pose']]));
  const signs = (v) => findAll(v.tree, (n) => n.props['data-dsh-bots-office-area']).map((n) => n.props.style.transform);
  await withTeams(2, () => withRoster([lead, ...crew], async () => {
    for (const width of [400, 960]) {
      for (const b of [lead, ...crew]) b.status = 'idle';
      const v = await open(width);
      stand(v.tree);
      const before = { signs: signs(v), at: Object.fromEntries(Object.entries(officeOf(v.tree)).map(([id, b]) => [id, movedTo(b.props.style.transform)])) };
      const desks = findAll(v.tree, (n) => n.props['data-piece'] === 'desk').map((n) => onFloor([n.props.style.left, n.props.style.top]));
      assert.equal(desks.length, 13);
      // One begins to wait for you, all others but one get work.
      for (const b of [lead, ...crew.slice(1, 11)]) b.status = 'running';
      await withLive({ state: { attention: [ticketRow('tstuck', 'bot-0', 'stalled', 'Work')] } }, async () => {
        await polled(v);
        assert.deepEqual(signs(v), before.signs, 'the areas stay where they are');
        const poses = posed(v);
        assert.equal(poses['bot-11'], 'rest');
        assert.equal(walks['bot-11'], undefined, 'who has nothing to do stays seated');
        for (const b of crew.slice(0, 11)) {
          assert.equal(poses[b.id], 'walk', b.id);
          const [{ frames, timing }] = walks[b.id];
          const way = frames.map((f) => movedTo(f.transform));
          assert.deepEqual(way[0], before.at[b.id], 'from its seat');
          assert.deepEqual(way.at(-1), movedTo(officeOf(v.tree)[b.id].props.style.transform), 'to its place');
          assert.ok(timing.duration <= 4200, 'and soon there');
          const floor = way.map(onFloor);
          for (let i = 1; i < floor.length; i += 1) {
            for (let k = 0; k <= 20; k += 1) {
              const [u, w] = [0, 1].map((n) => floor[i - 1][n] + ((floor[i][n] - floor[i - 1][n]) * k) / 20);
              for (const [du, dv] of desks) assert.ok(Math.abs(u - du) > 48 || Math.abs(w - dv) > 18, `${b.id} walks through a desk at ${width} px`);
            }
          }
        }
        // There, it sits down to work and says so.
        for (const list of Object.values(walks)) list[0].onfinish();
        await v.rerender();
        assert.deepEqual(Object.values(posed(v)), ['desk', 'waiting', ...Array(10).fill('desk'), 'rest']);
        assert.ok(Object.values(walks).flat().every((a) => a.cancelled), 'nothing of the walk is left');
      });
      v.hooks.runCleanups();
      for (const id of Object.keys(walks)) delete walks[id];
    }
    // With less motion asked for, they are simply there.
    for (const b of [lead, ...crew]) b.status = 'idle';
    const v = await open(960);
    stand(v.tree);
    window.matchMedia = () => ({ matches: true });
    crew[0].status = 'running';
    await polled(v);
    assert.equal(posed(v)['bot-0'], 'desk');
    assert.deepEqual(walks, {});
    v.hooks.runCleanups();
  }));
  assert.match(source, /@media \(prefers-reduced-motion:reduce\)\{\.dshb-office,\.dshb-office \*\{animation:none!important/);
});

test('the words of the office: English and Chinese, in the client and in locale/ (#101)', async () => {
  const { exports } = await loadClient();
  const { ctx, seen } = fakeContext();
  exports.apply(ctx);
  const { en, zh } = seen.locale.dict;
  const files = Object.fromEntries(['en', 'zh'].map((l) => [l, JSON.parse(readFileSync(join(root, 'locale', `${l}.json`), 'utf8'))]));
  const keys = Object.keys(en).filter((k) => /^office/.test(k));
  assert.equal(keys.length, 12);
  for (const k of keys) {
    assert.ok(zh[k] && en[k] !== zh[k], k);
    assert.deepEqual(zh[k].match(/\{\w+\}/g), en[k].match(/\{\w+\}/g), k);
    assert.equal(files.en[k], en[k], `locale/en.json ${k}`);
    assert.equal(files.zh[k], zh[k], `locale/zh.json ${k}`);
  }
});
