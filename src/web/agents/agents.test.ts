import { expect, test } from 'vitest';
import type { Helper } from '../../host/host.ts';
import { Offline, type SessionLine, type TaskLine } from '../api.ts';
import { cardsOf } from '../board/cards.ts';
import { groupWork } from '../work.ts';
import type { Tree } from '../shell/blocks.ts';
import { agentsOf, atWorkIn, drawingOf, firstRows, freshChats, goneFrom, hiddenWords, hold, howManyWords, modelName, moreAbout, nobodyWords, overWords, type Part, type Row, timeWords } from './agents.ts';

const MIN = 60_000;
const NOW = 100 * 24 * 60 * MIN;
const ago = (minutes: number) => NOW - minutes * MIN;
const helper = (id: string, more: Partial<Helper> = {}): Helper => ({ id, parent: null, type: 'Explore', about: `about ${id}`, model: null, startedAt: ago(9), heardAt: NOW, state: 'working', ...more });
const chat = (id: string, { helpers = [], ...more }: Partial<SessionLine> = {}): SessionLine => ({
  id, project: 'shop', workspace: '', branch: 'main', title: id, asked: '', said: '', doing: '', state: 'working', since: ago(10), open: true, task: null, step: null, where: 'orca', folder: '', private: false, helpersPrivate: false,
  helpers, helperCount: { working: helpers.filter(({ state }) => state === 'working').length, done: helpers.filter(({ state }) => state === 'finished').length }, helpersUnreadable: false, ...more,
});
const task = (id: number, more: Partial<TaskLine> = {}): TaskLine => ({
  id, title: `t${id}`, project: 'shop', now: '', alert: 'grey', open: true, changedAt: NOW, team: 'Build', state: 'running', heardAt: null, asks: false, untold: false, proven: null, decisions: 0, after: [], picture: null, wide: null,
  steps: [{ name: 'Do', who: 'main', state: 'past' }, { name: 'Code review', who: 'code-reviewer', state: 'now' }], ...more,
});
const view = (chats: SessionLine[], tasks: TaskLine[] = [], missing: string[] = []) => agentsOf(cardsOf(groupWork(tasks, chats, NOW)), missing, NOW);
const names = (rows: Row[]): unknown[] => rows.map(({ helper, rows }) => (rows.length ? [helper.id, names(rows)] : helper.id));
const only = (more: Partial<SessionLine>) => view([chat('a', more)]).live[0]!;
const done = { state: 'finished' } as const;

test('open are the chats that wait, work, or have a helper at work, and the rest of the last day is folded', () => {
  const { live, earlier } = view([
    chat('works', { since: ago(12) }),
    chat('waits', { state: 'waiting' }),
    chat('long', { since: ago(48) }),
    chat('goes on', { state: 'finished', since: ago(3), helpers: [helper('h', { startedAt: ago(4) })] }),
    chat('finished', { state: 'finished', since: ago(30) }),
    chat('looked at', { state: 'idle', since: ago(60) }),
    chat('silent', { state: 'idle', since: ago(90), helpers: [helper('s', { state: 'silent' })] }),
    chat('old', { state: 'idle', since: ago(25 * 60) }),
  ]);
  expect(live.map(({ key, status, alert }) => `${key}: ${status}, ${alert}`)).toEqual(['waits: Waits in the terminal, amber', 'long: Working, grey', 'works: Working, grey', 'goes on: Waits for 1 helper, grey']);
  expect(earlier.map(({ key, status }) => `${key}: ${status}`)).toEqual(['finished: Finished, not looked at yet', 'looked at: Looked at', 'silent: Looked at']);
});

test('the page says how many wait and work', () => {
  const words = (...states: SessionLine['state'][]) => howManyWords(view(states.map((state, i) => chat(`${i}`, { state }))).live);
  expect([words('working', 'waiting', 'working'), words('waiting', 'waiting'), words('working')]).toEqual(['1 waits for you, 2 at work', '2 wait for you', '1 at work']);
});

test('a finished helper is folded, unless one below it goes on', () => {
  const { rows, over } = only({ helpers: [helper('late', { startedAt: ago(1) }), helper('early'), helper('parent', done), helper('child', { parent: 'parent' }), helper('leaf', { ...done, parent: 'early', startedAt: ago(8) }), helper('first', { ...done, startedAt: ago(20) })] });
  expect(names(rows)).toEqual(['early', ['parent', ['child']], 'late']);
  expect(over.map(({ id }) => id)).toEqual(['first', 'leaf']);
});

test('a missing parent, a helper that started itself and a circle still show every helper once', () => {
  const { rows } = only({ helpers: [helper('lost', { parent: 'nobody' }), helper('self', { parent: 'self' }), helper('a', { parent: 'b' }), helper('b', { parent: 'a' }), helper('under', { parent: 'a' })] });
  expect(names(rows)).toEqual(['lost', 'self', ['a', ['under']], 'b']);
});

