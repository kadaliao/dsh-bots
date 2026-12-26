import assert from 'node:assert/strict';
import test from 'node:test';

import { callShown, MAX_RULES, MAX_WHAT, normalizeRules, ruleFor, sameRule } from '../lib/approvals.mjs';

const shell = (args, more = {}) => ({ tool: 'bash', folder: '/w', args: JSON.stringify({ command: 'make', sandbox_permissions: 'danger-full-access', justification: 'why', ...args }), reason: 'escalate sandbox to danger-full-access: why', ...more });

test('a rule is one exact call; what cannot be one gets none', () => {
  assert.deepEqual(ruleFor(shell()), { tool: 'bash', folder: '/w', access: 'danger-full-access', what: 'make', why: 'escalate sandbox to danger-full-access: ' });
  assert.equal(ruleFor(shell({ workdir: 'a/../b' })).folder, '/w/b');
  assert.ok(sameRule(ruleFor(shell()), ruleFor(shell({ justification: 'other', timeoutMs: 9 }, { reason: 'escalate sandbox to danger-full-access: other' }))));
  for (const [why, call] of Object.entries({
    'no wider access asked for (a persistent shell)': shell({ sandbox_permissions: undefined }),
    'an argument not known': shell({ env: { A: '1' } }),
    'an empty command': shell({ command: '  ' }),
    'no folder': shell({}, { folder: '' }),
    'too long to read': shell({ command: 'x'.repeat(MAX_WHAT + 1) }),
    'a secret in it': shell({ command: 'curl -H "Authorization: Bearer abcdef123456" https://x.y' }),
    'a known secret in it': shell({ command: 'echo hunter2hunter2' }, { secrets: ['hunter2hunter2'] }),
    'a file written': { tool: 'write', folder: '/w', args: { path: '/etc/x', content: 'y' } },
    'a file edited': { tool: 'mcp__fs__str_replace', folder: '/w', args: { path: 'x' } },
    'arguments that are no JSON': shell({}, { args: 'make' }),
  })) assert.equal(ruleFor(call), null, why);
});

test('another tool is compared by all its arguments, in any order', () => {
  const of = (args) => ruleFor({ tool: 'mcp__shop__refund', folder: '/w', args });
  assert.ok(sameRule(of({ id: 1, to: { a: 1, b: 2 } }), of({ to: { b: 2, a: 1 }, id: 1, justification: 'x' })));
  assert.ok(!sameRule(of({ id: 1 }), of({ id: 2 })));
  assert.ok(!sameRule(null, null));
  assert.equal(of('{"id": 1'), null);
  assert.equal(of('').what, '{}');
});

test('a card shows a shell command without its secrets', () => {
  assert.deepEqual(callShown(shell({ workdir: 'x' })), { text: 'make', folder: '/w/x' });
  assert.match(callShown(shell({ command: 'curl --token abcdef123 x' })).text, /--token <redacted>/);
  assert.equal(callShown({ tool: 'write', args: { content: 'x' }, folder: '/w' }), null);
});

test('stored rules: whole ones only, once each, as many as fit', () => {
  const rule = { id: 'a', at: 5, ...ruleFor(shell()) };
  assert.deepEqual(normalizeRules([rule, { ...rule, id: 'b' }, { ...rule, id: 'c', why: undefined }, null, { id: 'd' }]), [rule]);
  assert.deepEqual(normalizeRules('x'), []);
  assert.equal(normalizeRules(Array.from({ length: MAX_RULES + 5 }, (_, i) => ({ ...rule, id: `r${i}`, what: `make ${i}` }))).length, MAX_RULES);
});
