import { expect, test } from 'vitest';
import type { SessionLine, TaskLine } from './api.ts';
import { cardsOf } from './board/cards.ts';
import { buttonOf, firstOf, settle, whereWords } from './home.ts';
import { groupWork } from './work.ts';

const NOW = 100 * 24 * 3_600_000;
const steps = (who: string): TaskLine['steps'] => [{ name: 'Do', who, state: 'now' }, { name: 'You check', who: 'you', state: 'next' }];
const task = (id: number, more: Partial<TaskLine>): TaskLine => ({
  id, title: `t${id}`, project: 'shop', team: 'Build', now: '', alert: 'amber', open: true, changedAt: id, state: 'running', steps: steps('main'), heardAt: null, asks: false, untold: false, proven: null, decisions: 5, after: [], picture: null, wide: null, ...more,
});
const chat: SessionLine = {
  id: 'chat', project: 'menu', workspace: '', branch: '', title: 'Chat', asked: '', said: 'Shall I?', doing: '', state: 'waiting', since: 0, open: true, task: null, step: null, where: 'orca', folder: '', private: false, helpersPrivate: false, helpers: [], helperCount: { working: 0, done: 0 }, helpersUnreadable: false,
};
const cards = (tasks: TaskLine[], chats: SessionLine[] = []) => cardsOf(groupWork(tasks, chats, NOW));
const said = (more: Partial<TaskLine>) => {
  const [card] = cards([task(1, more)]);
  return [card!.alert, card!.status, card!.about, buttonOf(card!)];
};

test.each<[Partial<TaskLine>, string[]]>([
  [{ state: 'needs-you', alert: 'red', now: 'Stopped at Do. Failed: Tests' }, ['red', 'Stopped at Do', 'Failed: Tests', 'See what failed']],
  [{ alert: 'red', now: 'Do, done by coder', heardAt: new Date(new Date().setHours(9, 5, 0, 0)).getTime() }, ['red', 'Gone silent', 'Do, no sign of life since 09:05', 'See what happened']],
  [{ state: 'your-turn', proven: 3 }, ['amber', 'Ready for you', '2 of 5 decisions need your eyes', 'Review']],
  [{ state: 'your-turn', proven: 5 }, ['amber', 'Ready for you', 'All 5 decisions are proven', 'Review']],
  [{ state: 'your-turn', proven: 0, decisions: 1 }, ['amber', 'Ready for you', 'Its decision needs your eyes', 'Review']],
  [{ asks: true, now: 'Question for you: Which one?' }, ['amber', 'Question', 'Which one?', 'Answer']],
  [{ now: 'Your terminal reached its usage limit before Do was finished' }, ['amber', 'Your terminal stopped', 'Your terminal reached its usage limit before Do was finished', 'See what happened']],
  [{ steps: steps('coder'), now: 'coder asks for a permission in the terminal' }, ['amber', 'Waits in the terminal', 'coder asks for a permission in the terminal', 'Read it']],
  [{ state: 'done', open: false, now: 'Done. Merge lgtm/task-1 into main when you want it' }, ['amber', 'Ready to merge', 'Merge lgtm/task-1 into main when you want it', 'See the task']],
])('%j says why it needs you, and what the button does', (more, words) => {
  expect(said(more)).toEqual(words);
});

test('away from the computer, the first card is something you can do there', () => {
  const all = cards([task(2, { state: 'your-turn' })], [chat]);
  expect([firstOf(all, true)?.key, firstOf(all, false)?.key]).toEqual(['chat', 'task 2']);
  expect(firstOf(cards([], [chat]), false)?.key).toBe('chat');
  expect(firstOf([], false)).toBeNull();
});

test('what is new waits behind a button, unless there is nothing to tap', () => {
  const rows = (...keys: string[]) => keys.map((key) => ({ key }));
  const keys = ({ shown, fresh }: ReturnType<typeof settle>) => [shown, fresh].map((all) => all.map(({ key }) => key).join(' '));
  expect(keys(settle(['a', 'b', 'c'], rows('new', 'c', 'a')))).toEqual(['a c', 'new']);
  expect(keys(settle(null, rows('b', 'a')))).toEqual(['b a', '']);
  expect(keys(settle(['a'], rows('new')))).toEqual(['new', '']);
});

test('the projects stand in one line, most first', () => {
  const needs = (...projects: string[]) => cards(projects.map((project, i) => task(i + 1, { project })));
  expect(whereWords(needs('menu', 'shop', 'shop'))).toBe('shop 2, menu 1');
  expect(whereWords(needs('a-long-project-name', 'another-long-name', 'one-more', 'and-this'))).toBe('a-long-project-name 1 and 3 more');
  expect(whereWords([])).toBe('');
});
