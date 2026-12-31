import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSops, MAX_SOP_NAME, MAX_SOP_STEPS, MAX_SOP_WHEN, MAX_TEAM_SOPS, SOP_ID_RE, sopRecord } from '../lib/sops.mjs';

const dirOf = () => mkdtempSync(join(tmpdir(), 'bots-sops-'));

test('SOPs are added, changed and removed, each under its team, and persist (#136)', () => {
  const dir = dirOf();
  let now = 1000;
  const sops = createSops(dir, { now: () => now });
  assert.deepEqual(sops.list(), []);
  const fix = sops.save({ team: 'dev', name: '  Bug   fix ', when: ' Something is\nbroken ', steps: '\n1. Reproduce (@qa)\n2. Fix (@dev)\n' });
  assert.match(fix.id, SOP_ID_RE);
  assert.deepEqual([fix.team, fix.name, fix.when, fix.steps, fix.createdAt, fix.updatedAt], ['dev', 'Bug fix', 'Something is broken', '1. Reproduce (@qa)\n2. Fix (@dev)', 1000, 1000]);
  const post = sops.save({ team: 'media', name: 'Bug fix', steps: 'Write it.' });
  assert.equal(post.when, '', 'when it applies may be left open');
  now = 2000;
  // Only what is given changes, and an SOP stays with its team.
  sops.save({ id: fix.id, team: 'media', when: 'A bug report' });
  assert.deepEqual([sops.get(fix.id).team, sops.get(fix.id).name, sops.get(fix.id).when, sops.get(fix.id).updatedAt], ['dev', 'Bug fix', 'A bug report', 2000]);
  assert.deepEqual(sops.list('dev').map((s) => s.id), [fix.id]);
  assert.deepEqual(sops.list().map((s) => s.id), [fix.id, post.id]);
  // Read back by the next process; only its owner reads the file.
  const again = createSops(dir);
  assert.deepEqual(again.list(), sops.list());
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'sops.json')).mode & 0o777, 0o600);
  assert.equal(again.remove(fix.id).id, fix.id);
  assert.equal(again.remove(fix.id), undefined);
  assert.equal(again.get(fix.id), undefined);
  assert.deepEqual(createSops(dir).list().map((s) => s.id), [post.id]);
});

test('an SOP is checked: a name of its own in the team, its steps, their lengths, and how many a team keeps (#136)', () => {
  const sops = createSops(dirOf());
  const ok = { team: 'dev', name: 'Bug fix', steps: 'Fix it.' };
  const fix = sops.save(ok);
  assert.throws(() => sops.save({ ...ok, team: '' }), /belongs to a team/);
  assert.throws(() => sops.save({ ...ok, name: '  ' }), /needs a name/);
  assert.throws(() => sops.save({ ...ok, name: 'bug FIX' }), /has an SOP called "bug FIX" already/);
  assert.throws(() => sops.save({ ...ok, name: 'n'.repeat(MAX_SOP_NAME + 1) }), /at most 60 characters/);
  assert.throws(() => sops.save({ ...ok, name: 'Other', when: 'w'.repeat(MAX_SOP_WHEN + 1) }), /at most 300 characters/);
  assert.throws(() => sops.save({ ...ok, name: 'Other', steps: ' \n ' }), /needs its steps/);
  assert.throws(() => sops.save({ ...ok, name: 'Other', steps: 's'.repeat(MAX_SOP_STEPS + 1) }), /at most 8000 characters \(these are 8001\)/);
  assert.throws(() => sops.save({ id: 'spnosuch00', name: 'Other' }), /no such SOP/);
  // A refused change leaves it as it was; its own name is no clash.
  assert.throws(() => sops.save({ id: fix.id, name: 'Changed', steps: '' }), /needs its steps/);
  assert.equal(sops.get(fix.id).name, 'Bug fix');
  sops.save({ id: fix.id, name: 'BUG FIX' });
  assert.equal(sops.get(fix.id).name, 'BUG FIX');
  for (let i = 1; i < MAX_TEAM_SOPS; i += 1) sops.save({ ...ok, name: `Kind ${i}` });
  assert.throws(() => sops.save({ ...ok, name: 'One more' }), /at most 20 SOPs/);
  assert.ok(sops.save({ ...ok, team: 'media', name: 'One more' }), 'counted by team');
});

test('a team that goes takes its SOPs along; a file that cannot be read as SOPs is set aside (#136)', () => {
  const dir = dirOf();
  const sops = createSops(dir);
  sops.save({ team: 'dev', name: 'Bug fix', steps: 'Fix it.' });
  sops.save({ team: 'dev', name: 'Feature', steps: 'Build it.' });
  const kept = sops.save({ team: 'media', name: 'Post', steps: 'Write it.' });
  assert.equal(sops.dropTeam('dev'), 2);
  assert.equal(sops.dropTeam('dev'), 0);
  assert.deepEqual(createSops(dir).list().map((s) => s.id), [kept.id]);
  // Entries out of shape are left out; a broken file is kept beside the new one.
  const data = JSON.parse(readFileSync(join(dir, 'sops.json'), 'utf8'));
  writeFileSync(join(dir, 'sops.json'), JSON.stringify({ ...data, sops: [...data.sops, { id: 'nope' }, { ...kept, id: 'spabcdefgh', steps: '' }, null] }));
  assert.deepEqual(createSops(dir).list().map((s) => s.id), [kept.id]);
  writeFileSync(join(dir, 'sops.json'), '{broken');
  const fresh = createSops(dir);
  assert.deepEqual(fresh.list(), []);
  fresh.save({ team: 'dev', name: 'Bug fix', steps: 'Fix it.' });
  const aside = readdirSync(dir).find((f) => f.startsWith('sops.json.corrupt-'));
  assert.equal(readFileSync(join(dir, aside), 'utf8'), '{broken');
  assert.equal(createSops(dir).list().length, 1);
});

test('a card keeps which SOP it goes by; a task keeps the steps too (#136)', () => {
  const sop = { id: 'spabcdefgh', team: 'dev', name: 'Bug fix', when: 'x', steps: 'Fix it.' };
  assert.deepEqual(sopRecord(sop), { id: sop.id, name: 'Bug fix' });
  assert.deepEqual(sopRecord(sop, { steps: true }), { id: sop.id, name: 'Bug fix', steps: 'Fix it.' });
  assert.equal(sopRecord({ ...sop, steps: '' }, { steps: true }), undefined);
  for (const none of [undefined, null, 'spabcdefgh', {}, { id: 'x', name: 'Bug fix' }]) assert.equal(sopRecord(none), undefined);
});
