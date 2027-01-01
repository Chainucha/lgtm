import { describe, expect, it } from 'vitest';
import { alertOf } from './alert.ts';
import { BUILDER, looped, MAIN, quick, withMerge } from './loop.ts';
import { pathOf } from './path.ts';
import { READY_MADE } from './ready-made.ts';
import { agentsAtWork, mateWaits, waitsFor } from './schedule.ts';
import { type Done, isWhole, laneOf, nextJob, nextToJoin, resultOf, teamAtWork, teamOf } from './swarm.ts';
import { apply, createTask, describe as say, type MateEvent, type NewTask, NotAllowed, openQuestionsOf, questionOf, RETRY_AFTER_MS, type Task, type TaskEvent } from './task.ts';
import { chatsAtWork } from './tokens.ts';

const build = withMerge(READY_MADE.build!);
const copy = (name: string, firstPort: number) => ({ kind: 'copy' as const, folder: `C:/shop.worktrees/${name}`, branch: `lgtm/${name}`, address: `${name}.localhost`, firstPort });
const parts = ['a', 'b', 'c'].map((name, i) => ({ id: `p${i + 1}`, name, risk: 'medium' as const, changesDatabase: false }));
const input: NewTask = { project: 'shop', title: 'Export', decisions: [], parts, loop: build, chat: { id: 'mine', pid: 7 }, place: copy('task-1', 4600) };
const limits = { agentsAtOnce: 5, openTasksPerProject: () => 9 };

const play = (task: Task, ...events: TaskEvent[]) => events.reduce((now, event) => apply(now, event, 0), task);
const start: TaskEvent = { kind: 'started' };
const pass = (run: number): TaskEvent => ({ kind: 'passed', run, why: 'planned', proof: [] });
const agent = (name: string) => ({ id: name, chat: `chat ${name}` });
const done = (why: string, more: Partial<Done> = {}): Done => ({ why, proof: [`proof of ${why}`], notDone: [], shows: [], outside: [], ...more });
const mate = (number: number, event: MateEvent): TaskEvent => ({ kind: 'mate', mate: number, event });
const split = (count: number): TaskEvent => ({
  kind: 'split', from: 'c0', first: { parts: ['p1'], files: ['a/'] },
  mates: Array.from({ length: count - 1 }, (_, i) => ({ parts: [`p${i + 2}`], files: [`${i + 2}/`], place: copy(`task-1-${i + 2}`, 4610 + i * 10) })),
});

const planned = (more: Partial<NewTask> = {}) => play(createTask(1, { ...input, ...more }, 0), { kind: 'place-ready' }, { kind: 'swarm-set', most: 5 }, start, pass(1));
/** All agents of the step at work: agent 1 with run 2, agent 2 with run 3 and so on. */
function atWork(count = 2): Task {
  let task = play(planned(), split(count), start, { kind: 'launched', run: 2, agent: agent('one') });
  for (let number = 2; number <= count; number++) {
    task = play(task, mate(number, { kind: 'place-ready' }), mate(number, { kind: 'started' }), mate(number, { kind: 'launched', run: number + 1, agent: agent(String(number)) }));
  }
  return task;
}
const ownDone = (run: number, more: Partial<Done> = {}): TaskEvent => ({ kind: 'own-done', run, done: done(`work of run ${run}`, more) });
const mateDone = (number: number, more: Partial<Done> = {}): TaskEvent => ({ kind: 'mate-done', mate: number, run: number + 1, tip: `tip ${number}`, done: done(`work of agent ${number}`, more) });
const stateOf = (task: Task, number: number) => teamOf(task)!.mates.find((one) => one.number === number)!.state;

