import { expect, test } from 'vitest';
import { type How, type Landing, landingFor, type Strategy, type Then, wordsFor } from './landing.ts';
import { landingOf, quick, withMerge } from './loop.ts';
import { READY_MADE } from './ready-made.ts';

const strategies: Strategy[] = ['lgtm', 'push', 'pull-request', 'branch', 'hand'];
const landing = (merge: Strategy, then: Then = 'you', how: How = 'merge') => landingFor({ merge, pull_request: { then, how } });

test('only the strategies that push say that they push', () => {
  const pushes = (one: Landing | null) => /push|PR|pull request/.test(`${wordsFor(one).yes} ${wordsFor(one).means}`.replace('does not push', ''));
  expect(strategies.filter((one) => pushes(landing(one)))).toEqual(['push', 'pull-request', 'branch']);
});

test('only a pull request that lgtm merges says that lgtm merges it', () => {
  const means = (then: Then) => wordsFor(landing('pull-request', then)).means;
  expect([means('you'), means('checks'), means('open')]).toEqual([
    'lgtm opens a pull request when all of it passes. You merge it on GitHub.',
    'lgtm opens a pull request when all of it passes, and merges it when the checks on GitHub are green.',
    'lgtm opens a pull request when all of it passes, and the task is then done.',
  ]);
});

test('a task from before lgtm had more ways is still merged on this computer', () => {
  const loop = withMerge(quick(READY_MADE.build!));
  const old = { ...loop, steps: loop.steps.map(({ landing: _, ...step }) => step) };
  expect(landingOf(old)).toEqual({ kind: 'here' });
  expect(landingOf(quick(READY_MADE.build!))).toBeNull();
});
