import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import type { SessionLine, TaskLine } from '../api.ts';
import { groupWork } from '../work.ts';
import { Actions } from './Actions.tsx';
import { cardsOf } from './cards.ts';

/** The buttons of a task with an open chat, the first one first. */
function buttonsOf(more: Partial<TaskLine>) {
  const task = { id: 1, title: 'Filter', project: 'shop', team: 'Build', now: 'Question', alert: 'amber', open: true, changedAt: 0, state: 'running', steps: [{ name: 'Do', who: 'builder', state: 'now' }], heardAt: null, asks: true, untold: false, proven: null, decisions: 1, after: [], picture: null, wide: null, ...more } satisfies TaskLine;
  const chat = { id: 'mine', project: 'shop', title: 'Filter', asked: '', said: '', state: 'idle', since: 0, open: true, task: 1, step: null, where: 'orca', helpers: [], helperCount: { working: 0, done: 0 } } as unknown as SessionLine;
  const [card] = cardsOf(groupWork([task], [chat], 0));
  return [...renderToStaticMarkup(createElement(Actions, { card: card! })).matchAll(/Open task|Show terminal/g)].map(([words]) => words);
}

test('a question of your chat is answered in its terminal first, and one of an agent only on the task page', () => {
  expect(buttonsOf({})).toEqual(['Show terminal', 'Open task']);
  expect(buttonsOf({ asker: 'builder' })).toEqual(['Open task']);
});