describe('the switch', () => {
  it('gives the work of your chat to an agent, and gives it back', () => {
    const on = play(createTask(1, input, 0), { kind: 'swarm-set', most: 3 });
    expect(on.loop.steps.find(({ id }) => id === 'do')!.who).toBe(BUILDER);
    const off = play(on, { kind: 'swarm-set', most: null });
    expect(off.loop.steps.find(({ id }) => id === 'do')!.who).toBe(MAIN);
    const { swarmOff: _, ...rest } = off;
    expect(rest).toEqual(createTask(1, input, 0));
  });

  it('keeps what the plan said about the files while it is off', () => {
    const planned: TaskEvent = { kind: 'files-planned', planned: { files: { p1: ['a/'], p2: ['b/'], p3: ['c/'] }, shares: [] } };
    const before = play(createTask(1, input, 0), { kind: 'place-ready' }, { kind: 'swarm-set', most: 3 }, start);
    const [off, on]: TaskEvent[] = [{ kind: 'swarm-set', most: null }, { kind: 'swarm-set', most: 3 }];
    // You can turn it off after the plan, or while the planner works, which knows about these lines then.
    for (const task of [play(before, planned, pass(1), off!, on!), play(before, off!, planned, pass(1), on!)]) expect(task.swarm).toMatchObject({ most: 3, planned: planned.planned });
  });

  it('can not be turned on after a plan that can not be split, but still off', () => {
    const off = play(createTask(1, input, 0), { kind: 'place-ready' }, start, pass(1));
    expect(() => play(off, { kind: 'swarm-set', most: 5 })).toThrow('A swarm is not possible, because the plan does not say which files each part changes. Nothing changed.');
    const apart = play(createTask(1, input, 0), { kind: 'place-ready' }, { kind: 'swarm-set', most: 3 }, start, { kind: 'files-planned', planned: { files: { p1: ['a/'], p2: ['a/'], p3: ['a/'] }, shares: [] } }, pass(1), { kind: 'swarm-set', most: null });
    expect(apart.loop.steps.find(({ id }) => id === 'do')!.who).toBe(MAIN);
    expect(() => play(apart, { kind: 'swarm-set', most: 5 })).toThrow('A swarm is not possible, because the parts belong together: parts 1 and 2 both change a/');
  });

  it('leaves the worker alone who was there before', () => {
    const loop = withMerge(looped(READY_MADE.build!, 3));
    const off = play(createTask(1, { ...input, loop }, 0), { kind: 'swarm-set', most: 2 }, { kind: 'swarm-set', most: null });
    expect(off.loop.steps.find(({ id }) => id === 'do')!.who).toBe(BUILDER);
  });

  it('works in the queue and until the work begins, and not after that', () => {
    const queued = createTask(1, { ...input, place: { kind: 'none', folder: 'C:/shop' } }, 0, 1);
    expect(play(queued, { kind: 'swarm-set', most: 5 }).swarm).toMatchObject({ most: 5 });
    const planning = play(createTask(1, input, 0), { kind: 'place-ready' }, start);
    expect(play(planning, { kind: 'swarm-set', most: 5 }).swarm).toMatchObject({ most: 5 });
    const beforeDo = play(planning, pass(1));
    for (const late of [play(beforeDo, start), atWork(), play(beforeDo, start, pass(2)), play(beforeDo, start, { kind: 'failed', run: 2, why: '', proof: [] })]) {
      expect(() => play(late, { kind: 'swarm-set', most: late.swarm ? null : 5 })).toThrow('The work has begun already');
    }
  });

  it('is refused where it can not work', () => {
    const contest = { id: 1, letter: 'A' as const, of: 2, way: '' };
    expect(() => play(createTask(1, { ...input, contest }, 0), { kind: 'swarm-set', most: 5 })).toThrow('attempt of a contest');
    expect(() => play(createTask(1, { ...input, loop: quick(build) }, 0), { kind: 'swarm-set', most: 5 })).toThrow('no plan');
  });
});

