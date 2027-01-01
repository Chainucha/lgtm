import { expect, test } from 'vitest';
import { adviceRequest, helpRequest } from './advice.ts';
import { brief, knownText, NOTHING_KNOWN, type OnceCheck } from './brief.ts';
import { lengthInCommand, LONGEST_TEXT } from './fit.ts';
import { looped } from './loop.ts';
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

const LONG = 'The "filter" drops the row at C:\\shop\\"list".\n'.repeat(400);
/** A task in its 21st round, in which every text is as long as it gets. */
function longLoop(rounds: number, { at = 'do', text = LONG, decision = 'Keep the "filter" in the link' } = {}) {
  let task = createTask(3, { project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: decision }], parts: [], loop: { ...looped(READY_MADE.build!, 20), rounds: 100 }, handover: text, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
  const history: HistoryLine[] = [];
  const go = (event: TaskEvent) => {
    const next = apply(task, event, 0);
    history.push(...[describe(task, event, next)].filter((line) => line !== null));
    task = next;
  };
  const passes = (why: string) => { go({ kind: 'started' }); go({ kind: 'passed', run: task.runs, why, proof: [text] }); };
  passes('a plan');
  for (let i = 1; i <= rounds; i++) {
    passes(`try ${i} ${text}`);
    passes('all green');
    go({ kind: 'started' });
    go({ kind: 'failed', run: task.runs, why: `fault ${i} ${text}`, proof: [text] });
    if (task.advice?.kind === 'asked') go({ kind: 'advised', ask: task.advice.ask, text });
  }
  while (task.step !== at) passes('ok');
  go({ kind: 'started' });
  const lesson = { id: 1, project: 'shop', kind: 'keep' as const, text, cause: null, task: 1, line: 1, at: 0, state: 'in use' as const };
  const known = { ...NOTHING_KNOWN, lessons: [lesson] };
  return { task, history, known, told: (most?: number) => brief(task, history, known, [], null, most) };
}
const REST = '(cut. All of it: lgtm history 3 --whole)';

test.each([['the worker', 'do', 20], ['the worker after many tries', 'do', 60], ['the reviewer', 'review', 20], ['the worker of the first round', 'do', 0]])('the brief of %s fits into one command, and says what it cut', (_name, at, rounds) => {
  const { task, told } = longLoop(rounds, { at });
  const text = told();
  expect(lengthInCommand(text)).toBeLessThanOrEqual(LONGEST_TEXT);
  // The room is used, and not thrown away.
  expect(lengthInCommand(text)).toBeGreaterThan(LONGEST_TEXT - 500);
  expect(text).toContain(REST);
  expect(text).toContain('Decided by the user:\n1. Keep the "filter" in the link\n');
  expect(text).toContain('LGTM: failed - why, in one sentence');
  const lines = text.split('\n').filter((line) => /^- (Earlier, r|R)ound \d+\. The worker said: try/.test(line));
  expect(lines).toHaveLength(at === 'do' ? rounds : 0);
  if (at === 'do' && rounds) for (const [i, line] of lines.entries()) expect(line).toMatch(new RegExp(`ound ${i + 1}\\. The worker said: try ${i + 1} .* failed: Code review: fault ${i + 1} `));
  if (at === 'do') expect(text).toContain('NOT DONE: nothing');
  expect(told(Infinity)).not.toContain(REST);
  expect(told(Infinity).split(LONG).length).toBeGreaterThan(2);
  expect(task.handover).toBe(LONG);
});

test('a text without room is left out, when the decisions take almost all of it', () => {
  const { task, history, known } = longLoop(3);
  const withDecisions = (length: number) => ({ ...task, decisions: [{ id: 'd1', text: 'x'.repeat(length) }] });
  const bare = lengthInCommand(brief({ ...withDecisions(1), handover: '' }, [], NOTHING_KNOWN, [], null));
  for (let left = 0; left <= 1_000; left += 50) {
    const text = brief(withDecisions(LONGEST_TEXT - bare - left), history, known, [], null);
    expect(lengthInCommand(text), `${left} left`).toBeLessThanOrEqual(LONGEST_TEXT);
  }
});

test('a brief that fits is not cut, and has the whole line of each round', () => {
  const { told } = longLoop(3, { text: 'The filter drops a row. '.repeat(12) });
  expect(told()).toBe(told(Infinity));
});

test('the request to the adviser fits into one command too', () => {
  const { task, history, known } = longLoop(20);
  const text = adviceRequest({ ...task, state: { kind: 'ready' } }, history, known);
  expect(lengthInCommand(text)).toBeLessThanOrEqual(LONGEST_TEXT);
  expect(text.match(/^- Round \d+\. The worker said/gm)).toHaveLength(20);
  expect(text).toContain('start with "**Advice:**"');
});

test('the requests to the researcher and to a brainstorm fit into one command, and each agent of a brainstorm gets its own way', () => {
  const { task, history, known } = longLoop(20);
  const ask = (rung: 'researcher' | 'brainstorm', helper = 0) => helpRequest({ ...task, state: { kind: 'ready' } }, history, known, { rung, helper, facts: () => ({ failure: LONG, versions: ['zod 4.6.7'] }) });
  for (const text of [ask('researcher'), ask('brainstorm')]) expect(lengthInCommand(text)).toBeLessThanOrEqual(LONGEST_TEXT);
  expect(ask('researcher')).toContain('The versions of the packages that it names:\n- zod 4.6.7\n');
  expect(ask('brainstorm').match(/^- Round \d+\. The worker said/gm)).toHaveLength(20);
  expect(new Set([0, 1, 2].map((helper) => /^Your way: .*$/m.exec(ask('brainstorm', helper))![0])).size).toBe(3);
});

test('three long proposals share the room of the brief, and each keeps its name', () => {
  const { task, history, known } = longLoop(3);
  const help = { rung: 'brainstorm' as const, answers: [{ text: LONG }, { none: 'gone' }, { text: LONG }] };
  const text = brief({ ...task, rounds: task.rounds!.with(-1, { ...task.rounds!.at(-1)!, help }) }, history, known);
  expect(lengthInCommand(text)).toBeLessThanOrEqual(LONGEST_TEXT);
  expect(text).toContain('Proposal 1, from the tech-lead for the smallest fix:\n');
  expect(text).toContain('Proposal 2, from the tech-lead for a wrong assumption:\n');
});
