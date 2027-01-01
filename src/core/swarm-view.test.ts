import { describe, expect, it } from 'vitest';
import { brief } from './brief.ts';
import { withMerge } from './loop.ts';
import { READY_MADE } from './ready-made.ts';
import type { Limits } from './schedule.ts';
import { agentsNow, swarmView, swarmWords } from './swarm-view.ts';
import { apply, createTask, type Part, type Task, type TaskEvent } from './task.ts';

const copy = (name: string) => ({ kind: 'copy' as const, folder: `C:/shop.worktrees/${name}`, branch: `lgtm/${name}`, address: `${name}.localhost`, firstPort: 4600 });
const part = (number: number, name: string) => ({ id: `p${number}`, name, risk: 'medium' as const, changesDatabase: false });
const play = (task: Task, ...events: TaskEvent[]) => events.reduce((now, event, i) => apply(now, event, 1000 + i), task);
const agent = (id: string) => ({ id, chat: `chat ${id}` });
const done = { why: 'works', proof: [], notDone: [], shows: [], outside: [] };
const at = (limits: Partial<Limits> = {}, hasChecks = true) => (task: Task) => swarmView(task, [task], { agentsAtOnce: 5, openTasksPerProject: () => 3, ...limits }, 5000, hasChecks)!;
const view = at();

const input = { project: 'shop', title: 'Export', decisions: [], parts: [part(1, 'Export'), part(2, 'List'), part(3, 'Mail')], loop: withMerge(READY_MADE.build!), chat: { id: 'mine', pid: 7 }, place: copy('task-1') };
const planned = play(createTask(1, input, 0), { kind: 'place-ready' }, { kind: 'swarm-set', most: 5 });
const split = play(planned, { kind: 'started' }, { kind: 'passed', run: 1, why: '', proof: [] }, {
  kind: 'split', from: 'c0', first: { parts: ['p1'], files: ['src/export.ts'] },
  mates: [{ parts: ['p2'], files: ['src/web/'], place: copy('task-1-2') }, { parts: ['p3'], files: ['src/mail.ts'], place: copy('task-1-3') }],
});
const working = play(split, { kind: 'started' }, { kind: 'launched', run: 2, agent: agent('a1') },
  { kind: 'mate', mate: 2, event: { kind: 'place-ready' } }, { kind: 'mate', mate: 2, event: { kind: 'started' } }, { kind: 'mate', mate: 2, event: { kind: 'launched', run: 3, agent: agent('a2') } });
const says = (task: Task) => view(task).agents.map((one) => `${one.state}: ${one.says}`);

