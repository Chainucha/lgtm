import { expect, test } from 'vitest';
import type { Go } from '../../core/path.ts';
import { READY_MADE } from '../../core/ready-made.ts';
import type { Helper } from '../../host/host.ts';
import type { Review, SessionLine } from '../api.ts';
import { countWords, partGraphOf } from './graph.ts';

const MIN = 60_000;
const NOW = 100 * 24 * 60 * MIN;
const ago = (minutes: number) => NOW - minutes * MIN;
const loop = READY_MADE.build!.steps;

type Seen = Parameters<typeof partGraphOf>[0];
type Part = Seen['parts'][number];
const part = (number: number, more: Partial<Part> = {}): Part => ({ id: `p${number}`, name: `part ${number}`, risk: 'low', changesDatabase: false, approved: false, ...more });
const after = (...numbers: number[]) => ({ after: numbers.map((number) => `p${number}`) });
/** Part 1 comes first, then 2 and 3 beside each other, then 4. */
const FOUR = [part(1), part(2, after(1)), part(3, after(1)), part(4, after(2, 3))];

const helper = (id: string, parts: number[], more: Partial<Helper> = {}): Helper => ({
  id, parent: null, type: 'coder', about: `about ${id}`, model: null, startedAt: ago(9), heardAt: NOW, state: 'working', ...(parts.length && { mark: { task: 10, parts } }), ...more,
});
const chat = (helpers: Helper[] = [], more: Partial<SessionLine> = {}): SessionLine => ({
  id: 'c', project: 'shop', workspace: '', branch: '', title: '', asked: '', said: '', doing: '', state: 'working', since: ago(30), open: true, task: 10, step: null, where: 'orca', folder: '', private: false, helpersPrivate: false,
  helpers, helperCount: { working: 0, done: 0 }, helpersUnreadable: false, ...more,
});

type More = Partial<Omit<Seen, 'inShort'>> & { inShort?: Partial<Seen['inShort']>; left?: Seen['inShort']['notDone']['said'] };
const went = (step: string, from: number, to: number): Go => ({ step, went: 'passed', from: ago(from), to: ago(to) });
const line = (go: Go, why = '') => ({ at: go.from, what: '', why, proof: [], go });
/** The task at one of its steps. After Do the work was handed over, and `left` is what the worker says it left out. */
function at(step: string, parts: Part[], { inShort, left = [], ...more }: More = {}): Seen {
  const now = loop.findIndex(({ id }) => id === step);
  const isOver = now > 1;
  return {
    id: 10, parts, loop, state: step === 'you' ? 'your-turn' : 'running', open: true, yourTurn: step === 'you', alert: 'grey', question: null,
    steps: loop.map(({ name, who }, i) => ({ name, who, state: i < now ? 'past' : i === now ? 'now' : 'next' })),
    path: [...(now ? [line(went('plan', 40, 34), 'Four parts')] : []), ...(isOver ? [line(went('do', 34, 5))] : []), line({ step, went: 'now', from: ago(isOver ? 5 : now ? 22 : 40) })],
    ...more,
    inShort: {
      done: isOver ? { text: 'It works', by: 'Your terminal' } : { text: '', by: null }, checked: { text: '', went: null },
      notDone: { text: '', said: isOver ? left : null, unproven: [] }, needed: { text: 'Nothing now', kind: null }, again: false, ...inShort,
    },
  };
}
const ended = (parts: Part[], more: More = {}) => at('review', parts, { state: 'done', open: false, ...more, steps: loop.map(({ name, who }) => ({ name, who, state: 'past' })) });
const graph = (seen: Seen, chats: SessionLine[] | null = [chat()]) => partGraphOf(seen, chats, NOW);
const statesIn = (seen: Seen, chats?: SessionLine[] | null) => graph(seen, chats).parts.map(({ state }) => state);

const AT_WORK = at('do', [part(1, { startedAt: ago(22), doneAt: ago(8) }), part(2, { ...after(1), startedAt: ago(7) }), FOUR[2]!, FOUR[3]!]);

test('The graph shows the parts of a task with an arrow from each part to the ones that come after it', () => {
  const { parts, arrows } = graph(AT_WORK);
  expect(parts.map(({ number, name }) => `${number} ${name}`)).toEqual(['1 part 1', '2 part 2', '3 part 3', '4 part 4']);
  expect(arrows.map(({ from, to }) => [from, to])).toEqual([[1, 2], [1, 3], [2, 4], [3, 4]]);
});

test('An agent that does the work stands on the part it began, and that part needs you while the agent does', () => {
  const agents = loop.map((step) => (step.id === 'do' ? { ...step, who: 'builder' } : step));
  const seen = (more: More = {}) => graph({ ...AT_WORK, loop: agents, ...more } as Seen, []);
  const second = ({ parts }: ReturnType<typeof graph>) => [parts[1]!.state, ...parts[1]!.workers.map(({ name, about, says }) => `${name}: ${about}. ${says}`)];
  expect(second(seen())).toEqual(['working', 'builder: Does this part itself. Working, 7 min']);
  expect(seen().whole.workers.map(({ name }) => name)).toEqual(['tech-lead']);
  expect(second(seen({ alert: 'amber' }))).toEqual(['waiting', 'builder: Does this part itself. Waits for you']);
  expect(seen({ parts: FOUR }).whole.workers.map(({ name, about }) => [name, about])).toEqual([['tech-lead', 'Plan: Four parts'], ['builder', 'Does the step Do']]);
});

