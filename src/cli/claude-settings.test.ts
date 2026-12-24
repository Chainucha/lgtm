import { expect, test } from 'vitest';
import { RULES, withRules } from './claude-settings.ts';

test('adds the rules and keeps every other setting', () => {
  const before = { model: 'opus', permissions: { deny: ['Read(.env)'], allow: ['Bash(ls:*)'] }, hooks: { Stop: [] } };
  expect(JSON.parse(withRules(JSON.stringify(before)))).toEqual({
    ...before,
    permissions: { deny: ['Read(.env)'], allow: ['Bash(ls:*)', ...RULES] },
  });
});

test('keeps the order of the file', () => {
  const after = JSON.parse(withRules('{"zeta":1,"permissions":{"deny":[]},"alpha":2}'));
  expect(Object.keys(after)).toEqual(['zeta', 'permissions', 'alpha']);
});

test('works without any permissions yet', () => {
  expect(JSON.parse(withRules('{}'))).toEqual({ permissions: { allow: RULES } });
});

test('a second setup changes nothing', () => {
  const once = withRules('{}');
  expect(withRules(once)).toBe(once);
});

test.each(['{ broken', '{"permissions":{"allow":"all"}}'])('stops at settings it cannot read: %s', (text) => {
  expect(() => withRules(text)).toThrow();
});
