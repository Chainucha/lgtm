import { expect, test } from 'vitest';
import { quick, type Team } from '../../core/loop.ts';
import { READY_MADE } from '../../core/ready-made.ts';
import type { Role } from '../../server/teams.ts';
import { addStep, changeStep, failText, idFor, modeOf, moveStep, problemsOf, removeStep, sameTeam, waysBack, withLoop, withMode } from './edit.ts';

const { build, research } = READY_MADE as Record<'build' | 'research', Team>;
const roles = ['tech-lead', 'code-reviewer', 'researcher', 'adviser'].map((name): Role => ({ name, description: '', canRunCommands: name !== 'researcher', where: 'user' }));
const told = (team: Team) => problemsOf(team, roles).map(({ step, field, short }) => [step, field, short]);

test('the ready-made teams have nothing to fix', () => {
  expect([told(build), told(research), told({ name: 'Quick', ...quick(build) })]).toEqual([[], [], []]);
});

test('Custom appears with an edit and leaves when the loop is the same again', () => {
  const edited = changeStep(build, 'do', { extra: 'Use Thai' });
  expect([modeOf('build', build), modeOf('build', edited), modeOf('build', changeStep(edited, 'do', { extra: undefined }))]).toEqual(['standard', 'custom', 'standard']);
  expect(modeOf('build', { ...build, name: 'My build' })).toBe('standard');
  expect(modeOf('build', changeStep(build, 'plan', { model: 'opus' }))).toBe('custom');
  expect(modeOf('build', withMode('build', edited, 'quick'))).toBe('quick');
  expect(modeOf('docs', build)).toBeNull();
});

test('rounds are an edit to save, and only a team with a check can have them', () => {
  const edited = withLoop(build, 5);
  expect([sameTeam(build, edited), sameTeam(build, withLoop(edited, null)), edited.loop, 'loop' in withLoop(edited, null)]).toEqual([false, true, 5, false]);
  expect([modeOf('build', edited), withMode('build', edited, 'quick').loop]).toEqual(['standard', 5]);
  expect(told(edited)).toEqual([]);
  const auto = withLoop(build, 'auto');
  expect([sameTeam(auto, edited), sameTeam(auto, build), auto.loop, told(auto)]).toEqual([false, false, 'auto', []]);
  expect(told(withLoop(removeStep(build, 'check'), 'auto')).length).toBeGreaterThan(0);
  expect(told(withLoop(removeStep(build, 'check'), 5)).length).toBeGreaterThan(0);
});

test('a way back that a move or a removal breaks is kept and named', () => {
  const moved = moveStep(build, 1, 4);
  expect(moved.steps.map(({ id }) => id)).toEqual(['plan', 'check', 'you', 'review', 'do']);
  expect(told(moved)).toEqual([[1, 'if_fails', 'Choose where it goes back to'], [2, 'if_fails', 'Choose where it goes back to'], [3, 'if_fails', 'Choose where it goes back to']]);
  expect(problemsOf(moved, roles)[0]!.text).toBe('Do now comes after this step. Choose an earlier one.');
  expect(problemsOf(removeStep(build, 'do'), roles)[0]!.text).toBe('That step is gone. Choose another one.');
});

test('your own step and unknown agents have their own words, and code review may come before your step', () => {
  expect(told(changeStep(build, 'you', { if_fails: undefined }))).toEqual([[3, 'if_fails', 'Choose who makes the changes']]);
  expect(told(moveStep(build, 4, 3))).toEqual([]);
  expect(told(moveStep(build, 3, 0)).map(([, , short]) => short)).toContain('Needs work before it');
  expect(problemsOf(changeStep(build, 'plan', { who: 'docs' }), roles)).toMatchObject([{ short: 'No agent called "docs"', tone: 'amber' }]);
});

test('a new step has a free id and says what is still missing', () => {
  const first = addStep(build, 1);
  const second = addStep(first.team, 1);
  expect([first.id, second.id]).toEqual(['step-1', 'step-2']);
  expect(told(first.team)).toEqual([[1, 'hands_over', 'Say what it hands over']]);
});

test('the file name of a new team comes from its name', () => {
  expect([idFor('My Docs!', []), idFor('Build', ['build', 'build-2']), idFor('ทีมเอกสาร', []), idFor('ทีมงาน', ['team'])]).toEqual(['my-docs', 'build-3', 'team', 'team-2']);
});

test('steps that go back to the same step share one line, and a shorter way lies inside', () => {
  expect(waysBack(build)).toEqual([{ target: 1, sources: [2, 3, 4], out: 0 }]);
  expect(waysBack(changeStep(build, 'review', { if_fails: 'plan' }))).toEqual([{ target: 1, sources: [2, 3], out: 0 }, { target: 0, sources: [4], out: 1 }]);
});

test('what happens when a step fails, in words', () => {
  expect([failText(build, build.steps[2]!), failText(build, build.steps[0]!), failText(build, { ...build.steps[2]!, tries: 1 })]).toEqual(['back to Do, stop after 2 tries', 'try again, stop after 2 tries', 'back to Do, stop and ask you at once']);
});