describe('a swarm on the page', () => {
  it('can be turned on and off until the work begins, and is nothing for a task that can not have one', () => {
    expect(view(planned)).toMatchObject({ step: 'do', most: 5, locked: null, agents: [] });
    expect(view(play(planned, { kind: 'swarm-set', most: null }))).toMatchObject({ most: null, locked: null });
    expect(view(working).locked).toContain('The work has begun already');
    const old = play(planned, { kind: 'swarm-set', most: null }, { kind: 'started' }, { kind: 'passed', run: 1, why: '', proof: [] }, { kind: 'started' });
    expect(view(old)).toBeNull();
  });

  it('offers the number that you gave, and never a swarm that can not happen', () => {
    const files = (p3: string): TaskEvent => ({ kind: 'files-planned', planned: { files: { p1: ['a/'], p2: ['b/'], p3: [p3] }, shares: [] } });
    const off: TaskEvent = { kind: 'swarm-set', most: null };
    const after = (planned: TaskEvent, ...more: TaskEvent[]) => play(createTask(1, input, 0), { kind: 'place-ready' }, { kind: 'swarm-set', most: 3 }, { kind: 'started' }, planned, { kind: 'passed', run: 1, why: '', proof: [] }, ...more);
    expect(view(after(files('c/'), off))).toMatchObject({ most: null, offers: 3, locked: null });
    expect(view(after(files('c/'))).one).toBeUndefined();
    expect(view(play(planned, off))).toMatchObject({ offers: 5, locked: null });

    const whole: TaskEvent = { kind: 'files-planned', planned: { files: {}, shares: [], problem: 'The plan does not say which files each part changes' } };
    expect(view(after(whole))).toMatchObject({ most: 3, locked: null, one: 'The plan does not say which files each part changes' });
    expect(view(after(whole, off))).toMatchObject({ most: null, locked: 'A swarm is not possible, because the plan does not say which files each part changes' });
    expect(view(after(whole, off, { kind: 'started' }))).toBeNull();

    expect(at({}, false)(planned)).toMatchObject({ most: 5, one: expect.stringContaining('The project has no checks') });
    expect(at({}, false)(play(planned, off)).locked).toContain('A swarm is not possible, because the project has no checks');
  });

  it('says during the plan too that one agent does the work, when your own parts rule a split out', () => {
    const [one, two] = [part(1, 'Export'), part(2, 'List')];
    const cases: [Part[], string][] = [
      [[one], 'The work has only one part'],
      [[{ ...one, changesDatabase: true }, two], '"Export" changes the database, and only one agent may do that'],
      [[one, { ...two, after: ['p1'] }], 'The parts belong together: part 2 waits for part 1'],
    ];
    for (const [parts, why] of cases) {
      const off = play(createTask(1, { ...input, parts }, 0), { kind: 'place-ready' }, { kind: 'started' });
      expect(view(off)).toMatchObject({ most: null, locked: `A swarm is not possible, because ${why[0]!.toLowerCase()}${why.slice(1)}` });
      const on = { ...off, swarm: { most: 5 } };
      expect(view(on)).toMatchObject({ most: 5, locked: null, one: why });
    }
    // Which files the parts change is not known yet, and so are the parts of a task that has none.
    for (const parts of [[one, two], []]) {
      const open = view(play(createTask(1, { ...input, parts }, 0), { kind: 'place-ready' }, { kind: 'started' }, { kind: 'swarm-set', most: 5 }));
      expect(open).toMatchObject({ most: 5, locked: null });
      expect(open.one).toBeUndefined();
    }
  });

  it('says why one agent does the work', () => {
    const one = play(planned, { kind: 'started' }, { kind: 'passed', run: 1, why: '', proof: [] }, { kind: 'not-split', why: 'The plan has only one part' });
    expect(view(one)).toMatchObject({ one: 'The plan has only one part', agents: [] });
    expect(agentsNow(one)).toBeUndefined();
  });

  it('says for each agent what it does now, and what the third one waits for', () => {
    expect(says(split)).toEqual(['waits: Starts next', 'waits: Waits for agent 1, which begins first', 'waits: Waits for agent 1, which begins first']);
    expect(says(working)).toEqual(['works: At work', 'works: At work', 'waits: Waits for its copy of the project']);
    expect(at({ agentsAtOnce: 2 })(working).agents[2]!.says).toMatch(/"Agents at once" in Settings says how many may work$/);
    expect([agentsNow(working), swarmWords(working)]).toEqual([{ of: 3, atWork: 2 }, 'Do, 2 of 3 agents are at work']);
  });

  it('goes on with what was asked, finished, joined, stopped and taken over', () => {
    const asks = play(working, { kind: 'mate', mate: 2, event: { kind: 'agent-asked', run: 3, questions: [{ question: 'Which?' }] } });
    expect(says(asks)[1]).toBe('asks: Asks you a question');
    const finished = play(working, { kind: 'mate-done', mate: 2, run: 3, tip: 't', done });
    expect(says(finished)[1]).toBe('done: Done. lgtm joins its work when agent 1 is done');
    const own = play(finished, { kind: 'own-done', run: 2, done });
    expect(says(own).slice(0, 2)).toEqual(['done: Done', 'done: Done. lgtm joins its work next']);
    expect(view(own).agents[0]!.at).toBeGreaterThan(999);
    const clash = play(own, { kind: 'mate-clashed', mate: 2, files: ['src/a.ts'], why: '' }, { kind: 'started' });
    expect(says(clash).slice(0, 2)).toEqual(['works: Brings the work of agent 2 together with the rest. Both changed src/a.ts', 'done: Done. Git could not join its work, so agent 1 does that']);
    const failed = play(own, { kind: 'mate-joined', mate: 2 }, { kind: 'mate', mate: 3, event: { kind: 'place-failed', why: 'The disk is full' } });
    expect(says(failed)).toEqual(['waits: Does the parts of agent 3. Starts next', 'done: Done and joined', 'stopped: Stopped. The disk is full. Agent 1 does its parts next']);
    const whole = play(failed, { kind: 'started' }, { kind: 'own-done', run: 4, done });
    expect(says(whole)[2]).toBe('stopped: Stopped. The disk is full. Agent 1 did its parts');
  });

  it('names the files outside of the lists, on the page and to the code reviewer', () => {
    const outside = { ...done, outside: ['README.md'] };
    const over = play(split, { kind: 'started' }, { kind: 'mate', mate: 2, event: { kind: 'place-ready' } }, { kind: 'mate', mate: 2, event: { kind: 'started' } }, { kind: 'mate-done', mate: 2, run: 3, tip: 't', done: outside },
      { kind: 'mate', mate: 3, event: { kind: 'place-failed', why: 'x' } }, { kind: 'own-done', run: 2, done }, { kind: 'mate-joined', mate: 2 }, { kind: 'started' }, { kind: 'own-done', run: 4, done: { ...done, outside: ['package.json'] } },
      { kind: 'passed', run: 4, why: '', proof: [] }, { kind: 'started' }, { kind: 'passed', run: 5, why: '', proof: [] }, { kind: 'approved', parts: ['p1', 'p2', 'p3'] }, { kind: 'started' });
    expect(over.step).toBe('review');
    expect(view(over).outside).toEqual([{ file: 'package.json', agent: 1 }, { file: 'README.md', agent: 2 }]);
    expect(brief(over, [])).toContain('- package.json (agent 1)\n- README.md (agent 2)');
    expect(brief(planned.state.kind === 'running' ? planned : play(planned, { kind: 'started' }), [])).not.toContain('They also changed these');
  });
});
