import { describe, expect, it } from 'vitest';
import { readResult } from './answer.ts';
import { brief } from './brief.ts';
import { withMerge } from './loop.ts';
import { READY_MADE } from './ready-made.ts';
import { plannedIn, splitOf } from './split.ts';
import { laneOf } from './swarm.ts';
import { apply, createTask, type NewTask, type Task, type TaskEvent } from './task.ts';

const copy = (name: string) => ({ kind: 'copy' as const, folder: `C:/shop.worktrees/${name}`, branch: `lgtm/${name}`, address: `${name}.localhost`, firstPort: 4600 });
const decisions = [{ id: 'd1', text: 'Keep the old page' }, { id: 'd2', text: 'Export as CSV', after: 'd1' }, { id: 'd3', text: 'Show a list' }, { id: 'd4', text: 'English only' }];
const parts = [
  { id: 'p1', name: 'Export', risk: 'medium' as const, changesDatabase: false, decisions: ['d2'] },
  { id: 'p2', name: 'List', risk: 'medium' as const, changesDatabase: false, decisions: ['d3'] },
  { id: 'p3', name: 'Mail', risk: 'medium' as const, changesDatabase: false, decisions: ['d1'] },
];
const input: NewTask = { project: 'shop', title: 'Export', target: 'main', decisions, parts, loop: withMerge(READY_MADE.build!), chat: { id: 'mine', pid: 7 }, place: copy('task-1') };
const play = (task: Task, ...events: TaskEvent[]) => events.reduce((now, event) => apply(now, event, 0), task);
const begun = (more: Partial<NewTask> = {}) => play(createTask(1, { ...input, ...more }, 0), { kind: 'place-ready' }, { kind: 'swarm-set', most: 4 }, { kind: 'started' });
const done = { why: 'works', proof: ['x'], notDone: [], shows: [], outside: [] };
const atDo = play(begun(), { kind: 'passed', run: 1, why: '', proof: [] }, {
  kind: 'split', from: 'c0ffee', first: { parts: ['p1'], files: ['src/export.ts'] },
  mates: [{ parts: ['p2'], files: ['src/web/'], place: copy('task-1-2') }, { parts: ['p3'], files: ['src/mail.ts'], place: copy('task-1-3') }],
}, { kind: 'started' }, { kind: 'mate', mate: 2, event: { kind: 'place-ready' } }, { kind: 'mate', mate: 2, event: { kind: 'started' } });

describe('the brief of a swarm', () => {
  it('asks the planner for the files of each part, and only when the swarm is on', () => {
    expect(brief(begun({ parts: [] }), [])).toContain('FILES: 1 | ');
    expect(brief(begun({ parts: [] }), [])).toContain('up to 4 agents');
    expect(brief(play(createTask(1, input, 0), { kind: 'place-ready' }, { kind: 'started' }), [])).not.toContain('FILES:');
  });

  it('gives each agent its own parts and decisions, and one sentence about each of the others', () => {
    const first = brief(atDo, []);
    expect(first).toContain('you are agent 1');
    expect(first).toContain('1. Export');
    expect(first).not.toContain('2. List');
    // Decision 1 explains decision 2, and nobody named decision 4, so it can be about all of them.
    expect(first).toMatch(/1\. Keep the old page\n2\. Export as CSV \(follows from 1\)\n4\. English only/);
    expect(first).toContain('- Agent 2 builds "List", in src/web/.\n- Agent 3 builds "Mail", in src/mail.ts.');

    const second = brief(laneOf(atDo, 2)!, []);
    expect(second).toContain('you are agent 2');
    expect(second).toContain('Folder: C:/shop.worktrees/task-1-2');
    expect(second).toContain('on the branch lgtm/task-1-2.');
    expect(second).toMatch(/3\. Show a list\n4\. English only/);
    expect(second).not.toContain('Export as CSV');
    expect(second).toContain('2. List (medium risk');
    expect(second).toContain('lgtm part 1 2 --done');
    expect(second).toContain('Agent 1 builds "Export", in src/export.ts.');
  });

  it('tells the first agent what one that stopped left behind', () => {
    const rest = play(atDo, { kind: 'mate', mate: 2, event: { kind: 'failed', run: 3, why: 'The page is gone.', proof: [] } }, { kind: 'own-done', run: 2, done }, { kind: 'started' });
    const text = brief(rest, []);
    expect(text).toContain('It stopped because: The page is gone. What it committed is on the branch lgtm/task-1-2, see "git log -p c0ffee..lgtm/task-1-2"');
    expect(text).toContain('2. List');
    expect(text).not.toContain('1. Export');
    expect(text).toContain('Agent 3 builds "Mail"');
  });

  it('gives a clash to an agent as its only job, with all decisions and nothing to show', () => {
    const clash = play(atDo, { kind: 'mate-done', mate: 2, run: 3, tip: 't', done }, { kind: 'own-done', run: 2, done }, { kind: 'mate-clashed', mate: 2, files: ['src/a.ts'], why: '' }, { kind: 'started' });
    const text = brief(clash, []);
    expect(text).toContain('git merge lgtm/task-1-2');
    expect(text).toContain('src/a.ts');
    expect(text).toContain('3. Show a list');
    expect(text).not.toContain('SHOWS: 1 | test');
    expect(text).not.toContain('it stopped lgtm');
  });

  it('says what stopped lgtm when no lines clash', () => {
    const clash = play(atDo, { kind: 'mate-done', mate: 2, run: 3, tip: 't', done }, { kind: 'own-done', run: 2, done }, { kind: 'mate-clashed', mate: 2, files: [], why: 'the merge would overwrite them: seed.local' }, { kind: 'started' });
    expect(brief(clash, [])).toContain('because it stopped lgtm: the merge would overwrite them: seed.local.');
  });
});

describe('the lines of a plan', () => {
  const plan = (lines: string[], own: NewTask['parts'] = []) => {
    const result = readResult(['LGTM: passed - planned', ...lines].join('\n'))!;
    const all = own.length ? own : result.parts;
    return splitOf({ parts: all, planned: plannedIn(result, all, own.length > 0), most: 5, hasChecks: true });
  };
  const apart = ['PART: medium | Export', '**PART: medium | List**', 'FILES: 1 | `src/export.ts`, src/export.test.ts', '- FILES: 2 | src/web/', 'SHARES: nothing'];

  it('split the work when they say that it is apart', () => {
    expect(plan(apart)).toEqual({ groups: [{ parts: ['p1'], files: ['src/export.ts', 'src/export.test.ts'] }, { parts: ['p2'], files: ['src/web/'] }] });
    expect(readResult(apart.concat('LGTM: passed - x').join('\n'))).toMatchObject({ unread: [], unclear: [], doubtful: [] });
  });

  it('do not split it when a line of a part is not clear', () => {
    expect(plan([...apart, 'PART: risky | Mail'])).toMatchObject({ why: expect.stringContaining("lgtm can't read") });
    expect(plan(['PART: medium, after the first | Export', ...apart.slice(1)])).toMatchObject({ why: expect.stringContaining("lgtm can't read") });
    expect(plan(['PART: medium, after 2 | Export', ...apart.slice(1)])).toMatchObject({ why: '"Export" waits for a part that does not come before it' });
  });

  it('mean the parts that the task had already, and a plan that changes the database stays whole', () => {
    expect(plan(apart.slice(2), parts.slice(0, 2))).toHaveProperty('groups');
    expect(plan([...apart.slice(2), 'PART: high, database | A table'], parts.slice(0, 2))).toMatchObject({ why: '"A table" in the plan changes the database, and only one agent may do that' });
  });
});