describe('the agents of one step', () => {
  it('finish in any order, and the step is done once all work is joined', () => {
    const orders: TaskEvent[][] = [
      [ownDone(2), mateDone(2), mateDone(3), { kind: 'mate-joined', mate: 2 }, { kind: 'mate-joined', mate: 3 }],
      [mateDone(3), ownDone(2), { kind: 'mate-joined', mate: 3 }, mateDone(2), { kind: 'mate-joined', mate: 2 }],
      [mateDone(2), mateDone(3), ownDone(2), { kind: 'mate-joined', mate: 2 }, { kind: 'mate-joined', mate: 3 }],
    ];
    for (const order of orders) {
      let task = atWork(3);
      for (const event of order) {
        expect(play(task, { kind: 'passed', run: 2, why: '', proof: [] })).toBe(task);
        task = play(task, event);
        expect(task.step).toBe('do');
      }
      const team = teamAtWork(task)!;
      expect(isWhole(team)).toBe(true);
      const { why, proof, notDone } = resultOf(team);
      expect(proof.toSorted()).toEqual(['proof of work of agent 2', 'proof of work of agent 3', 'proof of work of run 2']);
      const after = play(task, { kind: 'passed', run: 2, why, proof, notDone });
      expect(after).toMatchObject({ step: 'check', state: { kind: 'ready' }, notDone: [] });
      expect(teamAtWork(after)).toBeUndefined();
    }
  });

  it('joins nothing while the first agent works in that folder', () => {
    const task = play(atWork(3), mateDone(3));
    expect(nextToJoin(teamAtWork(task)!)).toBeUndefined();
    const free = play(task, ownDone(2), mateDone(2));
    expect(nextToJoin(teamAtWork(free)!)!.number).toBe(2);
    expect(waitsFor(play(task, ownDone(2)), [task], limits, 0)).toBe('agent 2');
  });

  it('keeps what one of them left out, and does not take silence for "nothing"', () => {
    const left = play(atWork(), mateDone(2, { notDone: [{ text: 'no icon', part: 'p2' }] }), ownDone(2, { notDone: null }), { kind: 'mate-joined', mate: 2 });
    expect(resultOf(teamAtWork(left)!).notDone).toEqual([{ text: 'no icon', part: 'p2' }]);
    const silent = play(atWork(), mateDone(2), ownDone(2, { notDone: null }), { kind: 'mate-joined', mate: 2 });
    expect(resultOf(teamAtWork(silent)!).notDone).toBeNull();
  });

  it('keeps what the agent of a clash left out, and no other word of it', () => {
    const clash = play(atWork(), ownDone(2), mateDone(2), { kind: 'mate-clashed', mate: 2, files: ['x.ts'], why: '' }, start, ownDone(4, { notDone: [{ text: 'the sorting is gone', part: 'p2' }] }), { kind: 'mate-joined', mate: 2 });
    expect(resultOf(teamAtWork(clash)!)).toMatchObject({ notDone: [{ text: 'the sorting is gone', part: 'p2' }], proof: ['proof of work of run 2', 'proof of work of agent 2'] });
  });

  it('counts each of them as one of the agents at once, and the tokens of each', () => {
    const task = atWork(3);
    expect(agentsAtWork([task], limits)).toBe(3);
    expect(chatsAtWork(task).map(({ chat, run }) => [chat, run])).toEqual([['chat one', 2], ['chat 2', 3], ['chat 3', 4]]);
    expect(agentsAtWork([play(task, ownDone(2), mateDone(2))], limits)).toBe(1);
  });

  it('gives the parts of one that failed to the first agent, after its own', () => {
    const failed = play(atWork(3), mate(2, { kind: 'failed', run: 3, why: 'it can not be done', proof: [] }));
    expect(failed.state.kind).toBe('running');
    const next = play(failed, ownDone(2));
    expect(nextJob(teamAtWork(next)!)).toEqual({ kind: 'rest', mates: [2] });
    const taken = play(next, start, ownDone(5));
    expect(stateOf(taken, 2)).toEqual({ kind: 'taken', why: 'it can not be done' });
    expect(isWhole(teamAtWork(play(taken, mateDone(3), { kind: 'mate-joined', mate: 3 }))!)).toBe(true);
  });

  it('tries one that crashed once more, and waits for the usage limit, as for one agent', () => {
    const broke = play(atWork(), mate(2, { kind: 'broke', run: 3, why: 'gone', proof: [] }));
    expect(stateOf(broke, 2)).toEqual({ kind: 'paused', until: RETRY_AFTER_MS, why: 'gone' });
    const again = apply(broke, mate(2, { kind: 'started' }), RETRY_AFTER_MS);
    expect(stateOf(play(again, mate(2, { kind: 'broke', run: 4, why: 'gone again', proof: [] })), 2)).toEqual({ kind: 'failed', why: 'gone again' });
    expect(stateOf(play(atWork(), mate(2, { kind: 'limit-hit', run: 3, until: 9 })), 2)).toEqual({ kind: 'paused', until: 9 });
    expect(stateOf(play(planned(), split(2), mate(2, { kind: 'place-failed', why: 'no room on the disk' })), 2)).toEqual({ kind: 'failed', why: 'no room on the disk' });
  });

  it('keeps the finished work of the others when the first one fails', () => {
    const failed = play(atWork(3), mateDone(2), { kind: 'failed', run: 2, why: 'no', proof: [] });
    expect(failed).toMatchObject({ step: 'do', state: { kind: 'ready' } });
    expect(nextJob(teamAtWork(failed)!)).toEqual({ kind: 'own' });
    const stopped = play(failed, start, { kind: 'failed', run: 5, why: 'no again', proof: [] });
    expect(stopped.state.kind).toBe('needs-you');
    expect(stateOf(stopped, 2).kind).toBe('finished');
    expect(stateOf(stopped, 3).kind).toBe('running');
    expect(teamAtWork(play(stopped, { kind: 'retried', why: '' }))).toBeDefined();
  });

  it('asks an agent to solve a clash, and stops for you after two tries in vain', () => {
    const clash = play(atWork(), ownDone(2), mateDone(2), { kind: 'mate-clashed', mate: 2, files: ['x.ts'], why: 'both changed x.ts' });
    expect(nextJob(teamAtWork(clash)!)).toEqual({ kind: 'clash', mate: 2 });
    // lgtm looks at it like at any other branch then, because its packages can be missing.
    const solved = play(clash, start, ownDone(4));
    expect(nextToJoin(teamAtWork(solved)!)!.number).toBe(2);
    expect(isWhole(teamAtWork(play(solved, { kind: 'mate-joined', mate: 2 }))!)).toBe(true);

    const once = play(clash, start, { kind: 'own-done', run: 4, done: done('tried'), unsolved: 'It is not merged' });
    expect(once.state.kind).toBe('ready');
    const twice = play(once, start, { kind: 'own-done', run: 5, done: done('tried'), unsolved: 'I can not' });
    expect(twice.state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('lgtm/task-1-2') });
    // You may have solved it yourself, so lgtm joins it first and asks an agent only when that fails again.
    expect(nextToJoin(teamAtWork(play(twice, { kind: 'retried', why: '' }))!)!.number).toBe(2);
  });

  it('ignores a late word of a run that ended', () => {
    const task = play(atWork(), mateDone(2), ownDone(2));
    for (const late of [mateDone(2), ownDone(2), mate(2, { kind: 'failed', run: 3, why: '', proof: [] }), mate(2, { kind: 'broke', run: 3, why: '', proof: [] }), mate(2, { kind: 'agent-asked', run: 3, questions: [{ question: 'x' }] })]) {
      expect(play(task, late)).toBe(task);
    }
  });

  it('ends with the task, and leaves what is not joined on its branch', () => {
    const gone = play(atWork(3), ownDone(2), mateDone(2), { kind: 'mate-joined', mate: 2 }, { kind: 'abandoned', why: 'no need' });
    expect(teamOf(gone)).toMatchObject({ over: true, mates: [{ state: { kind: 'joined' } }, { state: { kind: 'left' } }] });
    expect(chatsAtWork(gone)).toEqual([]);
    expect(play(gone, mateDone(3))).toBe(gone);
  });

  it('is over after the step, so a later try has one agent', () => {
    const joined = play(atWork(), ownDone(2), mateDone(2), { kind: 'mate-joined', mate: 2 }, { kind: 'passed', run: 2, why: '', proof: [], notDone: [] });
    const back = play(joined, start, { kind: 'failed', run: 4, why: 'a check failed', proof: [] });
    expect(back).toMatchObject({ step: 'do', state: { kind: 'ready' } });
    const again = play(back, start, { kind: 'launched', run: 5, agent: agent('later') });
    expect(agentsAtWork([again], limits)).toBe(1);
    expect(play(again, { kind: 'passed', run: 5, why: '', proof: [], notDone: [] }).step).toBe('check');
  });

  it('follows the parts of each of them', () => {
    const begun = play(atWork(), { kind: 'part-worked', part: 1, done: false }, { kind: 'part-worked', part: 2, done: false }, ownDone(2));
    expect(begun.partWork).toEqual({ p1: { startedAt: 0, doneAt: 0 }, p2: { startedAt: 0 } });
    expect(play(begun, { kind: 'part-worked', part: 2, done: true }).partWork!.p2).toEqual({ startedAt: 0, doneAt: 0 });
  });

  it('counts the parts of an agent that is done as done, also when it never said that it began them', () => {
    expect(play(atWork(), mateDone(2)).partWork).toEqual({ p2: { doneAt: 0 } });
    expect(play(atWork(), mateDone(2, { notDone: [{ text: 'sorting', part: 'p2' }] })).partWork).toBeUndefined();
    expect(play(atWork(), mateDone(2, { notDone: null })).partWork).toBeUndefined();
  });
});

