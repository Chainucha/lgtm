import { expect, test } from 'vitest';
import { brief, knownText, NOTHING_KNOWN, type OnceCheck } from './brief.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask, describe, type HistoryLine, type Part, type TaskEvent } from './task.ts';

const at = new Date(2026, 11, 28, 14, 3).getTime();
const last: NonNullable<OnceCheck['last']> = { ok: true, steady: true, version: 'abcdef0123456789', commit: '1234567890abcdef', at, task: null, log: 'C:/proof/3/2/1-browser.log' };
const once = (change: Partial<typeof last> = {}) => knownText({ ...NOTHING_KNOWN, once: [{ name: 'Browser', command: 'npm run e2e', last: { ...last, ...change } }] });

test('says nothing when nothing is known', () => {
  expect(knownText(NOTHING_KNOWN)).toBe('');
});

test('a check of lgtm comes with its last result, the code it ran on and its log', () => {
  const text = once();
  expect(text).toContain("Don't run all of one yourself. Run only the piece that you doubt or that you changed:");
  expect(text).toContain('- Browser: npm run e2e\n  Last result: passed, at commit 1234567, 2026-12-28 14:03, in this task.\n  Log: C:/proof/3/2/1-browser.log\n');
  expect(text).not.toContain('FAILED');
  expect(text).not.toContain('Files changed');
  expect(text).not.toContain('Scripts');
});

test('a failed, unsteady or older result says so', () => {
  expect(once({ ok: false })).toContain('Last result: FAILED');
  expect(once({ ok: false })).toContain('It FAILED the last time it ran.');
  expect(once({ task: 3 })).toContain('in task 3, not in this one.');
  expect(once({ steady: false })).toContain('Files changed while it ran');
  const { commit: _, log: __, ...bare } = last;
  const text = knownText({ ...NOTHING_KNOWN, once: [{ name: 'Browser', command: 'e2e', last: bare }] });
  expect(text).toContain('at version abcdef0,');
  expect(text).not.toContain('Log:');
  expect(knownText({ ...NOTHING_KNOWN, once: [{ name: 'Browser', command: 'e2e' }] })).toContain('- Browser: e2e\n  No result yet.');
});

test('the scripts of the project come with what they are for', () => {
  const text = knownText({ ...NOTHING_KNOWN, scripts: [{ name: 'seed', run: 'npm run seed', for: 'made-up data' }] });
  expect(text).toContain('Use them before you write your own. When one is broken, fix it in this task. Propose a new one only when a second task needs it:\n- seed: npm run seed (made-up data)\n');
  expect(text).not.toContain('lgtm runs in full');
});

test('the text for Do lets the rest of a split task start on its own, and links nothing', () => {
  const part = (id: string): Part => ({ id, name: id, risk: 'low', changesDatabase: false });
  let task = createTask(3, { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
  const history: HistoryLine[] = [];
  const events: TaskEvent[] = [{ kind: 'started' }, { kind: 'parts-set', parts: [part('p1'), part('p2')] }, { kind: 'passed', run: 1, why: 'covers all', proof: ['Part 2 can be a task of its own.'] }, { kind: 'started' }];
  for (const event of events) {
    const next = apply(task, event, 0);
    history.push(...[describe(task, event, next)].filter((line) => line !== null));
    task = next;
  }
  const text = brief(task, history, NOTHING_KNOWN);
  expect(text).toContain('Part 2 can be a task of its own.');
  expect(text).toContain('When they split it, start the rest with lgtm start, and name it with --not-done here.');
  expect(text).not.toContain('--after');
});