test('helpers without a sign of life stand below those at work', () => {
  expect(names(only({ helpers: [helper('quiet', { state: 'silent', startedAt: ago(50) }), helper('busy')] }).rows)).toEqual(['busy', 'quiet']);
});

test('a helper of a chat you interrupted has stopped, unless it was heard after that', () => {
  const block = only({ state: 'stopped', since: ago(5), helpers: [helper('cut', { heardAt: ago(5) }), helper('alive', { heardAt: ago(1) })] });
  expect([names(block.rows), overWords(block.over), block.status]).toEqual([['alive'], '1 helper stopped', 'Waits for 1 helper']);
  expect(view([chat('a', { state: 'stopped', since: ago(5), helpers: [helper('cut', { heardAt: ago(5) })] })]).live).toEqual([]);
});

test('when the agent of a step asks you, your terminal is still the one that started it', () => {
  const chats = [chat('agent', { task: 3, step: 'Code review', state: 'waiting' }), chat('main', { task: 3, state: 'idle' })];
  const { head, session, rows } = view(chats, [task(3)]).live[0]!;
  expect([head.id, session.id, names(rows)]).toEqual(['main', 'agent', ['agent']]);
});

test('all chats of a task are one block, with the agent of the step as a helper', () => {
  const chats = [
    chat('agent', { task: 3, step: 'Code review', since: ago(5), helpers: [helper('below')] }),
    chat('main', { task: 3, state: 'idle', since: ago(600), helpers: [helper('mine', { startedAt: ago(7) })] }),
  ];
  const [block, ...others] = view(chats, [task(3)]).live;
  expect(others).toEqual([]);
  expect(block).toMatchObject({ title: 't3', place: 'shop, task 3, Code review', status: 'Waits for 3 helpers', session: { id: 'main' }, at: ago(9) });
  expect(names(block!.rows)).toEqual(['mine', ['agent', ['below']]]);
  expect(block!.rows[1]!.helper).toMatchObject({ type: 'code-reviewer', about: 'Does the step Code review' });
});

test('the button of a task goes to the agent that waits for you', () => {
  const chats = [chat('main', { task: 3 }), chat('agent', { task: 3, step: 'Code review', state: 'waiting', since: ago(2) })];
  expect(view(chats, [task(3)]).live[0]).toMatchObject({ alert: 'amber', status: 'Waits in the terminal', session: { id: 'agent' }, at: ago(2) });
});

test('of a private chat there are only numbers', () => {
  const block = only({ private: true, helpersPrivate: true, title: '', state: 'finished', helperCount: { working: 1, done: 2 } });
  expect(block).toMatchObject({ title: 'Private chat', place: '', status: 'Waits for 1 helper', rows: [], hidden: { working: 1, done: 2 } });
  expect([hiddenWords({ working: 1, done: 2 }), hiddenWords({ working: 0, done: 1 })]).toEqual(['3 helpers, 1 at work', '1 helper finished']);
});

test('a private chat that works on a task shows its helpers under the task', () => {
  const block = view([chat('main', { task: 3, private: true, title: '', helpers: [helper('coder')] })], [task(3)]).live[0]!;
  expect(block).toMatchObject({ title: 't3', hidden: null, rows: [{ helper: { id: 'coder' } }] });
});

test('the header counts who works, not who waits for you', () => {
  const chats = [chat('a'), chat('b', { state: 'waiting' }), chat('c', { state: 'idle' }), chat('d', { state: 'idle', helpers: [helper('h')] }), chat('main', { task: 3 }), chat('agent', { task: 3 })];
  expect(atWorkIn(groupWork([task(3)], chats, NOW))).toBe(3);
});

test('after a minute without an answer, chats that may have ended are no longer counted', () => {
  const value = [chat('in'), chat('out', { where: 'editor' })];
  const ids = (problem: Error | null, at: number) => freshChats({ value, problem, at }, NOW).map(({ id }) => id);
  expect(ids(new Error('Orca gave no answer'), NOW - 50_000)).toEqual(['in', 'out']);
  expect(ids(new Error('Orca gave no answer'), NOW - 70_000)).toEqual(['out']);
  expect(ids(new Offline(), NOW - 70_000)).toEqual([]);
  expect(ids(null, 0)).toEqual(['in', 'out']);
});

const keys = ({ live, added }: ReturnType<typeof view>) => [live, added].map((all) => all.map(({ key }) => key));

test('while you point at the list nothing comes, goes or changes place, and only the words are new', () => {
  const before = view([chat('a', { since: ago(20), helpers: [helper('1'), helper('2', { startedAt: ago(8) }), helper('0', done)] }), chat('b')]);
  const after = view([chat('b', { state: 'waiting' }), chat('a', { since: ago(20), helpers: [helper('1', done), helper('2', { startedAt: ago(8) }), helper('0', done), helper('new')] }), chat('new', { since: ago(1) })], [], ['Orca does not answer']);
  const held = hold(before, after);
  expect(keys(held)).toEqual([['a', 'b'], ['new']]);
  expect(names(held.live[0]!.rows)).toEqual(['1', '2']);
  expect(held.live[0]!.rows[0]!.helper.state).toBe('finished');
  expect(held.live[0]).toMatchObject({ news: 1, over: [{ id: '0' }] });
  expect(held.live[1]!.status).toBe('Waits in the terminal');
  expect(held.missing).toEqual([]);
  expect(hold(held, after)).toEqual(held);
  expect([...goneFrom(held, after)]).toEqual(['1']);
});

