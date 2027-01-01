import { expect, test } from 'vitest';
import type { CheckResult, Evidence, ShowsResult } from './proof.ts';
import { READY_MADE } from './ready-made.ts';
import { summaryOf } from './summary.ts';
import { apply, createTask, type NotDone, type Task, type TaskEvent } from './task.ts';

const start: TaskEvent = { kind: 'started' };
const pass = (run: number, notDone?: NotDone[]): TaskEvent => ({ kind: 'passed', run, why: 'ok', proof: [], ...(notDone && { notDone }) });
const play = (...events: TaskEvent[]) =>
  events.reduce((task, event) => apply(task, event, 0), createTask(1, {
    project: 'shop', title: 'Filter', chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' },
    decisions: [{ id: 'd1', text: 'in the link' }, { id: 'd2', text: 'blue' }, { id: 'd3', text: 'fast' }],
    parts: [{ id: 'p1', name: 'Button', risk: 'low', changesDatabase: false }, { id: 'p2', name: 'Saved filters', risk: 'low', changesDatabase: false }],
  }, 0));
const atDo = () => play(start, pass(1), start);
const atYou = (notDone?: NotDone[]) => play(start, pass(1), start, pass(2, notDone), start, pass(3));

const tests: CheckResult = { name: 'Tests', command: 'npm test', ok: true, seconds: 1, log: '', end: '', tests: { passed: 48, failed: 0 } };
const shown = (decision: string, more: Partial<ShowsResult> = {}): ShowsResult => ({ decision, kind: 'test', what: 'x', result: 'passed', note: '', pictures: [], ...more });
const seen = (more: Partial<Evidence> = {}): Evidence => ({ run: 3, at: 0, version: 'v1', steady: true, checks: [tests], shows: ['d1', 'd2', 'd3'].map((id) => shown(id)), ...more });
const SAID = { who: 'Your terminal', why: 'The filter works' };
const short = (task: Task, more: Partial<Parameters<typeof summaryOf>[0]> = {}) => summaryOf({ task, said: SAID, evidence: seen(), version: 'v1', alert: 'grey', now: '', ...more });

test('while the first work goes on, the summary says that nothing is handed over and nothing is checked', () => {
  expect(short(atDo(), { said: null, evidence: null })).toEqual({
    done: { text: 'Nothing handed over yet', by: null },
    checked: { text: 'Nothing checked yet', went: null },
    notDone: { text: 'Nothing handed over yet', said: null, unproven: [] },
    needed: { text: 'Nothing now', kind: null },
    again: false,
  });
});

test('"Done" is the sentence of the worker, with the name of who said it', () => {
  expect(short(atYou()).done).toEqual({ text: 'The filter works', by: 'Your terminal' });
});

test('"Checked" has only what lgtm saw itself, never the words of the worker', () => {
  const task = atYou([]);
  expect(short(task, { evidence: null }).checked).toEqual({ text: 'Nothing checked yet', went: null });
  expect(short(task).checked).toEqual({ text: 'All checks passed, with 48 tests. 3 of 3 decisions proven', went: 'well' });
  const shows = [shown('d1'), shown('d2', { kind: 'page' })];
  expect(short(task, { evidence: seen({ shows }) }).checked.text).toBe('All checks passed, with 48 tests. 1 of 3 decisions proven, 1 for you to judge');
  expect(short(task, { evidence: seen({ checks: [] }) }).checked.text).toBe('The project file lists no checks. 3 of 3 decisions proven');
});

test('"Checked" names the check that failed', () => {
  expect(short(atDo(), { evidence: seen({ checks: [{ ...tests, ok: false }] }) }).checked).toEqual({ text: 'Failed: Tests. 3 of 3 decisions proven', went: 'badly' });
});

test('"Checked" says when the code changed after the check, but not for a task that is done', () => {
  const later = { version: 'v2' };
  expect(short(atYou(), later).checked.text).toContain('The code changed after that');
  expect(short(atYou(), { evidence: seen({ steady: false }) }).checked.text).toContain('The code changed after that');
  expect(short({ ...atYou(), state: { kind: 'done' } }, later).checked.text).not.toContain('changed');
});

