import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { applyOps, cleanDay, createMemory, expired, looksSecret, memoryText, normalizeOps, parseJsonReply, reflectionPrompt, dreamBotPrompt, dreamSquadPrompt, dreamTeamPrompt, clip, languageOf, squadOf, squadScope, SQUAD_CAP, KEEP_HISTORY } from '../lib/memory.mjs';
import { createStore } from '../lib/store.mjs';
import { commandsProblem, createSettings, normalizePrice, normalizeSettings, priceWindowsProblem } from '../lib/settings.mjs';
import { compactPrices, costOf, priceOf } from '../lib/prices.mjs';
import { rangeOf, report, ticketUsage, todayByBot, usageRow, promptTokens } from '../lib/usage.mjs';
import { createTopics, rotationReason } from '../lib/topics.mjs';
import { codexCredential, createCodexSync, detectLogins, discoverModels, keyRefFor, profileFor, readCodexAuth, routeFor } from '../lib/models.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'bots-mem-'));

// --- memory ------------------------------------------------------------------------------------

test('model edits are normalized and odd ones dropped', () => {
  const ops = normalizeOps([{ op: 'add', text: '  likes   tea ', kind: 'preference' }, { op: 'update', id: 'n-1', text: 'x' }, { op: 'delete', id: 'n-2' }, { op: 'merge', ids: ['a', 'b'], text: 'ab' }, { op: 'add', text: '' }, 'junk', { op: 'nope' }]);
  assert.deepEqual(ops, [{ op: 'add', text: 'likes tea', kind: 'preference' }, { op: 'update', id: 'n-1', text: 'x' }, { op: 'remove', id: 'n-2' }, { op: 'merge', ids: ['a', 'b'], text: 'ab' }]);
});

test('applyOps adds, dedupes, updates, merges, and protects pinned notes from machine edits', () => {
  const base = [
    { id: 'n-1', text: 'The user is Kada.', kind: 'person', source: 'user', at: 1, updated: 1, pinned: true },
    { id: 'n-2', text: 'Reports go out on Mondays.', kind: 'fact', source: 'auto', at: 2, updated: 2 },
    { id: 'n-3', text: 'Weekly reports: Monday', kind: 'fact', source: 'auto', at: 3, updated: 3 },
  ];
  const r = applyOps(base, normalizeOps([{ op: 'add', text: 'the user is kada' }, { op: 'remove', id: 'n-1' }, { op: 'merge', ids: ['n-2', 'n-3'], text: 'Weekly reports go out on Mondays.' }, { op: 'add', text: 'Prefers 中文 replies.', kind: 'preference' }]), { source: 'auto', now: 10 });
  assert.equal(r.notes.length, 3);
  assert.ok(r.notes.some((n) => n.id === 'n-1'), 'pinned note survives an auto remove');
  assert.equal(r.notes.find((n) => n.id === 'n-2').text, 'Weekly reports go out on Mondays.');
  assert.ok(!r.notes.some((n) => n.id === 'n-3'));
  assert.equal(r.added, 1);
  assert.equal(r.touched[0], 'n-1', 'the duplicate refreshed the existing note');
  // Only the user changes a pinned note; the bot's own tool leaves it alone.
  const byBot = applyOps(r.notes, [{ op: 'update', id: 'n-1', text: 'The user is someone else.' }], { source: 'tool' });
  assert.equal(byBot.notes.find((n) => n.id === 'n-1').text, 'The user is Kada.');
  const u = applyOps(r.notes, [{ op: 'update', id: 'n-1', text: 'The user is Kada Liao.' }], { source: 'user' });
  assert.equal(u.notes.find((n) => n.id === 'n-1').text, 'The user is Kada Liao.');
});

test('secrets never become notes, and the cap drops the oldest machine notes first', () => {
  assert.ok(looksSecret('key sk-abcdefghijklmnopqrstuvwx'));
  assert.ok(!looksSecret('The API lives at api.example.com'));
  const r = applyOps([], [{ op: 'add', text: 'token ghp_abcdefghijklmnopqrstuvwxyz123456' }]);
  assert.equal(r.notes.length, 0);
  const many = Array.from({ length: 5 }, (_, i) => ({ id: `n-${i}`, text: `note ${i}`, kind: 'fact', source: i === 0 ? 'user' : 'auto', at: i, updated: i }));
  const capped = applyOps(many, [{ op: 'add', text: 'newest' }], { cap: 4, now: 100 });
  assert.equal(capped.notes.length, 4);
  assert.ok(capped.notes.some((n) => n.id === 'n-0'), 'the user note outlives older machine notes');
  assert.ok(!capped.notes.some((n) => n.id === 'n-1'));
});

test('0.16: a note may have a last day; past it, it is not read and pruning removes it (a pinned one stays)', () => {
  assert.equal(cleanDay(' 2026-11-28 '), '2026-11-28');
  assert.equal(cleanDay('11/28'), '');
  assert.deepEqual(normalizeOps([{ op: 'add', text: 'Event on 11/28', until: '2026-11-28' }, { op: 'add', text: 'bad day', until: 'tomorrow' }, { op: 'update', id: 't-1', text: 'x', until: null }]), [
    { op: 'add', text: 'Event on 11/28', until: '2026-11-28' },
    { op: 'add', text: 'bad day' },
    { op: 'update', id: 't-1', text: 'x', until: '' },
  ]);
  let r = applyOps([], [{ op: 'add', text: 'Quote due', until: '2026-11-20' }], { prefix: 't' });
  assert.equal(r.notes[0].until, '2026-11-20');
  r = applyOps(r.notes, [{ op: 'update', id: r.notes[0].id, text: 'Quote due, signed', until: '' }], { prefix: 't' });
  assert.equal(r.notes[0].until, undefined);
  assert.equal(expired({ until: '2026-11-20' }, '2026-11-21'), true);
  assert.equal(expired({ until: '2026-11-20' }, '2026-11-20'), false, 'its last day still counts');
  assert.equal(expired({ until: '2026-11-20', pinned: true }, '2026-12-01'), false);
  const m = createMemory(tmp());
  m.put('team', { text: 'Quote due on 11/20.', until: '2026-11-20' });
  m.put('team', { text: 'Event on 11/28.', until: '2026-11-28' });
  m.put('team', { text: 'Pinned with a day.', until: '2026-11-01', pinned: true });
  m.put('team', { text: 'The founder lives in Beijing.' });
  const now = Date.parse('2026-11-21T12:00:00Z');
  const text = m.promptFor({ id: 'b1', name: 'A', handle: 'a' }, { now });
  assert.match(text, /Event on 11\/28\. \(until 2026-11-28\)/);
  assert.doesNotMatch(text, /Quote due/);
  assert.match(text, /Pinned with a day/);
  assert.match(text, /gets `until`, its last day \(YYYY-MM-DD\)/);
  assert.equal(m.prune('2026-11-21'), 1);
  assert.deepEqual(m.notes('team').map((n) => n.text).sort(), ['Event on 11/28.', 'Pinned with a day.', 'The founder lives in Beijing.'].sort());
  // The panel sets and clears a day.
  const ev = m.notes('team').find((n) => n.text === 'Event on 11/28.');
  assert.equal(m.put('team', { id: ev.id, until: '' }).until, undefined);
  assert.equal(m.put('team', { id: ev.id, until: '2026-11-29' }).until, '2026-11-29');
});

