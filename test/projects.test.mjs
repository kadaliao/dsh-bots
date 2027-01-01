import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CARD_REF_RE, cleanDir, cleanKey, createProjects, folderName, PROJECT_ID_RE, suggestKey } from '../lib/projects.mjs';

const dirOf = () => mkdtempSync(join(tmpdir(), 'bots-projects-'));

test('a key is cleaned to capitals and digits, and suggested from a name', () => {
  assert.equal(cleanKey(' web-2 '), 'WEB2');
  assert.equal(cleanKey('2fast'), 'FAST', 'a key starts with a letter');
  assert.equal(cleanKey('abcdefgh'), 'ABCDEF');
  assert.equal(suggestKey('One-person company'), 'OPC');
  assert.equal(suggestKey('Website'), 'WEB');
  assert.equal(suggestKey('内容工作室'), 'NRGZS');
  assert.equal(suggestKey('One-person company', ['OPC']), 'OPC2');
  assert.equal(suggestKey('X'), 'XPR');
  assert.equal(suggestKey('!!'), 'PRJ');
  assert.match('OPC-12', CARD_REF_RE);
  assert.doesNotMatch('OPC-0', CARD_REF_RE);
  assert.doesNotMatch('opc-12', CARD_REF_RE);
});

test('a folder is a full path to a folder that exists; ~ is the home folder', () => {
  const home = dirOf();
  mkdirSync(join(home, 'code', 'app'), { recursive: true });
  writeFileSync(join(home, 'note.txt'), 'x');
  assert.equal(cleanDir('~/code/app/', home), join(home, 'code', 'app'));
  assert.equal(cleanDir('', home), '');
  assert.throws(() => cleanDir('code/app', home), /must be a full path/);
  assert.throws(() => cleanDir('~/nope', home), /there is no folder/);
  assert.throws(() => cleanDir('~/note.txt', home), /is a file, not a folder/);
  assert.throws(() => cleanDir('/', home), /cannot be the whole disk/);
});

test('projects are created with a suggested key, numbered cards, checked fields, and persist', () => {
  const dir = dirOf();
  const home = dirOf();
  let now = 1000;
  const projects = createProjects(dir, { now: () => now, home });
  const p = projects.create({ name: '  One-person   company ', brief: 'Ship weekly.', dir: home });
  assert.match(p.id, PROJECT_ID_RE);
  assert.deepEqual([p.key, p.name, p.brief, p.dir, p.last], ['OPC', 'One-person company', 'Ship weekly.', home, 0]);
  assert.throws(() => projects.create({ name: 'Other', key: 'opc' }), /the key OPC is taken/);
  assert.throws(() => projects.create({ name: 'Other', key: '1' }), /a project key is 2–6 capital letters/);
  assert.throws(() => projects.create({ name: '  ' }), /a project needs a name/);
  assert.throws(() => projects.create({ name: 'Other', dir: join(home, 'missing', 'other') }), /there is no folder/);
  assert.equal(projects.get('opc').id, p.id, 'found by key in any case');
  assert.equal(projects.get(p.id).key, 'OPC');
  assert.equal(projects.take(p.id), 1);
  assert.equal(projects.take('OPC'), 2);
  now = 2000;
  const web = projects.update(p.id, { key: 'web', dir: '' });
  assert.deepEqual([web.key, web.dir, web.updatedAt, web.name], ['WEB', '', 2000, 'One-person company']);
  const second = projects.create({ name: 'Research desk' });
  assert.equal(second.key, 'RD');
  assert.deepEqual(projects.list().map((x) => x.key), ['RD', 'WEB']);
  // Read back by the next process; numbers go on where they were.
  const again = createProjects(dir, { home });
  assert.equal(again.get('WEB').last, 2);
  assert.equal(again.take('WEB'), 3);
  assert.equal(statSync(join(dir, 'projects.json')).mode & 0o777, 0o600);
  assert.equal(again.remove('RD').id, second.id);
  assert.equal(again.get('RD'), undefined);
});

test('a folder that is not there yet is made in one that is, after everything else is checked', () => {
  const home = dirOf();
  const projects = createProjects(dirOf(), { home });
  assert.equal(projects.create({ name: 'Site', dir: '~/site' }).dir, join(home, 'site'));
  assert.ok(statSync(join(home, 'site')).isDirectory());
  // A mistyped path is refused, naming the part that is missing.
  assert.throws(() => projects.create({ name: 'App', dir: '~/cdoe/app' }), new RegExp(`there is no folder ${join(home, 'cdoe')}$`));
  assert.ok(!existsSync(join(home, 'cdoe')));
  // Refused for another reason: nothing is left behind.
  assert.throws(() => projects.create({ name: 'App', dir: '~/app', repo: 'not a repo' }), /a repository is owner\/repo/);
  assert.throws(() => projects.create({ name: 'App', dir: '~/app', key: 'SIT' }), /the key SIT is taken/);
  assert.ok(!existsSync(join(home, 'app')));
  // A project whose folder is gone says so when saved; an empty one is not made in its place.
  rmSync(join(home, 'site'), { recursive: true });
  assert.throws(() => projects.update('SIT', { brief: 'x', dir: join(home, 'site') }), /there is no folder/);
  assert.ok(!existsSync(join(home, 'site')));
  assert.equal(projects.update('SIT', { dir: '~/site-2' }).dir, join(home, 'site-2'));
  assert.ok(existsSync(join(home, 'site-2')));
});