test('Each part says whether it is done, at work or waiting, and which parts it waits for', () => {
  const { parts } = graph(AT_WORK, [chat([helper('a', [3])])]);
  expect(parts.map(({ state, notes }) => [state, ...notes])).toEqual([['done'], ['working'], ['working'], ['waiting', 'Needs parts 2 and 3 first.']]);
  expect(countWords(parts)).toBe('2 working, 1 waiting, 1 done');
});

test('An arrow is lit only when somebody works on the part it leads to', () => {
  const lit = (seen: Seen, helpers: Helper[] = []) => graph(seen, [chat(helpers)]).arrows.filter((one) => one.lit).map(({ from, to }) => `${from}-${to}`);
  expect(lit(AT_WORK)).toEqual(['1-2']);
  expect(lit(AT_WORK, [helper('a', [3])])).toEqual(['1-2', '1-3']);
  expect(lit(at('do', [part(1, { doneAt: ago(1) }), FOUR[1]!, FOUR[2]!, FOUR[3]!]))).toEqual([]);
});

test('A finished task has no lit arrows and no part at work', () => {
  const seen = ended(FOUR);
  const chats = [chat([helper('a', [4])], { task: null })];
  expect(graph(seen, chats).arrows.some(({ lit }) => lit)).toBe(false);
  expect(statesIn(seen, chats)).toEqual(['done', 'done', 'done', 'done']);
});

test('Every helper stands on the part it works on, also when two work on one part or one works on two', () => {
  const { parts, whole } = graph(AT_WORK, [chat([helper('a', [3]), helper('b', [3], { state: 'finished', startedAt: ago(20), heardAt: ago(6) }), helper('c', [1, 2]), helper('d', [])])]);
  expect(parts.map(({ workers }) => workers.map(({ key }) => key))).toEqual([['terminal', 'c'], ['terminal', 'c'], ['a', 'b'], []]);
  expect(parts[2]!.workers.map(({ name, about, says }) => [name, about, says])).toEqual([['coder', 'about a', 'Working, 9 min'], ['coder', 'about b', 'Done, took 14 min']]);
  expect(whole.workers.map(({ key }) => key)).toEqual(['agent plan', 'd']);
});

test('A helper that another helper started stands on the same part', () => {
  const { parts, whole } = graph(AT_WORK, [chat([helper('a', [3]), helper('under', [], { parent: 'a' }), helper('lost', [], { parent: 'nobody' })])]);
  expect(parts[2]!.workers.map(({ key }) => key)).toEqual(['a', 'under']);
  expect(whole.workers.map(({ key }) => key)).toEqual(['agent plan', 'lost']);
});

test('Work of your own terminal shows on the part it began, and on the whole task when it named no part', () => {
  const [first, second] = graph(AT_WORK).parts;
  expect([first, second].map((one) => one!.workers.map(({ name, says }) => `${name}: ${says}`))).toEqual([['Your terminal: Done, took 14 min'], ['Your terminal: Working, 7 min']]);
  const { parts, whole } = graph(at('do', FOUR));
  expect(parts.flatMap(({ workers }) => workers)).toEqual([]);
  expect(whole.workers.map(({ name, about, says }) => [name, about, says])).toEqual([['tech-lead', 'Plan: Four parts', 'Done, took 6 min'], ['Your terminal', 'Does the step Do', 'Working, 22 min']]);
});

test('With several agents a part is at work while its agent is, also when the first agent is done already', () => {
  const agents = loop.map((step) => (step.id === 'do' ? { ...step, who: 'builder' } : step));
  const line = (number: number, state: 'works' | 'done') => ({ number, parts: [`part ${number}`], says: '', state });
  const swarm = { step: 'do', most: 3, offers: 3, locked: 'over', kept: [], outside: [], agents: [line(1, 'done'), line(2, 'works')] };
  const { parts } = graph(at('do', [part(1, { doneAt: ago(3) }), part(2, { startedAt: ago(9) }), part(3)], { loop: agents, state: 'ready', agents: { of: 2, atWork: 1 }, swarm }));
  expect(parts.map(({ state, notes }) => [state, ...notes])).toEqual([['done'], ['working'], ['waiting']]);
});

test('A high-risk part needs you until it has its own yes', () => {
  const high = part(1, { risk: 'high', changesDatabase: true });
  const yes = { inShort: { needed: { text: 'Your yes, or what should be different', kind: 'yes' as const } } };
  const { parts, whole } = graph(at('you', [high, part(2, after(1))], yes));
  expect(parts.map(({ state, notes }) => [state, ...notes])).toEqual([['needs', 'Waits for its own yes from you.'], ['done', 'lgtm no longer knows who worked on it.']]);
  expect(whole.needs).toBe('Your yes, or what should be different');
  expect(statesIn(at('you', [{ ...high, approved: true }, part(2)], yes))).toEqual(['done', 'done']);
});