test('0.16: a project keeps notes of its own, read by its tasks, searched and dropped with it', () => {
  const dir = tmp();
  const m = createMemory(dir);
  const pid = 'pjabc12345';
  m.edit(pid, [{ op: 'add', text: 'Venue is the Yinmo bookstore.', kind: 'project' }], { source: 'auto' });
  m.put('team', { text: 'The founder lives in Beijing.' });
  const [note] = m.notes(pid);
  assert.match(note.id, /^p-/);
  assert.deepEqual(m.projectIds(), [pid]);
  const bot = { id: 'b1', name: 'A', handle: 'a' };
  const inProject = m.promptFor(bot, { project: { id: pid, key: 'EVT', name: 'Family day' } });
  assert.match(inProject, /### Project memory: EVT · Family day \(every task of this project reads it\)\n- \[p-[^\]]+\] Venue is the Yinmo bookstore\./);
  assert.match(inProject, /what concerns one project only goes in "project" \(here: EVT\)/);
  assert.doesNotMatch(m.promptFor(bot), /Project memory|Yinmo/, 'a conversation of no project reads none');
  assert.deepEqual(m.search('yinmo').notes, [], 'only the projects asked for');
  assert.deepEqual(m.search('yinmo', { projects: [pid] }).notes.map((n) => [n.scope, n.project]), [['project', pid]]);
  // Kept on disk, read back by the next process; a project id never reads as a bot's.
  const again = createMemory(dir);
  assert.equal(again.notes(pid)[0].text, 'Venue is the Yinmo bookstore.');
  assert.deepEqual(again.notes('b1'), []);
  again.dropProject(pid);
  assert.deepEqual(createMemory(dir).notes(pid), []);
});

test('squad notes follow current roster membership across two teams, a transfer and a promotion', () => {
  const dir = tmp();
  const roster = createStore(dir);
  const m = createMemory(join(dir, 'memory'));
  const atlas = roster.save({ name: 'Atlas', role: 'primary' });
  const builder = roster.save({ name: 'Builder', team: 'dev', lead: true });
  const tester = roster.save({ name: 'Tester', team: 'dev' });
  const quill = roster.save({ name: 'Quill', team: 'content' });
  const solo = roster.save({ name: 'Solo' });
  const project = { id: 'pjabc12345', key: 'WEB', name: 'Website' };
  const devRule = 'Review rule: get two approvals.';
  const contentRule = 'Review rule: check every quotation.';
  m.put(squadScope('dev'), { text: devRule });
  m.edit(squadScope('content'), [{ op: 'add', text: contentRule }]);
  m.put('team', { text: 'Use English for invoices.' });
  m.put(project.id, { text: 'Website copy uses US spelling.' });

  for (const bot of [builder, tester, quill, atlas, solo]) {
    const text = m.promptFor(bot, { project });
    const id = squadOf(bot);
    assert.equal(text.includes(devRule), bot.team === 'dev');
    assert.equal(text.includes(contentRule), bot.team === 'content');
    assert.equal(text.includes('"squad"'), Boolean(bot.team));
    assert.ok(text.includes('Use English for invoices.'));
    assert.ok(text.includes('Website copy uses US spelling.'));
    const hits = m.search('review rule', { bot: bot.id, squad: id }).notes;
    assert.deepEqual(hits.map((n) => [n.scope, n.squad, n.text]), id ? [['squad', id, id === 'dev' ? devRule : contentRule]] : []);
  }
  assert.deepEqual(m.search('review rule', { bot: builder.id }).notes, []);
  assert.equal(squadOf(null), '');
  assert.equal(squadOf({ team: 'Bad ID' }), '');
  const moved = roster.save({ id: tester.id, team: 'content' });
  assert.ok(m.promptFor(moved).includes(contentRule));
  assert.ok(!m.promptFor(moved).includes(devRule));
  roster.setPrimary(moved.id);
  const dispatcher = roster.primary();
  assert.equal(dispatcher.team, 'content');
  assert.equal(squadOf(dispatcher), '');
  assert.doesNotMatch(m.promptFor(dispatcher), /Squad memory|Review rule|"squad"/);
});

test('squad storage round-trips alongside legacy bot, global and project notes with colliding ids', () => {
  const dir = tmp();
  const file = join(dir, 'notes.json');
  const project = 'pjabc12345';
  const note = (id, text) => ({ id, text, kind: 'fact', source: 'user', at: 1, updated: 1 });
  const legacy = { bots: { dev: [note('n-1', 'My note')] }, team: [note('t-1', 'Global note')], projects: { [project]: [note('p-1', 'Project note')] } };
  writeFileSync(file, JSON.stringify(legacy));
  const m = createMemory(dir);
  assert.deepEqual(m.notes(squadScope('dev')), []);
  assert.equal(squadScope('team'), 'squad:team');
  for (const id of ['dev', 'team', project]) assert.match(m.put(squadScope(id), { text: `Convention for ${id}` }).id, /^s-/);
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(raw, { ...legacy, squads: Object.fromEntries(['dev', 'team', project].map((id) => [id, m.notes(squadScope(id))])) });
  const again = createMemory(dir);
  const [devNote] = again.notes(squadScope('dev'));
  assert.equal(again.remove(squadScope('team'), devNote.id), false);
  again.edit(squadScope('dev'), [{ op: 'update', id: devNote.id, text: 'Updated convention' }]);
  assert.equal(m.notes(squadScope('dev'))[0].text, 'Updated convention');
  again.dropSquad('dev');
  assert.deepEqual(m.notes(squadScope('dev')), []);
  assert.deepEqual(m.notes('dev'), legacy.bots.dev);
  assert.deepEqual(m.notes('team'), legacy.team);
  assert.deepEqual(m.notes(project), legacy.projects[project]);
  const [projectSquadNote] = m.notes(squadScope(project));
  assert.ok(m.remove(squadScope(project), projectSquadNote.id));
  assert.deepEqual(createMemory(dir).notes(squadScope(project)), []);
  assert.equal(m.notes(squadScope('team'))[0].text, 'Convention for team');
});

test('squad note limits and prompt budgets apply to each team independently', () => {
  const m = createMemory(tmp());
  const dev = squadScope('dev');
  const pinned = m.put(dev, { text: 'Pinned release checklist', pinned: true });
  const contentNote = m.put(squadScope('content'), { text: 'Proofread captions.' });
  // edit() accepts up to 60 operations per call.
  const batch = Array.from({ length: SQUAD_CAP }, (_, i) => ({ op: 'add', text: `Review rule ${i} ${'step '.repeat(60)}` }));
  for (let i = 0; i < batch.length; i += 60) m.edit(dev, batch.slice(i, i + 60));
  assert.equal(m.notes(dev).length, SQUAD_CAP);
  assert.ok(m.notes(dev).every((n) => n.id.startsWith('s-')));
  assert.deepEqual(m.notes(squadScope('content')), [contentNote]);
  const text = m.promptFor({ id: 'tester', team: 'dev' });
  assert.match(text, /### Squad memory: dev .*\(newest \d+ of \d+\)/);
  assert.ok(text.includes(pinned.text));
  assert.ok(!text.includes(contentNote.text));
  assert.equal(m.search('review rule', { squad: 'dev', limit: SQUAD_CAP }).notes.length, SQUAD_CAP - 1);
});

test('squad expiry and pinning apply in prompts and the daily prune', () => {
  const m = createMemory(tmp());
  const today = '2026-12-09';
  const opts = { now: Date.parse(`${today}T12:00:00Z`) };
  for (const scope of [squadScope('dev'), squadScope('content'), 'team']) {
    m.put(scope, { text: `Old deadline for ${scope}`, until: '2026-12-08' });
  }
  m.put(squadScope('dev'), { text: 'Pinned deadline', until: '2026-12-08', pinned: true });
  m.put(squadScope('dev'), { text: 'Due today', until: today });
  const text = m.promptFor({ id: 'tester', team: 'dev' }, opts);
  assert.match(text, /Pinned deadline/);
  assert.match(text, /Due today/);
  assert.doesNotMatch(text, /Old deadline/);
  assert.equal(m.prune(today), 3);
  assert.deepEqual(m.notes(squadScope('content')), []);
  assert.deepEqual(m.notes(squadScope('dev')).map((n) => n.text), ['Pinned deadline', 'Due today']);
});

test('0.16: the memory passes keep status, deliveries and the roster out, file project notes there, and give dates a last day', () => {
  const bot = { name: 'Forge', handle: 'forge' };
  const project = { key: 'EVT', name: 'Family day', notes: [{ id: 'p-1', text: 'Venue booked.', until: '2026-11-28' }] };
  const r = reflectionPrompt({ bot, notes: [], team: [], transcript: '[user] hi', trigger: 'a task', project, today: '2026-11-19' });
  assert.match(r.system, /"project": \[<edits to the project notes>\]/);
  assert.match(r.system, /Never note the state of work \(started, done, delivered, waiting, blocked\), where a deliverable or file is, or who is on the team/);
  assert.match(r.system, /What concerns project EVT \(Family day\) only — its decisions, conventions, contacts, links, dates — goes in the project notes\./);
  assert.match(r.system, /gets "until": the last day it matters \(YYYY-MM-DD\); after that it is forgotten\. Today is 2026-11-19\./);
  assert.match(r.user, /# Notes of project EVT \(Family day\)\n\[p-1\] Venue booked\. \(until 2026-11-28\)/);
  const none = reflectionPrompt({ bot, notes: [], team: [], transcript: '[user] hi', trigger: 'a task' });
  assert.doesNotMatch(none.system, /"project"/);
  assert.match(none.system, /Nothing that concerns one piece of work only goes in the team notes\./);
  const d = dreamTeamPrompt({ bots: [], team: [{ id: 't-1', text: 'Venue is the bookstore.' }], journal: [], date: '2026-11-19', projects: [project], today: '2026-11-19' });
  assert.match(d.system, /A team note about one of the projects below only moves there: remove it from the team notes and add it to that project\./);
  assert.match(d.system, /"projects": \{"<KEY>": \[<edits>\]\}/);
  assert.match(d.user, /# Projects\n## EVT · Family day\n\[p-1\] Venue booked\./);
  assert.match(dreamBotPrompt({ bot, notes: [], journal: [], today: '2026-11-19' }).system, /Drop notes that only say: the state of work/);
  assert.match(r.system, /it keeps its "until" unless you give a new one, or "until": null when it no longer has a last day/);
});

test('squad reflection and consolidation keep working agreements in the squad output', () => {
  const dev = { id: 'dev', name: 'Software squad', notes: [{ id: 's-dev', text: 'Pair on releases.', pinned: true }] };
  const content = { id: 'content', name: 'Content studio', notes: [{ id: 's-copy', text: 'Use sentence case.' }] };
  const date = '2026-12-08';
  const today = '2026-12-09';
  const at = Date.parse('2026-12-08T00:30:00Z');
  const task = { bot: { name: 'Builder', handle: 'builder', team: dev.id }, notes: [], team: [], transcript: 'Checked the release.', trigger: 'task', today };
  const project = { key: 'WEB', name: 'Website', notes: [] };
  const reflection = reflectionPrompt({ ...task, squad: dev, project });
  assert.match(reflection.system, /"squad": \[<edits to the squad notes>\]/);
  assert.match(reflection.system, /"project": \[<edits to the project notes>\]/);
  assert.match(reflection.system, /Keep squad-only conventions out of the summary, the shared team notes and the project notes/);
  assert.match(reflection.user, /# Notes of squad dev \(Software squad\)\n\[s-dev\] \(pinned\) Pair on releases\./);
  assert.doesNotMatch(reflectionPrompt(task).system, /"squad"/);

  for (const [squad, other] of [[dev, content], [content, dev]]) {
    const journal = [{ at, summary: `Work by ${squad.name}` }];
    const prompt = dreamSquadPrompt({ squad, journal, date, tz: 480, today, language: 'zh' });
    assert.match(prompt.system, /Answer with one JSON object and nothing else: \{"notes": \[<edits>\]\}/);
    assert.doesNotMatch(prompt.system, /"digest"|"team"|"projects"|"summary"/);
    assert.ok(prompt.system.includes(date));
    assert.ok(prompt.system.includes(`Today is ${today}`));
    assert.match(prompt.system, /pinned notes unchanged/);
    assert.match(prompt.system, /another language is rewritten in Simplified Chinese/);
    assert.ok(prompt.user.includes(squad.notes[0].text));
    assert.ok(prompt.user.includes(`12-08 08:30 Work by ${squad.name}`));
    assert.ok(!prompt.user.includes(other.name));
    assert.ok(!prompt.user.includes(other.notes[0].text));
  }
  const global = dreamTeamPrompt({ bots: [task.bot], team: [], projects: [project], journal: [], date });
  assert.match(global.system, /Keep squad-only conventions out of the digest, shared team notes and project notes/);
  assert.doesNotMatch(global.system, /"squad"/);
});

test('JSON replies are found inside fences and prose', () => {
  assert.deepEqual(parseJsonReply('Sure:\n```json\n{"summary":"ok","notes":[]}\n```'), { summary: 'ok', notes: [] });
  assert.deepEqual(parseJsonReply('{"a":"brace } in string","b":1} trailing'), { a: 'brace } in string', b: 1 });
  assert.equal(parseJsonReply('no json here'), null);
});

test('the memory store keeps bot and team notes, a journal, digests and finds them', () => {
  const dir = tmp();
  const m = createMemory(dir);
  m.edit('bot-a', [{ op: 'add', text: 'Kada prefers short answers.', kind: 'preference' }], { source: 'auto' });
  m.edit('team', [{ op: 'add', text: 'The company is called Acme.' }]);
  const pinned = m.put('bot-a', { text: 'Never email customers on weekends.', pinned: true });
  assert.equal(pinned.pinned, true);
  assert.throws(() => m.put('team', { text: 'password is sk-ant-abcdefghijklmnop' }), /secret/);
  m.addJournal({ bot: 'bot-a', task: 't1', title: 'Write the launch post', summary: 'Wrote the Acme launch post (800 words), saved to posts/launch.md.' });
  m.addDigest({ date: '2026-11-16', text: 'Shipped the launch post.' });
  const again = createMemory(dir);
  assert.equal(again.notes('bot-a').length, 2);
  assert.equal(again.notes('team').length, 1);
  const found = again.search('acme', { bot: 'bot-a' });
  assert.equal(found.notes.length, 1);
  assert.equal(found.journal.length, 1);
  const text = again.promptFor({ id: 'bot-a', name: 'A', handle: 'a' });
  assert.match(text, /### What you remember/);
  assert.match(text, /\[n-[a-z0-9]+\] Never email customers on weekends\./);
  assert.match(text, /### Team memory/);
  assert.match(text, /Wrote the Acme launch post/);
  assert.match(text, /Latest team digest \(2026-11-16\)/);
  assert.ok(again.remove('bot-a', pinned.id));
  again.dropBot('bot-a');
  assert.equal(again.notes('bot-a').length, 0);
});

test('memory text stays within budget and says how many notes are hidden', () => {
  const notes = Array.from({ length: 200 }, (_, i) => ({ id: `n-${i}`, text: `note number ${i} `.repeat(4), updated: i }));
  const text = memoryText({ bot: {}, notes, team: [], journal: [], digest: null });
  for (const tool of ['bots_memory_save', 'bots_memory_forget', 'bots_memory_search']) assert.ok(text.includes(`\`${tool}\``), tool);
  assert.match(text, /newest \d+ of 200; bots_memory_search finds the rest/);
  assert.ok(text.length < 9000);
});

test('prompts carry the notes, the transcript and the expected JSON shape', () => {
  const p = reflectionPrompt({ bot: { name: 'Ada', handle: 'ada', bio: 'writer' }, notes: [{ id: 'n-1', text: 'x' }], team: [], transcript: '[user] hi', trigger: 'a message from the user' });
  assert.match(p.system, /"summary"/);
  assert.match(p.user, /\[n-1\] x/);
  assert.match(p.user, /\[user\] hi/);
  const d = dreamTeamPrompt({ bots: [{ id: 'b1', handle: 'ada', name: 'Ada' }], team: [], journal: [{ at: 0, bot: 'b1', summary: 'did a thing' }], date: '2026-11-16' });
  assert.match(d.user, /@ada: did a thing/);
  assert.equal(clip('x'.repeat(100), 50).length < 120, true);
});

test('the user\'s language is told from what they wrote', () => {
  assert.equal(languageOf(['帮我把 landing page 改一下']), 'zh');
  assert.equal(languageOf(['用 Stripe 收款，年价 $33']), 'zh');
  assert.equal(languageOf(['Fix the pricing on the landing page']), 'en');
  assert.equal(languageOf(['Email 张三 about the launch']), 'en');
  // Code, links and handles don't count; too little is no answer.
  assert.equal(languageOf(['@forge `npm run build` https://example.com/some/long/path ok']), '');
  assert.equal(languageOf([]), '');
  assert.equal(languageOf(['Ship it', '好的', 'Send the invite emails today']), 'en');
});

test('memory prompts name the language to write in (an English team stays English)', () => {
  const bot = { name: 'Ada', handle: 'ada' };
  const journal = [{ at: 0, bot: 'b1', summary: 'Wrote the launch post.' }];
  const team = dreamTeamPrompt({ bots: [{ id: 'b1', handle: 'ada', name: 'Ada' }], team: [], journal, date: '2026-11-18', language: 'en' });
  assert.match(team.system, /in English, the language the user writes to the bots in/);
  assert.match(team.system, /another language is rewritten in English/);
  assert.doesNotMatch(team.system, /Chinese/);
  const own = dreamBotPrompt({ bot, notes: [], journal, language: 'zh' });
  assert.match(own.system, /in Simplified Chinese/);
  const after = reflectionPrompt({ bot, notes: [], team: [], transcript: '[user] hi', trigger: 'a message from the user', language: 'en' });
  assert.match(after.system, /in English/);
  assert.doesNotMatch(after.system, /rewritten/);
  // Not known: the old rule, without a guess.
  assert.match(dreamBotPrompt({ bot, notes: [], journal }).system, /in the language the user writes to the bots in/);
});

// --- settings ---------------------------------------------------------------------------------

test('settings default, clamp and save', () => {
  const s = normalizeSettings({ topics: { idleHours: -3, maxContextK: 'x' }, memory: { dreamTime: '25:00', auto: false }, prices: { 'GPT-X': { input: 1, output: 2 }, bad: { input: 'a' } } });
  assert.equal(s.topics.idleHours, 0);
  assert.equal(s.topics.maxContextK, 128);
  assert.equal(s.memory.dreamTime, '03:00');
  assert.equal(s.memory.auto, false);
  assert.deepEqual(Object.keys(s.prices), ['gpt-x']);
  const dir = tmp();
  const store = createSettings(dir);
  store.save({ topics: { idleHours: 2 } });
  store.save({ memory: { dreamTime: '4:30' } });
  const again = createSettings(dir).get();
  assert.equal(again.topics.idleHours, 2);
  assert.equal(again.topics.maxContextK, 128);
  assert.equal(again.memory.dreamTime, '04:30');
});

test('settings keep your quick commands in order, saved whole; an unusable one is left out of a file and named to who saves it (#67)', () => {
  const ok = { name: '/weekly', text: ' Write it ', hint: ' Report ' };
  assert.deepEqual(normalizeSettings({}).commands, []);
  assert.deepEqual(normalizeSettings({ commands: [ok, null, { name: 'Weekly', text: 'again' }, { name: 'new', text: 'x' }, { name: 'a b', text: 'x' }, { name: 'empty', text: ' ' }, { name: '复盘', text: 'y' }] }).commands, [
    { name: 'weekly', text: 'Write it', hint: 'Report' },
    { name: '复盘', text: 'y' },
  ]);
  assert.equal(commandsProblem([ok, { name: '复盘', text: 'y' }]), '');
  for (const [list, why] of [
    ['x', /must be a list/], [[{ text: 'x' }], /needs a name/], [[{ name: 'a/b', text: 'x' }], /no spaces or slashes/], [[{ name: '新话题', text: 'x' }], /built in/],
    [[ok, { name: 'WEEKLY', text: 'x' }], /twice/], [[{ name: 'a' }], /needs a text/], [[{ name: 'a', text: 'x'.repeat(4001) }], /at most 4000/], [Array(51).fill(ok), /at most 50/],
  ]) assert.match(commandsProblem(list), why);
  const store = createSettings(tmp());
  store.save({ commands: [ok, { name: 'two', text: 'x' }] });
  store.save({ topics: { idleHours: 2 } });
  assert.equal(store.get().commands.length, 2);
  store.save({ commands: [ok] });
  assert.equal(store.get().commands.length, 1);
});

test('0.17: settings keep the teams of your own and your words for hired ones; a save replaces them whole', async () => {
  const { teamIdFor } = await import('../lib/teams.mjs');
  const s = normalizeSettings({ teams: { 'amazon-us': { name: '  Amazon   US ', tagline: 'Runs it', color: '#10B981', custom: true, at: 5 }, dev: { color: 'green', name: 'Builders' }, nameless: { custom: true }, 'Bad Id': { name: 'x' }, empty: {} } });
  assert.deepEqual(s.teams, { 'amazon-us': { name: 'Amazon US', tagline: 'Runs it', color: '#10b981', custom: true, at: 5 }, dev: { name: 'Builders' } });
  const store = createSettings(tmp());
  store.save({ teams: { a: { name: 'A', custom: true }, b: { name: 'B', custom: true } } });
  store.save({ teams: { a: { name: 'A', custom: true } } });
  assert.deepEqual(Object.keys(store.get().teams), ['a']);
  assert.equal(teamIdFor('Amazon US!', new Set()), 'amazon-us');
  assert.equal(teamIdFor('Amazon US', new Set(['amazon-us', 'amazon-us-2'])), 'amazon-us-3');
  assert.equal(teamIdFor('供应链', new Set()), 'team');
  assert.equal(teamIdFor('供应链', new Set(['team'])), 'team-2');
  assert.equal(teamIdFor('Café', new Set()), 'cafe');
  assert.equal(teamIdFor('x', new Set()), 'team-x');
});

// --- prices and usage ---------------------------------------------------------------------------

test('LiteLLM rows compact to text prices, and lookups try suffixes, overrides and prefixes', () => {
  const cat = compactPrices({
    'gpt-4o': { mode: 'chat', input_cost_per_token: 2.5e-6, output_cost_per_token: 1e-5, cache_read_input_token_cost: 1.25e-6, litellm_provider: 'openai' },
    'deepseek/deepseek-chat': { mode: 'chat', input_cost_per_token: 2.7e-7, output_cost_per_token: 1.1e-6, litellm_provider: 'deepseek' },
    'openrouter/deepseek/deepseek-chat': { mode: 'chat', input_cost_per_token: 9e-7, output_cost_per_token: 9e-7, litellm_provider: 'openrouter' },
    'dall-e-3': { mode: 'image_generation', input_cost_per_token: 1e-6, output_cost_per_token: 1e-6 },
  });
  assert.deepEqual(cat.prices['gpt-4o'], { input: 2.5, output: 10, cacheRead: 1.25, currency: 'USD' });
  assert.equal(cat.prices['deepseek-chat'].input, 0.27, "the vendor's own row wins the bare name");
  assert.ok(!cat.prices['dall-e-3']);
  assert.equal(priceOf('auto/deepseek-chat', {}, cat).input, 0.27);
  assert.equal(priceOf('gpt-4o-2026-01-01', {}, cat).approximate, true);
  assert.equal(priceOf('deepseek-flash', { 'deepseek-flash': { input: 1, output: 2, currency: 'CNY' } }, cat).source, 'user');
  assert.equal(priceOf('mystery', {}, cat), null);
  const c = costOf({ input: 2, output: 8, cacheRead: 0.5 }, { i: 1_000_000, o: 500_000, cr: 2_000_000, cw: 0 });
  assert.equal(c.amount, 2 + 4 + 1);
});

test('usage report: totals, buckets in the viewer zone, per bot/model/kind, tasks and schedules', () => {
  const now = Date.UTC(2026, 10, 16, 12, 0); // 20:00 in UTC+8
  const tz = 480;
  const at = (h) => now - h * 3600_000;
  const calls = [
    usageRow({ at: at(1), botId: 'a', sessionId: 's1', taskId: 't1', provider: 'p', model: 'm1', usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 900 } }),
    usageRow({ at: at(2), botId: 'b', sessionId: 's2', taskId: 't2', provider: 'p', model: 'm2', usage: { inputTokens: 10, outputTokens: 10 } }),
    usageRow({ at: at(2), botId: 'a', sessionId: 's1', taskId: 't1', kind: 'memory', provider: 'p', model: 'm1', usage: { inputTokens: 40, outputTokens: 10 } }),
    usageRow({ at: at(30), botId: 'a', sessionId: 's1', provider: 'p', model: 'm1', usage: { inputTokens: 5, outputTokens: 5 } }),
    usageRow({ at: at(24 * 9), botId: 'a', sessionId: 's1', provider: 'p', model: 'm1', usage: { inputTokens: 7, outputTokens: 0 } }),
  ];
  const tasks = [
    { id: 't1', b: 'a', s: 's1', trigger: 'schedule', sched: 'sch-1', title: 'Morning brief', start: at(1.5), end: at(0.9), status: 'done' },
    { id: 't2', b: 'b', s: 's2', trigger: 'user', title: 'hello', start: at(2.1), end: at(1.9), status: 'done' },
  ];
  const price = (m) => (m === 'm1' ? { input: 1, output: 2, cacheRead: 0.1, currency: 'USD', source: 'user' } : null);
  const r = report({ calls, tasks, running: [] }, { range: '7d', tz, now, price, schedules: new Map([['sch-1', 'Morning brief']]) });
  assert.equal(r.series.length, 7);
  assert.equal(r.totals.calls, 4);
  assert.equal(r.totals.tokens, 1050 + 20 + 50 + 10);
  assert.equal(r.totals.tasks, 2);
  assert.equal(r.totals.unpriced, 20);
  assert.ok(r.totals.cost.USD > 0);
  assert.equal(r.prev.calls, 1, 'the call nine days back is in the previous week');
  assert.equal(r.bots[0].bot, 'a');
  assert.deepEqual(r.kinds.map((k) => k.kind).sort(), ['chat', 'memory']);
  assert.equal(r.models.find((m) => m.model === 'm2').priced, false);
  assert.equal(r.tasks[0].id, 't1');
  assert.equal(r.tasks[0].tokens, 1050 + 50);
  assert.deepEqual(r.schedules.map((s) => [s.title, s.runs]), [['Morning brief', 1]]);
  // The last bucket is today in UTC+8, starting at local midnight.
  assert.equal(r.series[6].t, Date.UTC(2026, 10, 15, 16, 0));
  const day = report({ calls, tasks }, { range: 'today', tz, now, price });
  assert.equal(day.series.length, 24);
  assert.equal(day.totals.calls, 3);
  const bot = report({ calls, tasks }, { range: '7d', bot: 'b', tz, now, price });
  assert.equal(bot.totals.calls, 1);
  assert.deepEqual(todayByBot(calls, tz, now), { a: 1050 + 50, b: 20 });
  assert.equal(promptTokens({ inputTokens: 1, cacheReadTokens: 2, cacheWriteTokens: 3 }), 6);
  assert.equal(rangeOf('30d', tz, now).to - rangeOf('30d', tz, now).from, 30 * 86_400_000);
});

// Peak hours as a vendor writes them: twice the price from 9:00 to 12:00 and 14:00 to 18:00 on workdays, in Shanghai.
const PEAK = {
  input: 1, cacheRead: 0.1, output: 4, currency: 'CNY', timeZone: 'Asia/Shanghai',
  windows: [
    { start: '09:00', end: '12:00', days: [1, 2, 3, 4, 5], input: 2, cacheRead: 0.2, output: 8 },
    { start: '14:00', end: '18:00', days: [1, 2, 3, 4, 5], input: 2, cacheRead: 0.2, output: 8 },
  ],
};
/** A time in Shanghai (UTC+8) in November 2026; the 16th is a Monday. */
const shanghai = (day, hour, minute = 0) => Date.UTC(2026, 10, day, hour - 8, minute);

test('a price with windows counts a call by the time it ended, in the zone of the price (#126)', () => {
  const input = (price, t) => costOf(price, { t, i: 1_000_000, o: 0, cr: 0, cw: 0 }).amount;
  // A start is in its window and an end is not.
  assert.deepEqual([[8, 59], [9, 0], [11, 59], [12, 0], [13, 59], [14, 0], [17, 59], [18, 0]].map(([h, m]) => input(PEAK, shanghai(16, h, m))), [1, 2, 2, 1, 1, 2, 2, 1]);
  // Saturday and Sunday are off-peak all day, by Shanghai's calendar: Monday 09:30 there is still 01:30 in UTC.
  assert.deepEqual([20, 21, 22, 23].map((d) => input(PEAK, shanghai(d, 9, 30))), [2, 1, 1, 2]);
  // The same moment is another hour in another zone.
  assert.equal(input({ ...PEAK, timeZone: 'America/New_York' }, shanghai(16, 9, 30)), 1);
  assert.equal(input({ ...PEAK, timeZone: 'America/New_York' }, Date.UTC(2026, 10, 16, 14, 30)), 2);
  // Past midnight, every day…
  const night = { input: 4, output: 8, currency: 'USD', timeZone: 'UTC', windows: [{ start: '22:00', end: '06:00', input: 1, output: 2 }] };
  assert.deepEqual([21, 22, 23, 24, 29, 30].map((h) => input(night, Date.UTC(2026, 10, 16, h))), [4, 1, 1, 1, 1, 4]);
  // …or by the day it starts on: Sunday's runs into Monday, and Monday's does not start.
  const sunday = { ...night, windows: [{ ...night.windows[0], days: [7] }] };
  assert.deepEqual([[15, 5], [15, 23], [16, 5], [16, 23]].map(([d, h]) => input(sunday, Date.UTC(2026, 10, d, h))), [4, 1, 1, 4]);
  // Cached tokens go by the window's own price, else its input; the currency stays the price's.
  const u = { t: Date.UTC(2026, 10, 16, 23), i: 0, o: 0, cr: 1_000_000, cw: 1_000_000 };
  assert.deepEqual(costOf({ ...night, cacheRead: 0.5, cacheWrite: 5 }, u), { amount: 2, currency: 'USD' });
  assert.deepEqual(costOf(PEAK, { t: shanghai(16, 10), i: 0, o: 1_000_000, cr: 1_000_000, cw: 0 }), { amount: 8.2, currency: 'CNY' });
  // A row with no time, and a price with no windows, count as they always did.
  assert.equal(input(PEAK, undefined), 1);
  assert.equal(input({ input: 3, output: 1 }, shanghai(16, 10)), 3);
});

test('usage and a task add up each call at the price of its time (#126)', () => {
  const row = (t, taskId) => usageRow({ at: t, botId: 'a', sessionId: 's', taskId, ticketId: 'tk', provider: 'p', model: 'ds', usage: { inputTokens: 1_000_000 } });
  const calls = [row(shanghai(16, 10), 'r1'), row(shanghai(16, 13), 'r1'), row(shanghai(15, 10), 'r2')];
  const tasks = [{ id: 'r1', b: 'a', s: 's', t: 'tk', trigger: 'user', title: 'x', start: shanghai(16, 9), end: shanghai(16, 14) }];
  const price = (m) => priceOf(m, { ds: PEAK });
  const r = report({ calls, tasks }, { range: '7d', tz: 480, now: shanghai(16, 20), price });
  assert.deepEqual([r.totals.cost, r.models[0].cost, r.tasks[0].cost, r.series.at(-1).cost, r.series.at(-2).cost], [{ CNY: 4 }, { CNY: 4 }, { CNY: 3 }, { CNY: 3 }, { CNY: 1 }]);
  const one = ticketUsage({ calls, tasks }, 'tk', price);
  assert.deepEqual([one.cost, one.runs[0].cost], [{ CNY: 4 }, { CNY: 3 }]);
});

test('settings keep the windows of a price; an unusable one is left out of a file and named to who saves it (#126)', () => {
  assert.deepEqual(normalizePrice(PEAK), PEAK);
  assert.deepEqual(normalizePrice({ input: 1, output: 2 }), { input: 1, output: 2, currency: 'USD' }, 'a price from before stays as it was');
  const w = { start: '9:00', end: '12:00', input: 2, output: 4 };
  const saved = normalizePrice({ input: 1, output: 2, timeZone: ' UTC ', windows: [w, null, { ...w, start: '11:00', end: '13:00' }, { ...w, start: '12:00', end: '13:00', days: [5, 1, 5] }, { ...w, start: '13:00', end: '14:00', days: [7, 6, 5, 4, 3, 2, 1] }] });
  assert.deepEqual(saved, { input: 1, output: 2, currency: 'USD', timeZone: 'UTC', windows: [{ ...w, start: '09:00' }, { ...w, start: '12:00', end: '13:00', days: [1, 5] }, { ...w, start: '13:00', end: '14:00' }] });
  // Without a zone the windows mean nothing; the price itself still counts.
  assert.deepEqual(normalizePrice({ input: 1, output: 2, timeZone: 'Mars/Base', windows: [w] }), { input: 1, output: 2, currency: 'USD' });
  const store = createSettings(tmp());
  store.save({ prices: { ds: PEAK } });
  store.save({ topics: { idleHours: 2 } });
  assert.deepEqual(store.get().prices.ds, PEAK);

  const why = (windows, timeZone = 'UTC') => priceWindowsProblem({ input: 1, output: 2, timeZone, windows });
  for (const ok of [undefined, [], [w], PEAK.windows, [w, { ...w, start: '12:00', end: '09:00' }], [{ ...w, days: [1] }, { ...w, days: [2] }]]) assert.equal(why(ok), '');
  assert.equal(priceWindowsProblem(null), '');
  for (const [list, reason, zone] of [
    ['x', /must be a list/], [Array(25).fill(w), /at most 24/], [[w], /need a timeZone/, 'Mars/Base'], [[w], /need a timeZone/, ''], [[null], /a start and an end/], [[{ ...w, end: '24:00' }], /a start and an end/],
    [[{ ...w, end: '09:00' }], /09:00–09:00: a window cannot end when it starts/], [[{ ...w, days: [] }], /days is a list/], [[{ ...w, days: [0] }], /days is a list/],
    [[{ ...w, output: 'x' }], /09:00–12:00 needs an input and an output/], [[{ ...w, cacheRead: -1 }], /cacheRead must be a number/],
    [[w, { ...w, start: '11:59', end: '13:00' }], /11:59–13:00 overlaps 09:00–12:00/], [[{ ...w, start: '22:00', end: '06:00' }, { ...w, start: '05:00', end: '07:00' }], /overlaps/],
    // Sunday night runs into Monday morning.
    [[{ ...w, start: '22:00', end: '06:00', days: [7] }, { ...w, start: '05:00', end: '07:00', days: [1] }], /overlaps/],
  ]) assert.match(why(list, zone), reason);
});

// --- topics ---------------------------------------------------------------------------------------

test('a topic ends after a long quiet, or when big — never for size on a teammate message', () => {
  const rules = { idleHours: 6, maxContextK: 100 };
  const now = 1e12;
  assert.equal(rotationReason({ tasks: 0, lastActiveAt: 0, lastPrompt: 1e9 }, rules, { now }), '');
  assert.equal(rotationReason({ tasks: 3, lastActiveAt: now - 7 * 3600_000, lastPrompt: 0 }, rules, { now }), 'idle');
  const big = { tasks: 3, lastActiveAt: now - 60_000, lastPrompt: 150_000 };
  assert.equal(rotationReason(big, rules, { now, trigger: 'user' }), 'context');
  assert.equal(rotationReason(big, rules, { now, trigger: 'dm' }), '');
  assert.equal(rotationReason(big, rules, { now, trigger: 'sweep' }), '', 'too fresh for the sweep');
  assert.equal(rotationReason({ ...big, lastActiveAt: now - 3600_000 }, rules, { now, trigger: 'sweep' }), 'context');
  assert.equal(rotationReason(big, { idleHours: 0, maxContextK: 0 }, { now, trigger: 'user' }), '');
});

test('the topics file tracks the current topic and its history', () => {
  const dir = tmp();
  const t = createTopics(dir);
  t.current('bot-a', 's1');
  t.noteCall('bot-a', 's1', 5000);
  t.noteTask('bot-a', 's1', 'First task');
  t.rotate('bot-a', 's2', 'manual');
  const again = createTopics(dir);
  assert.equal(again.peek('bot-a').sessionId, 's2');
  assert.equal(again.history('bot-a')[0].sessionId, 's1');
  assert.equal(again.history('bot-a')[0].tasks, 1);
  assert.deepEqual(again.history('bot-a')[0].titles, ['First task']);
  assert.equal(again.history('bot-a')[0].reason, 'manual');
});

// --- model sources ------------------------------------------------------------------------------

test('a custom endpoint becomes a bots- route with a key reference', () => {
  assert.equal(routeFor('My Gateway!'), 'bots-my-gateway');
  assert.match(routeFor('本地模型'), /^bots-custom-[a-z0-9]+$/);
  assert.notEqual(routeFor('本地模型'), routeFor('公司网关'));
  assert.equal(routeFor('本地模型'), routeFor('本地模型'));
  assert.match(routeFor('Qwen 本地'), /^bots-qwen-[a-z0-9]+$/);
  assert.equal(keyRefFor('bots-my-gateway'), 'BOTS_MY_GATEWAY_API_KEY');
  const { route, profile } = profileFor({ name: 'My Gateway', api: 'anthropic-messages', baseURL: 'https://gw.example.com/v1/', models: ['m-1', { id: 'm-2', contextWindow: 200000 }, 'm-1'] });
  assert.equal(route, 'bots-my-gateway');
  assert.deepEqual(profile, { displayName: 'My Gateway', api: 'anthropic-messages', baseURL: 'https://gw.example.com/v1', apiKeyEnv: 'BOTS_MY_GATEWAY_API_KEY', models: [{ id: 'm-1' }, { id: 'm-2', contextWindow: 200000 }] });
  assert.throws(() => profileFor({ name: 'x', baseURL: 'ftp://x', models: ['a'] }), /http/);
  assert.throws(() => profileFor({ name: 'x', baseURL: 'https://x', models: [] }), /model/);
});

test('model discovery reads OpenAI- and Anthropic-style lists', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, headers: init.headers });
    return { ok: true, json: async () => (url.includes('anthropic') ? { data: [{ id: 'claude-x', display_name: 'Claude X' }] } : { data: [{ id: 'b' }, { id: 'a' }] }) };
  };
  assert.deepEqual(await discoverModels({ api: 'openai-completions', baseURL: 'http://127.0.0.1:9/v1', key: 'k', fetchImpl }), [{ id: 'a' }, { id: 'b' }]);
  assert.equal(seen[0].url, 'http://127.0.0.1:9/v1/models');
  assert.equal(seen[0].headers.authorization, 'Bearer k');
  assert.deepEqual(await discoverModels({ api: 'anthropic-messages', baseURL: 'https://anthropic.example', key: 'k', fetchImpl }), [{ id: 'claude-x', name: 'Claude X' }]);
  assert.equal(seen[1].url, 'https://anthropic.example/v1/models?limit=1000');
  assert.equal(seen[1].headers['x-api-key'], 'k');
});

const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
function codexHome(refresh = 'r1', access = jwt({ exp: 2_000_000_000, 'https://api.openai.com/auth': { chatgpt_account_id: 'acc', chatgpt_plan_type: 'pro' } })) {
  const home = tmp();
  mkdirSync(join(home, '.codex'));
  writeFileSync(join(home, '.codex', 'auth.json'), JSON.stringify({ auth_mode: 'chatgpt', OPENAI_API_KEY: null, last_refresh: 'x', tokens: { id_token: jwt({ email: 'k@example.com' }), access_token: access, refresh_token: refresh, account_id: 'acc' } }));
  return home;
}

test('a Codex CLI login is read without exposing tokens to the page, and Claude Code is not offered', () => {
  const home = codexHome();
  const a = readCodexAuth(join(home, '.codex', 'auth.json'));
  assert.equal(a.ok, true);
  assert.equal(a.email, 'k@example.com');
  assert.equal(a.plan, 'pro');
  assert.equal(a.expires, 2_000_000_000_000);
  assert.deepEqual(codexCredential(a), { type: 'oauth', access: a.access, refresh: 'r1', expires: a.expires, accountId: 'acc' });
  writeFileSync(join(home, '.claude.json'), '{}');
  const logins = detectLogins(home);
  const codex = logins.find((l) => l.id === 'codex');
  assert.equal(codex.found, true);
  assert.equal(codex.account, 'k@example.com');
  assert.ok(!JSON.stringify(logins).includes('r1'));
  // Claude Code's login is never lent, so it is not listed: Claude Code runs a bot itself (lib/cli-agents.mjs).
  assert.equal(logins.some((l) => l.id === 'claude-code'), false);
  assert.equal(readCodexAuth(join(tmp(), 'none.json')).reason, 'missing');
});

test('the Codex login stays in sync both ways', async () => {
  const home = codexHome('r1');
  const file = join(home, '.codex', 'auth.json');
  let record;
  const sync = createCodexSync({ file, readRecord: async () => record, writeRecord: async (c) => (record = c) });
  assert.equal(await sync.syncOnce(), 'to-harness');
  assert.equal(record.refresh, 'r1');
  assert.equal(await sync.syncOnce(), 'same');
  // Harness refreshed: the new tokens go back to the Codex CLI, everything else in its file kept.
  record = { ...record, access: jwt({ exp: 2_100_000_000 }), refresh: 'r2', expires: 2_100_000_000_000 };
  assert.equal(await sync.syncOnce(), 'to-codex');
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(raw.tokens.refresh_token, 'r2');
  assert.equal(raw.auth_mode, 'chatgpt');
  assert.ok(raw.tokens.id_token);
  // The Codex CLI refreshed: Harness takes its tokens.
  raw.tokens.refresh_token = 'r3';
  raw.tokens.access_token = jwt({ exp: 2_200_000_000 });
  writeFileSync(file, JSON.stringify(raw));
  assert.equal(await sync.syncOnce(), 'to-harness');
  assert.equal(record.refresh, 'r3');
  // Signed in to another ChatGPT account on one side: nothing is overwritten.
  record = { ...record, refresh: 'other', accountId: 'acc-other' };
  assert.equal(await sync.syncOnce(), 'conflict');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).tokens.refresh_token, 'r3');
  assert.equal(record.refresh, 'other');
});

