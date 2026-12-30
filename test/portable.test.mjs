import test from 'node:test';
import assert from 'node:assert/strict';
import { handlesFor, packBots, readPack, renameMentions, withoutSecrets } from '../lib/portable.mjs';

const KEY = `sk-${'a1B2'.repeat(8)}`;

test('words leave without keys: known shapes and the values of apps, nothing else', () => {
  assert.deepEqual(withoutSecrets(`Use ${KEY}, please.`), ['Use <removed>, please.', 1]);
  assert.deepEqual(withoutSecrets('The code is hunter2hunter2 today', ['hunter2hunter2']), ['The code is <removed> today', 1]);
  const plain = 'Key: be brief.\nToken budget: 200 words. Password resets go to @desk.';
  assert.deepEqual(withoutSecrets(plain), [plain, 0]);
  assert.deepEqual(withoutSecrets('a -----BEGIN PRIVATE KEY-----\nxyz\n-----END PRIVATE KEY----- b'), ['a <removed> b', 1]);
});

test('what gives access or belongs to this computer is not in the file', () => {
  const bot = { id: 'b1', name: 'Ada', handle: 'ada', role: 'bot', bio: '', persona: `Key ${KEY}`, avatar: { kind: 'initials', color: '#112233' }, tools: { deny: ['x'], routerAllow: ['y'] }, model: { provider: 'p', model: 'm' }, sessionId: 'session-1', autoApprove: true, approvalRules: [{ id: 'r', what: 'rm' }], connections: [{ app: 'app-1' }] };
  const { file, removed } = packBots({ bots: [{ bot, apps: [{ name: 'Mail', template: 'mail', values: { token: 'abc' } }] }] });
  assert.equal(removed, 1);
  assert.doesNotMatch(JSON.stringify(file), /session-1|autoApprove|approvalRules|app-1|abc|routerAllow|sk-/);
  assert.deepEqual(file.bots[0].apps, [{ name: 'Mail', template: 'mail' }]);
  assert.equal(readPack(JSON.stringify(file)).bots[0].name, 'Ada');
});

test('a file is read with care: what is not one says so, what is odd in it is dropped', () => {
  for (const [raw, why] of [['nope', /not JSON/], [{}, /not a file of bots/], [{ format: 'dsh-bots', version: 9, bots: [{}] }, /newer version/], [{ format: 'dsh-bots', version: 1, bots: [] }, /no bots/]]) assert.throws(() => readPack(raw), why);
  const [b] = readPack({ format: 'dsh-bots', version: 1, bots: [{ name: 'X', handle: 'No Good', id: 'bot-1', role: 'primary', autoApprove: true, approvalRules: [1], team: 'ghost', lead: true, avatar: { picture: 'http://x/y.png' }, skills: [{ name: 'S', kind: 'import', origin: '/etc' }, { name: 'T', kind: 'own', content: 'hi', origin: '/etc', dir: '/etc', linked: true }] }] }).bots;
  assert.deepEqual([b.handle, b.team, b.picture, b.skills.length, b.skills[0].origin], ['', undefined, undefined, 1, '']);
  for (const k of ['id', 'role', 'autoApprove', 'approvalRules']) assert.equal(k in b, false);
});

test('models for tasks (#131) go along without keys in their notes, and are read with care', () => {
  const bot = { id: 'b1', name: 'Ada', handle: 'ada', role: 'bot', model: null, taskModels: [{ provider: 'p', model: 'm', when: `Quick things, ${KEY}` }] };
  const { file, removed } = packBots({ bots: [{ bot }] });
  assert.deepEqual([file.bots[0].taskModels, removed], [[{ provider: 'p', model: 'm', when: 'Quick things, <removed>' }], 1]);
  assert.deepEqual(readPack(file).bots[0].taskModels, file.bots[0].taskModels);
  const odd = Array.from({ length: 20 }, (_, i) => ({ provider: 'p', model: `m${i}`, when: `a\n${'x'.repeat(300)}`, extra: 1 }));
  const [b] = readPack({ format: 'dsh-bots', version: 1, bots: [{ name: 'X', taskModels: [null, { provider: 'claude-code', model: 'opus' }, ...odd] }] }).bots;
  assert.deepEqual([b.taskModels.length, b.taskModels[0].when.length, Object.keys(b.taskModels[0])], [8, 200, ['provider', 'model', 'when']]);
  assert.match(b.taskModels[0].when, /^a x/);
  assert.equal('taskModels' in packBots({ bots: [{ bot: { ...bot, taskModels: undefined } }] }).file.bots[0], false);
});

test('a taken handle gets a number, and mentions follow it', () => {
  assert.deepEqual(handlesFor([{ handle: 'ada' }, { handle: 'ada' }, { handle: 'bo' }, { handle: '', name: 'Cy' }], ['ada'], (n) => n.toLowerCase()), ['ada-2', 'ada-3', 'bo', 'cy']);
  assert.equal(renameMentions('Ask @ada, not @adam or me@ada.dev. @ada!', new Map([['ada', 'ada-2']])), 'Ask @ada-2, not @adam or me@ada.dev. @ada-2!');
});