test('a new project gets a folder named after it: in the Bots workspace at first, then next to the newest project\'s', () => {
  assert.equal(folderName('One-person  company'), 'One-person-company');
  assert.equal(folderName('红果热 2.0'), '红果热-2.0');
  assert.equal(folderName('../etc/passwd'), 'etc-passwd');
  assert.equal(folderName('.hidden $(rm) `x`'), 'hidden-rm-x');
  assert.equal(folderName('🎉'), 'project');
  const home = dirOf();
  const folders = join(home, 'workspace', 'projects');
  let now = 1000;
  const projects = createProjects(dirOf(), { now: () => (now += 1), home, folders });
  // Looking makes nothing.
  assert.deepEqual(projects.folderFor('Web site'), { dir: join(folders, 'Web-site'), exists: false });
  assert.ok(!existsSync(folders));
  assert.equal(projects.create({ name: 'Plain' }).dir, '', 'only when asked');
  // One typed in that place, before any project is there, is made too.
  assert.equal(projects.create({ name: 'Typed', dir: '~/workspace/projects/typed' }).dir, join(folders, 'typed'));
  projects.remove('TYP');
  assert.equal(projects.create({ name: 'Web site', autoDir: true }).dir, join(folders, 'Web-site'));
  assert.ok(statSync(join(folders, 'Web-site')).isDirectory());
  // A project of the same name does not share it; `dir` given goes before `autoDir`.
  assert.equal(projects.create({ name: 'web site', key: 'WS2', autoDir: true }).dir, join(folders, 'web-site-2'));
  mkdirSync(join(home, 'code'));
  assert.equal(projects.create({ name: 'App', dir: '~/code/app', autoDir: true }).dir, join(home, 'code', 'app'));
  // The person keeps projects in ~/code: the next goes there, into a folder already there when it has that name.
  mkdirSync(join(home, 'code', 'docs'));
  writeFileSync(join(home, 'code', 'notes'), 'a file');
  assert.deepEqual(projects.folderFor('docs'), { dir: join(home, 'code', 'docs'), exists: true });
  assert.deepEqual(projects.folderFor('notes'), { dir: join(home, 'code', 'notes-2'), exists: false });
  assert.equal(projects.create({ name: 'docs', autoDir: true }).dir, join(home, 'code', 'docs'));
  // That place gone (a disk not connected): the next newest one's.
  rmSync(join(home, 'code'), { recursive: true });
  assert.equal(projects.folderFor('Later').dir, join(folders, 'Later'));
});

test('a project\'s repository is owner/repo, or kept with its server on GitHub Enterprise', () => {
  const projects = createProjects(dirOf(), { home: dirOf() });
  assert.equal(projects.create({ name: 'Site', repo: 'https://github.com/acme/site.git' }).repo, 'acme/site');
  const ghe = projects.create({ name: 'Portal', repo: 'https://GHE.corp.example/team/portal/issues' });
  assert.equal(ghe.repo, 'ghe.corp.example/team/portal');
  assert.throws(() => projects.create({ name: 'Other', repo: 'git@ghe.corp.example:team/portal.git' }), /ghe\.corp\.example\/team\/portal belongs to project POR already/);
  assert.throws(() => projects.create({ name: 'Other', repo: 'not a repo' }), /GitHub Enterprise/);
  assert.equal(projects.update(ghe.id, { repo: '' }).repo, '');
});

test('a projects file that is not JSON is set aside, and the next write starts afresh', () => {
  const dir = dirOf();
  writeFileSync(join(dir, 'projects.json'), '{oops');
  const projects = createProjects(dir);
  assert.deepEqual(projects.list(), []);
  assert.ok(readdirSync(dir).some((f) => f.startsWith('projects.json.corrupt-')));
  projects.create({ name: 'Fresh' });
  assert.equal(createProjects(dir).list().length, 1);
});

test('a branch for each task: kept with the project, only in a folder that is a Git repository', () => {
  const dir = dirOf();
  const home = dirOf();
  const projects = createProjects(dir, { home });
  mkdirSync(join(home, 'app', '.git'), { recursive: true });
  mkdirSync(join(home, 'plain'));
  assert.throws(() => projects.create({ name: 'None', branches: true }), /only in a project with a folder/);
  assert.throws(() => projects.create({ name: 'Plain', dir: '~/plain', branches: true }), /there is no \.git in /);
  const p = projects.create({ name: 'App', dir: '~/app', branches: true });
  assert.equal(p.branches, true);
  assert.equal(createProjects(dir, { home }).get(p.id).branches, true);
  // Moved to a folder without one it is refused; other fields save whatever became of the folder.
  assert.throws(() => projects.update(p.id, { dir: '~/plain' }), /there is no \.git in /);
  rmSync(join(home, 'app', '.git'), { recursive: true });
  assert.equal(projects.update(p.id, { brief: 'Ship' }).branches, true);
  const off = projects.update(p.id, { branches: false, dir: '~/plain' });
  assert.equal(off.branches, undefined);
  assert.equal('branches' in createProjects(dir, { home }).get(p.id), false);
});