test('a chat that ends while you point at it stays, and says how it ended', () => {
  const before = view([chat('done', { helpers: [helper('1')] }), chat('gone', { where: 'terminal', open: false, helpers: [helper('2')] })]);
  const after = view([chat('done', { state: 'finished', since: NOW, helpers: [helper('1', done)] })]);
  const held = hold(before, after);
  expect(held.live.map(({ key, status, rows }) => [key, status, rows[0]!.helper.state])).toEqual([['done', 'Finished, not looked at yet', 'finished'], ['gone', 'Ended', 'stopped']]);
  expect([...goneFrom(held, after)]).toEqual(['done', '1', 'gone', '2']);
});

test('lgtm closes the agent of a step when it is ready, so it does not count as stopped', () => {
  const main = chat('main', { task: 3 });
  const before = view([main, chat('agent', { task: 3, step: 'Code review' })], [task(3)]);
  expect(hold(before, view([main], [task(3)])).live[0]!.rows[0]!.helper.state).toBe('finished');
});

test('the first rows of a long tree keep their parents', () => {
  const { rows } = only({ helpers: [helper('1'), helper('2', { parent: '1' }), helper('3', { parent: '2' }), helper('4', { startedAt: ago(1) })] });
  const { rows: first, more } = firstRows(rows, 2);
  expect([names(first), more]).toEqual([[['1', ['2']]], 2]);
  expect(firstRows(rows, 8)).toEqual({ rows, more: 0 });
});

const arrows = ({ key, children }: Tree<Part>): string[] => children.flatMap((child) => [`${key} -> ${child.key}`, ...arrows(child)]);

test('a chat has an arrow to each helper it started, and each helper to its own helpers', () => {
  const block = only({ helpers: [helper('coder'), helper('explorer', { parent: 'coder' }), helper('reader', { parent: 'explorer' }), helper('researcher', { startedAt: ago(1) })] });
  expect(arrows(drawingOf(block, 8))).toEqual(['a -> coder', 'coder -> explorer', 'explorer -> reader', 'a -> researcher']);
});

test('what is finished, left out or private is one block each, straight from the chat', () => {
  const block = only({ helpers: [helper('1'), helper('2', { parent: '1' }), helper('3', { startedAt: ago(1) }), helper('4', done), helper('5', done)] });
  const drawing = drawingOf(block, 2);
  expect(arrows(drawing)).toEqual(['a -> 1', '1 -> 2', 'a -> more a', 'a -> over a']);
  expect(drawing.children.slice(1).map(({ item }) => item)).toMatchObject([{ more: 1, atWork: true }, { over: [{ id: '4' }, { id: '5' }] }]);
  expect(arrows(drawingOf(only({ private: true, helpersPrivate: true, helperCount: { working: 1, done: 2 } }), 8))).toEqual(['a -> counted a']);
});

test('the time of a helper says what is going on', () => {
  const words = (more: Partial<Helper>, folded = false) => Object.values(timeWords({ ...helper('h'), ...more }, NOW, folded)).join('');
  expect(words({ startedAt: ago(4) })).toBe('at work for 4 min');
  expect(words({ startedAt: NOW + 500 })).toBe('just started');
  expect(words({ state: 'silent', heardAt: ago(22) })).toBe('No sign of life for 22 min');
  expect([words({ ...done, heardAt: ago(6) }), words({ ...done, heardAt: ago(6) }, true), words({ ...done, heardAt: ago(9) }, true)]).toEqual(['Finished', 'took 3 min', 'took less than a minute']);
});

test('an open block tells the model and the times', () => {
  expect(moreAbout({ ...helper('h', { model: 'claude-opus-5-6', heardAt: ago(2) }) }, NOW)).toMatch(/^Opus 5\.6\. Started at .*\. Last sign of life 2 min ago\.$/);
  expect(moreAbout({ ...helper('h'), heardAt: null }, NOW)).toMatch(/^Started at [^.]*\.$/);
  expect(['claude-haiku-4-5-20251001', 'us.anthropic.claude-sonnet-5-v1:0', 'haiku', 'claude-opus-5-6[1m]', 'gemini-4'].map(modelName)).toEqual(['Haiku 4.5', 'Sonnet 5', 'Haiku', 'Opus 5.6', 'gemini-4']);
});

test('nobody at work is only said of where lgtm can look', () => {
  expect([nobodyWords(false, true), nobodyWords(true, true), nobodyWords(false, false), nobodyWords(true, false)]).toEqual(['Nobody is working', 'Nobody is working outside Orca', 'Nobody is working in Orca', "lgtm can't tell who is working"]);
});