// --- taking a consolidation back ---------------------------------------------------------------

const texts = (m, scope) => m.notes(scope).map((n) => n.text).sort();

test('a consolidation can be taken back, and so can the taking back', () => {
  const dir = tmp();
  const m = createMemory(dir);
  const a = m.put('b1', { text: 'Invoices go out monthly.' });
  const b = m.put('b1', { text: 'Likes tea.' });
  const c = m.put('b1', { text: 'Lives in Hangzhou.' });
  const run = m.startRun('schedule');
  m.edit('b1', [{ op: 'remove', id: a.id }, { op: 'merge', ids: [b.id, c.id], text: 'Likes tea, lives in Hangzhou.' }, { op: 'add', text: 'A lesson.' }], { source: 'dream', run });
  assert.deepEqual(texts(m, 'b1'), ['A lesson.', 'Likes tea, lives in Hangzhou.']);
  // What is learned afterwards stays.
  m.put('b1', { text: 'Has a cat.' });
  const [h] = createMemory(dir).history('b1');
  assert.deepEqual([h.id, h.reason, h.undone, h.changes.length], [run.id, 'schedule', false, 4]);
  assert.equal(statSync(join(dir, 'history', `${run.id}.json`)).mode & 0o777, 0o600);
  assert.deepEqual(m.undo('b1', run.id), { undone: 4, kept: 0 });
  assert.deepEqual(texts(m, 'b1'), ['Has a cat.', 'Invoices go out monthly.', 'Likes tea.', 'Lives in Hangzhou.']);
  assert.throws(() => m.undo('b1', run.id), /undone already/);
  const [u, first] = m.history('b1');
  assert.deepEqual([u.reason, u.of, first.undone], ['undo', run.id, true]);
  m.undo('b1', u.id);
  assert.deepEqual(texts(m, 'b1'), ['A lesson.', 'Has a cat.', 'Likes tea, lives in Hangzhou.']);
  assert.equal(m.history('b1').at(-1).undone, false, 'done again, so it can be taken back again');
});

