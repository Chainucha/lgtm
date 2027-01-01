import { expect, test } from 'vitest';
import { byNeed, givenLine, isProven, lacksProof, VERDICT } from './words.ts';

test('a lesson says how many tasks got it and how many of those needed rework', () => {
  expect(givenLine({ tasks: 6, reworked: 4 })).toBe('Given to 6 tasks, 4 needed rework');
  expect(givenLine({ tasks: 2, reworked: 0 })).toBe('Given to 2 tasks, none needed rework');
  expect(givenLine({ tasks: 1, reworked: 1 })).toBe('Given to 1 task, 1 needed rework');
});

test('the verdict of an agent is never called proven, and only "met" does not lack something', () => {
  const ofAgent = (['met', 'not judged', 'cannot tell', 'not met'] as const).map((verdict) => ({ verdict, outOfDate: false }));
  for (const one of ofAgent) expect([isProven(one), /prove|proof/i.test(VERDICT[one.verdict].label)]).toEqual([false, false]);
  expect(ofAgent.map(lacksProof)).toEqual([false, true, true, true]);
  expect(lacksProof({ verdict: 'met', outOfDate: true })).toBe(true);
  expect(byNeed(ofAgent).map(({ verdict }) => verdict)).toEqual(['not met', 'cannot tell', 'not judged', 'met']);
});
