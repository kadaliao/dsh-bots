import test from 'node:test';
import assert from 'node:assert/strict';
import { isScheduledTraffic, scheduledTasks } from '../lib/scheduled.mjs';

const prompt = { kind: 'system', from: 'schedule', to: 'a' };
const said = { kind: 'user', from: 'user', to: 'a' };
const answer = { kind: 'reply', from: 'a', to: 'user' };
const open = (ticket, more = {}) => ({ kind: 'dm', from: 'a', to: 'b', ticket, ...more });
const tasks = (log, tickets = {}) => [...scheduledTasks(log, (id) => tickets[id])];

test('a task logged before its opening said whether it was scheduled is told by what its bot had just been given', () => {
  assert.deepEqual(tasks([prompt, open('t1'), open('t2'), { ...open('t1'), from: 'b', to: 'a', status: 'done' }, answer]), ['t1', 't2']);
  assert.deepEqual(tasks([prompt, answer, open('t1')]), [], 'the run was over');
  assert.deepEqual(tasks([prompt, said, open('t1')]), [], 'the person wrote since');
  assert.deepEqual(tasks([said, prompt, open('t1')]), [], 'the person still waited');
  assert.deepEqual(tasks([said, answer, prompt, open('t1')]), ['t1']);
  // A sub-task goes by its parent.
  assert.deepEqual(tasks([prompt, open('t1'), { kind: 'dm', from: 'b', to: 'c', ticket: 't2' }], { t2: { requester: { ticketId: 't1' } } }), ['t1', 't2']);
});

test('what the opening says wins, and a message to the person is never scheduled traffic', () => {
  const log = [prompt, open('t1', { scheduled: false }), open('t2', { scheduled: true })];
  const set = scheduledTasks(log, () => undefined);
  assert.deepEqual([...set], ['t2']);
  assert.deepEqual([prompt, ...log.slice(1), { ...answer, ticket: 't2' }, { kind: 'dm', from: 'a', to: 'b', scheduled: true }].map((m) => isScheduledTraffic(m, set)), [true, false, true, false, true]);
});