test('taking a consolidation back leaves other lists, later edits and notes past their day alone', () => {
  const m = createMemory(tmp());
  const mine = m.put('b1', { text: 'Old wording.' });
  const gone = m.put('b1', { text: 'Fair in May.', until: '2026-05-31' });
  const shared = m.put('team', { text: 'Shared one.' });
  const run = m.startRun('manual');
  assert.equal(m.prune('2026-06-01', run), 1);
  m.edit('b1', [{ op: 'update', id: mine.id, text: 'New wording.' }], { source: 'dream', run });
  m.edit('team', [{ op: 'remove', id: shared.id }], { source: 'dream', run });
  m.put('b1', { id: mine.id, text: 'My wording.' });
  assert.deepEqual(m.history('b1')[0].changes.map((c) => [c.before.id, Boolean(c.expired)]), [[gone.id, true], [mine.id, false]]);
  assert.deepEqual(m.undo('b1', run.id), { undone: 0, kept: 1 });
  assert.deepEqual(texts(m, 'b1'), ['My wording.']);
  assert.deepEqual(texts(m, 'team'), []);
  m.undo('team', run.id);
  assert.deepEqual(texts(m, 'team'), ['Shared one.']);
  assert.throws(() => m.undo('b2', run.id), /no such consolidation/);
  assert.throws(() => m.undo('b1', '../notes'), /no such consolidation/);
});

test('only consolidations are recorded, the latest ones, and none of a removed bot', () => {
  const dir = tmp();
  const m = createMemory(dir);
  m.edit('b1', [{ op: 'add', text: 'After a task.' }], { source: 'auto' });
  m.edit('b1', [], { source: 'dream', run: m.startRun() });
  assert.deepEqual(m.history('b1'), []);
  for (let i = 0; i < KEEP_HISTORY + 3; i += 1) m.edit(i % 2 ? 'b1' : 'team', [{ op: 'add', text: `Lesson ${i}` }], { source: 'dream', run: m.startRun() });
  assert.equal(readdirSync(join(dir, 'history')).length, KEEP_HISTORY);
  assert.equal(m.history('team')[0].changes[0].after.text, `Lesson ${KEEP_HISTORY + 2}`);
  m.dropBot('b1');
  assert.deepEqual(m.history('b1'), []);
  assert.ok(m.history('team').length > 0);
  assert.ok(!readdirSync(join(dir, 'history')).some((f) => readFileSync(join(dir, 'history', f), 'utf8').includes('"b1"')));
});