describe('questions', () => {
  const ask = (run: number, question: string) => ({ kind: 'agent-asked' as const, run, questions: [{ question }] });

  it('of each agent have a number of their own, and the answer goes to the one that asked', () => {
    const both = play(atWork(), mate(2, ask(3, 'Which colour?')), ask(2, 'Which size?'));
    expect(openQuestionsOf(both).map(({ asker, number, question }) => [asker, number, question])).toEqual([['agent 1', 2, 'Which size?'], ['agent 2', 1, 'Which colour?']]);
    expect(questionOf(both)).toMatchObject({ asker: 'agent 1', number: 2 });
    expect(alertOf(both, 60_000, 0, [both])).toBe('amber');

    const answered = play(both, { kind: 'answered', question: 1, text: 'Red' });
    expect(answered.decisions).toMatchObject([{ id: 'd1', answers: 'Which colour?' }]);
    expect(stateOf(answered, 2)).toMatchObject({ asks: { open: [], heard: [{ decision: 1, answers: 1 }] } });
    // The other one waits too, so it hears what you decided meanwhile.
    expect(answered.state).toMatchObject({ asks: { open: [{ number: 2 }], heard: [{ decision: 1 }] } });
    expect(stateOf(play(answered, mate(2, { kind: 'given', run: 3, heard: 1 })), 2)).not.toHaveProperty('asks');
  });

  it('of one agent still reach you while the first has nothing to do', () => {
    const task = play(atWork(), ownDone(2), mate(2, ask(3, 'Which colour?')));
    expect(questionOf(task)).toMatchObject({ asker: 'agent 2', question: 'Which colour?' });
    expect(agentsAtWork([task], limits)).toBe(0);
    expect(() => play(task, { kind: 'answered', question: 7, text: 'x' })).toThrow('The open ones are 1');
    const decided = play(task, { kind: 'decided', text: 'Keep the old page' });
    expect(stateOf(decided, 2)).toMatchObject({ asks: { open: [{ number: 1 }], heard: [{ decision: 1, text: 'Keep the old page' }] } });
  });
});