test('A question shows on the whole task and never on a part, because lgtm can not know which part it is about', () => {
  const asks = { ...AT_WORK, question: 'Which one?', alert: 'amber' as const, inShort: { ...AT_WORK.inShort, needed: { text: 'Which one?', kind: 'answer' as const } } };
  expect(graph(asks, [chat([], { state: 'finished' })])).toMatchObject({ whole: { needs: 'Which one?' }, parts: [{ state: 'done' }, { state: 'waiting', notes: ['Begun, not finished yet.'], workers: [{ says: 'Waits for you' }] }, {}, {}] });
  expect(statesIn(asks, [chat([], { state: 'working' })])[1]).toBe('working');
  expect(graph(AT_WORK, [chat([], { state: 'waiting' })]).whole.needs).toBe('Its chat waits for you in the terminal');
  expect(graph(AT_WORK).whole.needs).toBeNull();
});

test('A task that stopped shows no work, and says on the whole task what it needs', () => {
  const { parts, arrows, whole } = graph({ ...AT_WORK, state: 'needs-you', alert: 'red', inShort: { ...AT_WORK.inShort, needed: { text: 'Try again, or abandon the task', kind: 'try again' } } });
  expect(parts.map(({ state }) => state)).toEqual(['done', 'waiting', 'waiting', 'waiting']);
  expect(arrows.some(({ lit }) => lit)).toBe(false);
  expect(whole.needs).toBe('Try again, or abandon the task');
});

test('A part keeps its state when its helpers are gone, and the page says that they are no longer known', () => {
  const helpers = [helper('a', [1, 2, 3, 4], { state: 'finished' })];
  for (const seen of [at('check', FOUR), at('you', [part(1, { risk: 'high' }), ...FOUR.slice(1)]), at('do', [part(1, { doneAt: ago(2) }), ...FOUR.slice(1)]), ended(FOUR)]) {
    expect(statesIn(seen, [])).toEqual(statesIn(seen, [chat(helpers)]));
    expect(graph(seen, [chat(helpers)]).whole.note).toBe('');
    expect(graph(seen, []).whole.note).toBe(`${seen.open ? 'The chat of this task is closed' : 'This task has ended'}, so lgtm no longer knows its helpers.`);
  }
  expect(graph(at('check', FOUR), [chat()]).parts[0]!.notes).toEqual(['lgtm no longer knows who worked on it.']);
  expect(graph(at('check', FOUR), null).whole.note).toBe('');
});

test('After the work is handed over, a part is done unless the worker left it out, and then it says why', () => {
  const { parts } = graph(at('check', FOUR, { left: [{ part: 'p4', text: 'No time' }, { text: 'No Thai text' }] }));
  expect(parts.map(({ state }) => state)).toEqual(['done', 'done', 'done', 'left']);
  expect(parts[3]!.notes).toEqual(['The worker left this out: No time']);
});

test('When a task comes back to the worker, a part is at work again once somebody begins it', () => {
  const back = { inShort: { done: { text: 'It works', by: 'Your terminal' }, notDone: { text: '', said: [], unproven: [] }, again: true } };
  expect(statesIn(at('do', FOUR, back))).toEqual(['done', 'done', 'done', 'done']);
  expect(statesIn(at('do', [FOUR[0]!, { ...FOUR[1]!, startedAt: ago(1) }, FOUR[2]!, FOUR[3]!], back))).toEqual(['done', 'working', 'done', 'done']);
});

test('A task saved before lgtm kept parts apart still opens, and does not claim that its parts are finished', () => {
  const { parts, arrows } = graph(at('check', [part(1), part(2)], { left: null }));
  expect(arrows).toEqual([]);
  expect(parts.map(({ state, notes }) => [state, ...notes])).toEqual(Array(2).fill(['unknown', 'The worker did not say if it is finished.']));
  expect(statesIn(ended([part(1)], { left: null }))).toEqual(['done']);
});

test('A task without parts shows the agents and helpers of the whole task', () => {
  const { parts, arrows, whole } = graph(at('review', []), [chat([helper('a', [])])]);
  expect([parts, arrows]).toEqual([[], []]);
  expect(whole.workers.map(({ name, says }) => [name, says])).toEqual([['tech-lead', 'Done, took 6 min'], ['code-reviewer', 'Working, 5 min'], ['coder', 'Working, 9 min']]);
});

test('A review whose work you sent back is done, and did not fail', () => {
  const sentBack: Go = { step: 'review', went: 'sent back', from: ago(12), to: ago(6), back: 'do' };
  const seen = at('do', FOUR, { path: [line(went('plan', 40, 34)), line(went('review', 20, 12), 'It works'), line(sentBack), line({ step: 'do', went: 'now', from: ago(6) })] });
  expect(graph(seen).whole.workers.find(({ name }) => name === 'code-reviewer')).toMatchObject({ state: 'done', says: 'Done, took 8 min' });
});
