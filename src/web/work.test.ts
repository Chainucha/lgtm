import { expect, test } from 'vitest';
import type { SessionLine, TaskLine } from './api.ts';
import { troubleLine } from './words.ts';
import { groupWork, howToFind, keepOrder, lineOf, missingChats, readable } from './work.ts';

const NOW = 100 * 24 * 3_600_000;
const task = (id: number, more: Partial<TaskLine> = {}): TaskLine => ({ id, title: `t${id}`, project: 'shop', now: '', alert: 'grey', open: true, changedAt: NOW - id, team: 'Build', state: 'running', steps: [], heardAt: null, asks: false, proven: null, decisions: 0, after: [], picture: null, ...more });
const chat = (id: string, more: Partial<SessionLine> = {}): SessionLine => ({
  id, project: 'shop', workspace: '', branch: '', title: id, asked: '', said: '', state: 'idle', since: NOW - 1000, open: true, task: null, step: null, where: 'orca', folder: '', private: false, helpersPrivate: false, helpers: [], helperCount: { working: 0, done: 0 }, helpersUnreadable: false, ...more,
});
const keys = (tasks: TaskLine[], sessions: SessionLine[]) => {
  const { needsYou, finished, working, older } = groupWork(tasks, sessions, NOW);
  return { needsYou, finished, working, older, ...Object.fromEntries(Object.entries({ needsYou, finished, working, older }).map(([name, items]) => [name, items.map(({ key }) => key)])) };
};

test('a chat on an open task has no row of its own', () => {
  expect(keys([task(1)], [chat('a', { task: 1, state: 'working' })])).toMatchObject({ working: ['task 1'], older: [] });
});

test('a task moves to "needs you" when its chat waits, also when lgtm did not notice', () => {
  expect(keys([task(1)], [chat('a', { task: 1, state: 'waiting' })])).toMatchObject({ needsYou: ['task 1'], working: [] });
});

test('an ended task hides its chat, unless that chat does something', () => {
  const ended = task(1, { open: false });
  expect(keys([ended], [chat('a', { task: 1 })])).toMatchObject({ older: ['task 1'] });
  expect(keys([ended], [chat('a', { task: 1, state: 'working' })])).toMatchObject({ older: ['task 1'], working: ['a'] });
});

test('a finished task needs you until its branch is merged', () => {
  expect(keys([task(1, { open: false, alert: 'amber' }), task(2, { open: false })], [])).toMatchObject({ needsYou: ['task 1'], older: ['task 2'] });
});

test('red comes first, then what waits longest', () => {
  const tasks = [task(1, { alert: 'amber', changedAt: NOW - 50 }), task(2, { alert: 'red', changedAt: NOW - 10 })];
  expect(keys(tasks, [chat('a', { state: 'waiting', since: NOW - 90 })])).toMatchObject({ needsYou: ['task 2', 'a', 'task 1'] });
});

test('a finished chat is news for a day, and is counted when it gets older', () => {
  const old = chat('old', { state: 'finished', since: NOW - 25 * 3_600_000 });
  expect(keys([], [chat('new', { state: 'finished' }), old])).toMatchObject({ finished: ['new'], older: ['old'] });
  expect(groupWork([], [old], NOW).olderUnseen).toBe(1);
});

test('a chat without words shows only while something happens', () => {
  const quiet = (state: SessionLine['state']) => chat('q', { title: '', state });
  expect(keys([], [quiet('idle')])).toMatchObject({ older: [] });
  expect(keys([], [quiet('waiting')])).toMatchObject({ needsYou: ['q'] });
});

test('older work is by project, the last used project first', () => {
  const rows = [chat('a1', { project: 'a', since: 5 }), chat('b1', { project: 'b', since: 9 }), chat('a2', { project: 'a', since: 7 }), chat('b2', { project: 'b', since: 1 })];
  expect(keys([], rows)).toMatchObject({ older: ['b1', 'b2', 'a2', 'a1'] });
});

test('rows keep their place while you point at the list, and new ones come last', () => {
  const rows = (...names: string[]) => names.map((key) => ({ key }));
  expect(keepOrder(rows('a', 'b', 'c'), rows('new', 'c', 'a'))).toEqual(rows('a', 'c', 'new'));
});

test('the line shows the question at the end of a message, without Markdown', () => {
  const said = '## Plan\n\n**Two** ways.\n\n- Should I also delete the `old` table?\n\n---';
  expect(lineOf(chat('a', { state: 'waiting', said }))).toEqual({ label: 'Waits for you', text: 'Should I also delete the old table?' });
  expect(lineOf(chat('a', { state: 'finished', said })).text).toBe('Two ways.');
  expect(lineOf(chat('a', { said: '# Plan' })).text).toBe('Plan');
});

test('what an agent said reads as normal text', () => {
  expect(readable('## Result\n\n\n\n**The filter works** and `rank.ts` is new.\n- See [the page](http://x)')).toBe('Result\n\nThe filter works and rank.ts is new.\nSee the page');
});

test('a chat outside Orca tells where to look, and a private one never names its folder', () => {
  const at = { folder: 'C:\\code\\shop', branch: 'genre' };
  expect(howToFind({ where: 'terminal', ...at })).toBe("Runs in a terminal outside Orca. lgtm can't bring it to the front. Look for the window in C:\\code\\shop, branch genre.");
  expect(howToFind({ where: 'editor', ...at, branch: '' })).toBe("Runs in an editor. lgtm can't bring it to the front. Look for the window in C:\\code\\shop.");
  expect(howToFind({ where: 'elsewhere', ...at })).toBe("Runs outside Orca. lgtm can't bring it to the front. Its folder is C:\\code\\shop.");
  expect(howToFind({ where: 'editor', folder: '', branch: '' })).toBe("Runs outside Orca. lgtm can't bring it to the front.");
});

test('the page says which chats are missing', () => {
  const silent = new Error('Orca gave no answer');
  expect(missingChats({ problem: null, at: 5, outsideRead: true })).toEqual([]);
  expect(missingChats({ problem: silent, at: 0, outsideRead: false })).toEqual(['Orca does not answer, so its chats are missing here. Is Orca open?', "lgtm can't look for chats outside Orca right now."]);
  expect(missingChats({ problem: silent, at: 5, outsideRead: true })[0]).toContain('as they were at');
});

test('one line says what a merge would run into, with the names of the files', () => {
  const none = { into: 'main', clash: [], unsaved: [], folder: 'C:/shop' };
  expect(troubleLine({ ...none, clash: ['a.ts', 'b.ts'] })).toBe('This work and main change the same lines in a.ts, b.ts. Ask Claude to merge main into this work before you say yes.');
  expect(troubleLine({ ...none, unsaved: ['1', '2', '3', '4', '5', '6', '7'] })).toBe('A merge would overwrite unsaved work in C:/shop: 1, 2, 3, 4, 5 and 2 more. Commit or undo it first.');
});