describe('places for agents', () => {
  const other = (id: number) => play(createTask(id, { ...input, place: copy(`task-${id}`, 4800) }, 0), { kind: 'place-ready' });
  const waits = (task: Task, others: Task[], agentsAtOnce: number) => mateWaits(laneOf(task, 2)!, [task, ...others], { ...limits, agentsAtOnce }, 0);
  const begun = play(planned(), split(2), start, { kind: 'launched', run: 2, agent: agent('one') }, mate(2, { kind: 'place-ready' }));

  it('names the setting while there is none', () => {
    expect(waits(begun, [], 1)).toBe('one of the 1 agents at work to finish. "Agents at once" in Settings says how many may work');
    expect(waits(begun, [], 2)).toBeNull();
  });

  it('lets the next step of any other task go first, and never waits for ever', () => {
    expect(waits(begun, [other(5)], 2)).toContain('task 5, which gets the next free place');
    // None of its agents works, so it has the same right as the others.
    const alone = play(begun, ownDone(2));
    expect(waits(alone, [other(5)], 1)).toBeNull();
  });

  it('two swarms that wait for their own agents do not wait for each other', () => {
    const second = { ...play(begun, ownDone(2)), id: 5 };
    expect(waits(play(begun, ownDone(2)), [second], 1)).toBeNull();
    expect(waits(begun, [second], 2)).toBeNull();
  });

  it('starts nobody while the task needs you', () => {
    const stopped = play(begun, { kind: 'broke', run: 2, stop: true, why: 'x', proof: [] });
    expect(waits(stopped, [], 5)).toBe('you, because the task stopped');
  });
});

it('the story has one line for the step, from the first start to the last work that was joined', () => {
  let task = createTask(1, input, 0);
  const history: Parameters<typeof pathOf>[1] = [];
  const events = [{ kind: 'place-ready' }, { kind: 'swarm-set', most: 5 }, start, pass(1), split(2), start, mate(2, { kind: 'place-ready' }), mate(2, { kind: 'started' }), ownDone(2), mate(2, { kind: 'failed', run: 3, why: 'no', proof: [] })] as TaskEvent[];
  const go = (event: TaskEvent, at: number) => {
    const before = task;
    task = apply(before, event, at);
    const line = say(before, event, task);
    if (line) history.push({ ...line, at, kind: event.kind });
  };
  events.forEach((event, i) => go(event, i * 10));
  expect(pathOf(task, history, 'now').at(-1)).toMatchObject({ at: 50, go: { step: 'do', from: 50, went: 'now' } });
  go(start, 100);
  go(ownDone(4), 110);
  go({ kind: 'passed', run: 4, why: 'joined', proof: [], notDone: [] }, 120);
  expect(pathOf(task, history, 'now').filter(({ go: one }) => one?.step === 'do').map(({ go: one }) => one)).toEqual([{ step: 'do', from: 50, went: 'passed', to: 120 }]);
  expect(history.filter(({ went }) => went === 'well')).toHaveLength(2);
});

it('refuses a split that nobody asked for or at another step', () => {
  const plain = play(createTask(1, input, 0), { kind: 'place-ready' }, start, pass(1));
  expect(() => play(plain, split(2))).toThrow(NotAllowed);
  expect(() => play(planned(), start, split(2))).toThrow(NotAllowed);
  expect(play(planned(), { kind: 'not-split', why: 'one group' }).swarm).toMatchObject({ split: { why: 'one group' } });
});
