import { expect, test } from 'vitest';
import type { Risk } from '../../core/task.ts';
import type { Verdict } from '../../core/proof.ts';
import { actOf, isPassed, nextStop, stopsOf } from './stops.ts';

const P = 'proven', C = 'claim only', J = 'yours to judge', F = 'check failed';
const decisions = (...list: Verdict[]) => list.map((verdict, i) => ({ decision: { id: `d${i + 1}`, text: '' }, verdict, outOfDate: false, shows: [], look: '', looked: false, same: false }));
const parts = (...list: [Risk, boolean?][]) => list.map(([risk, approved = false], i) => ({ id: `p${i + 1}`, name: '', risk, changesDatabase: false, approved }));
const way = (verdicts: Verdict[], risks: [Risk, boolean?][] = [], yourTurn = true) =>
  stopsOf({ decisions: decisions(...verdicts), parts: parts(...risks), yourTurn, since: null }).map(({ key, yes }) => (yes ? `${key} yes(${yes.join(' ')})` : key)).join(', ');

test('one stop has the yes in it, and a task without decisions has only the yes', () => {
  expect(way([J])).toBe('decision d1 yes()');
  expect(way([P, P, P], [['low'], ['medium']])).toBe('together yes(p1 p2)');
  expect(way([], [['low']])).toBe('yes yes(p1)');
});

test('what needs your eyes comes first, what is proven stands together, then high-risk parts, then the rest', () => {
  expect(way([J, P, P, P, C], [['high'], ['medium'], ['low']])).toBe('decision d5, decision d1, together, part p1 yes(p1), yes yes(p2 p3)');
  expect(way([P, F, J, P, C, P, P, P, P, J])).toBe('decision d2, decision d5, decision d3, decision d10, together, yes yes()');
  expect(way([P, J])).toBe('decision d2, decision d1, yes yes()');
});

test('proof that is out of date is not proven', () => {
  const [one, two] = decisions(P, P);
  expect(stopsOf({ decisions: [one!, { ...two!, outOfDate: true }], parts: [], yourTurn: true, since: null }).map(({ key }) => key)).toEqual(['decision d2', 'decision d1', 'yes']);
});

test('without a lower-risk part the last high-risk part has the last yes', () => {
  expect(way([P], [['high'], ['high']])).toBe('decision d1, part p1 yes(p1), part p2 yes(p2)');
  expect(way([P], [['high'], ['low', true]])).toBe('decision d1, part p1 yes(p1)');
});

test('a part keeps its stop after its yes, so the numbers stay', () => {
  expect(way([P], [['high', true], ['low']])).toBe('decision d1, part p1 yes(p1), yes yes(p2)');
});

test('when all parts have their yes and the task still waits, there is one last yes', () => {
  expect(way([P], [['high', true]])).toBe('decision d1, part p1 yes(p1), yes yes()');
  expect(acts([P], [['high', true]], ['d1'])).toEqual(['next yes', 'next yes', 'approve , the last']);
});

test('while it is not your turn there is no yes', () => {
  expect(way([P, P, J], [['high'], ['low']], false)).toBe('decision d3, together');
});

test('on goes to what you have not passed, then to what you left out', () => {
  const stops = stopsOf({ decisions: decisions(J, P, P, C), parts: parts(['high'], ['low']), yourTurn: true, since: null });
  const passed = (...seen: string[]) => (stop: (typeof stops)[number]) => isPassed(stop, new Set(seen), parts(['high'], ['low']));
  const [claim, judge, together, , yes] = stops;
  expect(nextStop(stops, claim!, passed('d4', 'd1'))).toBe(together);
  expect(nextStop(stops, yes!, passed('d4'))).toBe(judge);
  expect(nextStop(stops, claim!, () => true)).toBe(judge);
  expect(nextStop(stops, yes!, () => true)).toBeNull();
});

/** What the button does at each stop, when you have seen these decisions. */
const acts = (verdicts: Verdict[], risks: [Risk, boolean?][], seen: string[], hasChanges = false) => {
  const all = parts(...risks);
  const stops = stopsOf({ decisions: decisions(...verdicts), parts: all, yourTurn: true, since: null });
  const passed = (stop: (typeof stops)[number]) => isPassed(stop, new Set(seen), all);
  return stops.map((stop) => {
    const act = actOf(stops, stop, { parts: all, passed, hasChanges });
    if (act?.does === 'approve') return `approve ${act.parts.join(' ')}${act.last ? ', the last' : ''}`;
    if (act?.does === 'look') return `look at ${act.left}, first ${act.to.key}`;
    return act?.does === 'next' ? `next ${act.to.key}` : act?.does;
  });
};

test('no stop has a yes before all stops before it are passed', () => {
  expect(acts([C, J], [['high'], ['low']], ['d1'])).toEqual(['next decision d2', 'next part p1', 'look at 1, first decision d2', 'look at 2, first decision d2']);
  expect(acts([C, J], [['high'], ['low']], ['d1', 'd2'])).toEqual(['next part p1', 'next part p1', 'approve p1', 'look at 1, first part p1']);
});

test('each yes is for one high-risk part, and the last one says that it is the last', () => {
  expect(acts([P], [['high'], ['high']], ['d1'])).toEqual(['next part p1', 'approve p1', 'look at 1, first part p1']);
  expect(acts([P], [['high', true], ['high']], ['d1'])).toEqual(['next part p2', 'next part p2', 'approve p2, the last']);
  expect(acts([P], [['high', true], ['low'], ['medium']], ['d1'])).toEqual(['next yes', 'next yes', 'approve p2 p3, the last']);
  expect(acts([J], [], [])).toEqual(['approve , the last']);
});

test('a look on another device does not take away the yes of a review with one stop', () => {
  expect(acts([J], [], ['d1'])).toEqual(['approve , the last']);
  expect(acts([P, P], [['low']], ['d1', 'd2'])).toEqual(['approve p1, the last']);
});

test('while something is to be sent there is no yes', () => {
  expect(acts([J], [], [], true)).toEqual(['send']);
  expect(acts([P], [['high'], ['low']], ['d1'], true)).toEqual(['next part p1', 'next yes', 'send']);
});

/** A second look: "P=" is a proven decision that you saw like this before you asked, and `asked` are the ones you asked about. */
const again = (list: string[], asked: string[], risks: [Risk, boolean?][] = []) => {
  const all = decisions(...list.map((one) => ({ P, C, J, F } as const)[one[0] as 'P'])).map((one, i) => ({ ...one, same: list[i]!.endsWith('=') }));
  const since = { at: 1, approved: false, asked: asked.map((decision) => ({ decision, text: '' })), files: [] };
  return stopsOf({ decisions: all, parts: parts(...risks), yourTurn: true, since }).map((stop) => (stop.shows === 'together' ? `${stop.key} ${stop.decisions.join(' ')}` : stop.key));
};

test('on a second look what you asked about comes first, and what you saw already stands together at the end', () => {
  expect(again(['P=', 'P', 'J='], ['d2'])).toEqual(['decision d2', 'same d1 d3', 'yes']);
  expect(again(['C', 'P', 'P', 'P', 'C='], ['d2'], [['high'], ['low']])).toEqual(['decision d2', 'decision d1', 'together d3 d4', 'decision d5', 'part p1', 'yes']);
});

test('what you saw already is still shown before the yes', () => {
  expect(again(['P=', 'J='], [])).toEqual(['same d1 d2']);
  expect(again(['P='], [])).toEqual(['decision d1']);
});
