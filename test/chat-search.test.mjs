import test from 'node:test';
import assert from 'node:assert/strict';
import { SNIPPET_MAX, searchable, searchMessages, snippet, termsOf } from '../lib/chat-search.mjs';

const list = [
  { id: 'a', text: '帮我查一下 **北京** 的签证' },
  { id: 'b', text: 'Deploy the *site* to production', files: [{ name: 'Plan-Q3.pdf' }] },
  { id: 'c', text: '签证材料已经齐了，北京那边周三能办', delivered: [{ name: '材料清单.xlsx' }] },
];

test('a message has to hold every word, in any case and order; the newest comes first', () => {
  assert.deepEqual(searchMessages(list, '签证 北京').items.map((x) => x.m.id), ['c', 'a']);
  assert.deepEqual(searchMessages(list, 'PRODUCTION deploy').items.map((x) => x.m.id), ['b']);
  assert.deepEqual(searchMessages(list, '签证 上海').items, []);
  assert.deepEqual(searchMessages(list, '   '), { total: 0, items: [] });
  const r = searchMessages(list, '签证', { limit: 1 });
  assert.deepEqual([r.total, r.items.length], [2, 1], 'the count is of all of them');
});

test('files are found by name, and Markdown marks do not get in the way of words', () => {
  assert.deepEqual(searchMessages(list, 'plan-q3').items.map((x) => x.m.id), ['b']);
  assert.deepEqual(searchMessages(list, '清单').items.map((x) => x.m.id), ['c']);
  assert.equal(searchable({ text: '## Title\n- run `npm **test**`\n```js\nlet a_b = 1\n```' }), 'Title run npm test let a_b = 1');
  assert.equal(searchable({ text: '**北**京' }), '北京');
  assert.equal(searchable({}), '');
});

test('the line shown is cut around the first word found, never through a character', () => {
  const line = `${'x'.repeat(300)} needle ${'y'.repeat(300)}`;
  const s = snippet(line, ['needle']);
  assert.match(s, /^…x+ needle y+…$/);
  assert.ok(s.length <= SNIPPET_MAX + 2);
  assert.match(snippet(`${'x'.repeat(300)} needle`, ['needle']), /^…x{13} needle$/, 'at the end too, the word is near the start of the line shown');
  assert.equal(snippet('short', ['nothing']), 'short');
  for (let n = 100; n < 110; n += 1) {
    const cut = snippet(`${'a'.repeat(n)}${'😀'.repeat(80)}needle${'😀'.repeat(80)}`, ['needle']);
    assert.ok(cut.isWellFormed(), String(n));
  }
  assert.deepEqual(termsOf(' A a  b '), ['a', 'b']);
});
