import test from 'node:test';
import assert from 'node:assert/strict';
import { ABILITIES, denyFor, disabledAbilities } from '../lib/abilities.mjs';

test('the code ability covers both the POSIX bash tool and the Windows pwsh tool', () => {
  const code = ABILITIES.find((ability) => ability.id === 'code');

  assert.ok(code.tools.includes('bash'));
  assert.ok(code.tools.includes('pwsh'));
  assert.ok(denyFor(['code']).includes('pwsh'));
  assert.ok(disabledAbilities(denyFor(['code'])).includes('code'));
});
