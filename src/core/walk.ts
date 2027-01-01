import { isBeforeYou, LGTM, looksAfterYou, type Loop } from './loop.ts';
import { HELP } from './help.ts';
import type { Place } from './place.ts';
import { helpOf } from './rounds.ts';
import { apply, createTask, isOpen, mayAskForNames, NotAllowed, type Part, roundsNow, stepOf, type Task, type TaskEvent } from './task.ts';

/** One yes of yours. `part` is the name of what you approved, because another plan uses the same ids for other work. */
export type Yes = { part?: string; commit?: string; alone: boolean };
/** What can turn up on the way: the plans an agent can write, and the commits you can approve with the risky changes lgtm finds in each. */
export type Scene = { plans: Part[][]; commits: { commit?: string; found: Part[] }[] };
/** `said` holds every yes of yours that still counts after the move. */
export type Move = { from: Task; event: TaskEvent; to: Task; said: Yes[] };

const AT = 0;
const PLACE: Place = { kind: 'normal', folder: 'f' };
const PLAIN: Scene = { plans: [], commits: [{ found: [] }] };

type Answer = Extract<TaskEvent, { run: number; why: string } | { kind: 'limit-hit' }>;

const answers = (run: number): Answer[] => [
  { kind: 'broke', run, why: '', proof: [], stop: true },
  { kind: 'passed', run, why: '', proof: [] },
  { kind: 'remarked', run, why: '', proof: [], list: [''] },
  { kind: 'failed', run, why: '', proof: [] },
  { kind: 'broke', run, why: '', proof: [] },
  { kind: 'misnamed', run, why: '', proof: [] },
  { kind: 'limit-hit', run, until: AT },
];

function canAnswer(task: Task, answer: Answer): boolean {
  const step = stepOf(task);
  // Only what lgtm does after your yes can meet something that you have to solve first.
  if (answer.kind === 'broke' && answer.stop) return step.does !== undefined && step.does !== 'judge';
  if (answer.kind === 'remarked') return looksAfterYou(task.loop, task.step);
  return answer.kind !== 'misnamed' || (step.who === LGTM && mayAskForNames(task));
}

function nextAnswers(task: Task): TaskEvent[] {
  const { state, approvedCommit } = task;
  if (state.kind === 'away') {
    const { run } = state;
    return [
      ...answers(run), { kind: 'failed', run, why: '', proof: [], change: true }, { kind: 'overtaken', run, why: '' }, { kind: 'closed', run, why: '' },
      { kind: 'looked', run, says: '', asks: !state.asks },
    ];
  }
  if (state.kind !== 'running') return [];
  const own = answers(state.run).filter((answer) => canAnswer(task, answer));
  if (stepOf(task).does === 'merge') return [...own, { kind: 'overtaken', run: state.run, why: '' }, { kind: 'pushing', run: state.run }, { kind: 'pushed', run: state.run }, { kind: 'sent-away', run: state.run, did: '', says: '', asks: false }];
  if (stepOf(task).does !== 'test-together' || !approvedCommit) return own;
  return [...own, { kind: 'passed', run: state.run, why: '', proof: [], testedCommit: `tested ${approvedCommit}` }];
}

function lateAnswers({ state, runs }: Task): TaskEvent[] {
  const run = state.kind === 'running' || state.kind === 'away' ? runs - 1 : runs;
  return run > 0 ? [...answers(run), { kind: 'overtaken', run, why: '' }, { kind: 'closed', run, why: '' }, { kind: 'went-out', run, why: '' }, { kind: 'pushing', run }, { kind: 'pushed', run }] : [];
}

/** A yes to nothing, to each part on its own, and to all of them at once. */
function yeses({ parts }: Task, { commits }: Scene): TaskEvent[] {
  return commits.flatMap(({ commit, found }) => {
    const ids = [...parts, ...found].map(({ id }) => id);
    return [[], ...ids.map((id) => [id]), ...(ids.length > 1 ? [ids] : [])].map((chosen): TaskEvent => ({ kind: 'approved', parts: chosen, found, ...(commit && { commit }) }));
  });
}

/** What the walk tries. Most of it makes no sense in most states, and the rules must refuse it there. If the walk left it out, it would hide a missing rule. */
function events(task: Task, scene: Scene): TaskEvent[] {
  return [
    ...lateAnswers(task),
    ...scene.plans.map((parts): TaskEvent => ({ kind: 'parts-set', parts })),
    ...yeses(task, scene),
    { kind: 'let-in', place: PLACE },
    { kind: 'sorted', turn: 2 },
    { kind: 'started' },
    { kind: 'over-limit', used: 2, limit: 1 },
    ...(task.state.kind === 'needs-you' && task.state.over ? [{ kind: 'limit-set' as const, limit: null }, { kind: 'limit-lifted' as const, limit: null }, { kind: 'one-more-step' as const }] : []),
    { kind: 'changes-requested', why: '' },
    { kind: 'went-on' },
    { kind: 'retried', why: '' },
    { kind: 'retried', why: '', change: true },
    // You can abandon a task in any state, but that always ends it, so these are enough.
    ...(task.state.kind === 'queued' || task.state.kind === 'remarks' || task.state.kind === 'needs-you' || task.state.kind === 'away' ? [{ kind: 'abandoned' as const, why: '' }] : []),
    ...nextAnswers(task),
  ];
}