test('"Not done" has the list of the worker, with the names of the parts', () => {
  const said = [{ part: 'p2', text: 'the design is missing' }, { text: 'No Thai text yet' }];
  expect(short(atYou(said)).notDone).toEqual({ text: 'Saved filters: the design is missing; No Thai text yet', said, unproven: [] });
  expect(short(atYou([])).notDone).toEqual({ text: 'Nothing, the worker says', said: [], unproven: [] });
});

test('"Not done" also has the decisions without proof, whatever the worker says', () => {
  const shows = [shown('d1'), shown('d2', { result: 'failed' })];
  expect(short(atYou([]), { evidence: seen({ shows }) }).notDone).toEqual({ text: 'No proof for decisions 2 and 3', said: [], unproven: ['d2', 'd3'] });
  expect(short(atYou([{ text: 'No Thai text yet' }]), { evidence: seen({ shows: [shown('d1'), shown('d3', { kind: 'page' })] }) }).notDone.text).toBe('No Thai text yet. No proof for decision 2');
});

test('"Not done" of an older task says that the worker did not say', () => {
  expect(short(atYou()).notDone).toEqual({ text: 'The worker did not say', said: null, unproven: [] });
});

test('"Decision needed" is one thing: your answer, your yes, or another try', () => {
  const asked = apply(atYou(), { kind: 'asked', question: 'Which blue?' }, 0);
  expect(short(asked, { alert: 'amber' }).needed).toEqual({ text: 'Which blue?', kind: 'answer' });
  expect(short(atYou(), { alert: 'amber' }).needed).toEqual({ text: 'Your yes, or what should be different', kind: 'yes' });
  const stopped: Task = { ...atDo(), state: { kind: 'needs-you', why: 'Failed: Tests' } };
  expect(short(stopped, { alert: 'red' }).needed).toEqual({ text: 'Try again, or abandon the task. Failed: Tests', kind: 'try again' });
  expect(short(atDo()).needed).toEqual({ text: 'Nothing now', kind: null });
});

test('"Decision needed" for a task over its limit of tokens is about the limit', () => {
  const over = play(start, pass(1), { kind: 'over-limit', used: 16_200_000, limit: 15_000_000 });
  const auto = { ...over, loop: { ...over.loop, rounds: 'auto' as const } };
  expect(short(auto, { alert: 'red' }).needed?.text).toMatch(/^Raise its limit\. The task used/);
  expect(short(over, { alert: 'red' }).needed).toEqual({ text: 'Raise or remove its limit. The task used 16.2 million weighted tokens, and its limit is 15 million', kind: 'raise' });
});

test('"Decision needed" never says "Nothing now" while a terminal waits for you or has gone silent', () => {
  expect(short(atDo(), { alert: 'amber', now: 'Your terminal stopped before Do was finished' }).needed).toEqual({ text: 'Your terminal stopped before Do was finished', kind: 'look' });
  expect(short(play(start), { alert: 'red' }).needed).toEqual({ text: 'No sign of life from tech-lead. Look at its terminal', kind: 'look' });
});

test('when the work goes back to the worker, the summary says that it is about the try before', () => {
  expect(short(atYou()).again).toBe(false);
  expect(short(apply(atYou(), { kind: 'changes-requested', why: 'bigger' }, 0)).again).toBe(true);
});

test('what an agent judged is counted on its own, and never as proven', () => {
  const task = atYou([]);
  const judged = (verdict: 'met' | 'not met'): Task => ({
    ...task, decisions: task.decisions.map((one) => (one.id === 'd3' ? { ...one, judge: true } : one)),
    judged: { run: 3, at: 0, version: 'v1', rulings: [{ decision: 'd3', verdict, says: 'a.ts:1' }] },
  });
  expect(short(judged('met'))).toMatchObject({ checked: { text: 'All checks passed, with 48 tests. 2 of 3 decisions proven, 1 met as an agent judged' }, notDone: { text: 'Nothing, the worker says', unproven: [] } });
  expect(short(judged('not met')).notDone).toEqual({ text: 'No agent found decision 3 met', said: [], unproven: ['d3'] });
});
