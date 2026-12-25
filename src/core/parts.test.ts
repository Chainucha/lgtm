import { expect, test } from 'vitest';
import { readResult } from './answer.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask } from './task.ts';

const partsIn = (text: string) => readResult(`${text}\nLGTM: passed - ok`)!.parts;

test('a planner can say which decisions a part is for', () => {
  expect(partsIn('**PART: high, database, for 1 3 | Saved filters**\n- PART: low, for 2, 2 | Button\nPART: medium | Rest')).toEqual([
    { id: 'p1', name: 'Saved filters', risk: 'high', changesDatabase: true, decisions: ['d1', 'd3'] },
    { id: 'p2', name: 'Button', risk: 'low', changesDatabase: false, decisions: ['d2'] },
    { id: 'p3', name: 'Rest', risk: 'medium', changesDatabase: false },
  ]);
});

test('a number that no decision has is dropped, so a part never points at nothing', () => {
  const task = createTask(1, {
    project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link' }], parts: [], terminal: 't1',
    loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' },
  }, 0);
  const { parts } = apply(task, { kind: 'parts-set', parts: partsIn('PART: high, for 1 7 | Link\nPART: low, for 9 | Button') }, 0);
  expect(parts[0]!.decisions).toEqual(['d1']);
  expect(parts[1]).not.toHaveProperty('decisions');
});