/** Your yeses, counted here and never read from `state.approved`. Otherwise the check would only agree with itself. */
function heard(said: Yes[], { parts }: Task, event: TaskEvent, to: Task): Yes[] {
  if (isBeforeYou(to.loop, to.step)) return [];
  if (event.kind !== 'approved') return said;
  const { parts: ids, commit, found = [] } = event;
  const at = { ...(commit && { commit }), alone: ids.length < 2 };
  const now: Yes[] = ids.length ? ids.map((id) => ({ part: [...parts, ...found].find((part) => part.id === id)!.name, ...at })) : [at];
  const all = [...said.filter((yes) => yes.commit === commit), ...now];
  // The order you said them in changes nothing, so it must not make another state.
  return [...new Map(all.map((yes) => [JSON.stringify(yes), yes]))].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, yes]) => yes);
}

function stateName({ state }: Task): string {
  if (state.kind === 'running' && state.again) return 'running, second try';
  if (state.kind === 'paused' && state.why !== undefined) return 'waits for a second try';
  if (state.kind === 'away' && state.asks) return 'away, needs you';
  if (state.kind === 'needs-you' && state.over) return 'needs-you, over the limit of tokens';
  return state.kind === 'needs-you' && state.unjudged ? 'needs-you, not judged' : state.kind;
}

export function label(task: Task): string {
  const { state, parts, approvedCommit, testedCommit } = task;
  const where = isOpen(task) ? `${stepOf(task).name} ${stateName(task)}` : state.kind;
  const more = Object.entries(task.fails).map(([id, n]) => `${id} failed ${n}`);
  if (task.oneMoreStep && isOpen(task)) more.push('one more step may start');
  if (task.namesAsked && isOpen(task)) more.push('asked for test names');
  const rounds = roundsNow(task).map((round) => { const help = helpOf(round); return `${stepOf(task, round.step).name}${help ? ` and asked ${HELP[help.rung].name}` : ''}`; });
  if (rounds.length && isOpen(task)) more.push(`failed rounds: ${rounds.join(', ')}`);
  if (parts.length) more.push(`parts: ${parts.map(({ name }) => name).join(' and ')}`);
  if (state.kind === 'your-turn' && state.approved.length) more.push(`approved so far: ${[...state.approved].sort().join(' and ')} at ${state.commit ?? 'no commit'}`);
  if (approvedCommit) more.push(`approved commit: ${approvedCommit}`);
  if (testedCommit) more.push(`tested commit: ${testedCommit}`);
  return more.length ? `${where} (${more.join(', ')})` : where;
}

/** Never true with rules that work. Without one guard a task can fail for ever, and the walk would then have no end. */
const hasFailedTooOften = (task: Task) => Object.entries(task.fails).some(([id, count]) => count > stepOf(task, id).tries);

/** Null when the rules refuse it. */
function tryMove(rules: typeof apply, task: Task, event: TaskEvent): Task | null {
  try {
    return rules(task, event, task.state.kind === 'paused' ? task.state.until : AT);
  } catch (error) {
    if (error instanceof NotAllowed) return null;
    throw error;
  }
}

/** Every move a task can make in a loop, each once. It begins in the queue, and a task that never was there goes the same ways from its first step on. A move with the same task on both sides changed nothing. */
export function walk(loop: Loop, scene: Scene = PLAIN, rules: typeof apply = apply): Move[] {
  const start = createTask(1, { project: 'p', title: 't', decisions: [], parts: [], loop, chat: { id: 'mine', pid: 7 }, place: { kind: 'none', folder: 'f' } }, AT, 1);
  const seen = new Set([label(start) + JSON.stringify([])]);
  const queue: { from: Task; before: Yes[] }[] = [{ from: start, before: [] }];
  const moves: Move[] = [];
  for (const { from, before } of queue) {
    for (const event of events(from, scene)) {
      const to = tryMove(rules, from, event);
      if (!to) continue;
      const said = heard(before, from, event, to);
      moves.push({ from, event, to, said });
      const key = label(to) + JSON.stringify(said);
      if (seen.has(key) || hasFailedTooOften(to)) continue;
      seen.add(key);
      queue.push({ from: to, before: said });
    }
  }
  return moves;
}
