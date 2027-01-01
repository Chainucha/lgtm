import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readPatch, sameLines } from '../core/changes.ts';
import type { Landing } from '../core/landing.ts';
import { type Loop, looped, quick, withJudge, withMerge } from '../core/loop.ts';
import { stepWords } from '../core/message.ts';
import { FIRST_MODELS } from '../core/models.ts';
import type { Difference, Evidence } from '../core/proof.ts';
import { READY_MADE } from '../core/ready-made.ts';
import type { RiskyRule } from '../core/risky.ts';
import { type Part, questionOf } from '../core/task.ts';
import type { TestList } from '../core/test-list.ts';
import type { MergeTrouble } from '../folders/merge.ts';
import { openStore, type Store } from '../store/store.ts';
import { createModels } from './models.ts';
import { readPictures } from './pictures.ts';
import { createTestChanges } from './test-changes.ts';
import { createReviews, type Reviews } from './review.ts';
import { createTokens } from './tokens.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: () => 3 };
const patch = (path: string, line: number) =>
  readPatch(`diff --git a/${path} b/${path}\nindex 1..2\n--- a/${path}\n+++ b/${path}\n@@ -${line},2 +${line},2 @@\n same\n-old\n+new`);
const LOW: Part = { id: 'p1', name: 'button', risk: 'low', changesDatabase: false };
const HIGH: Part = { id: 'p2', name: 'saved filters', risk: 'high', changesDatabase: true };

let store: Store;
let reviews: Reviews;
let proofFolder: string;
let version: string;
let commit: string | null;
let along: string[];
let leftOut: string[];
let trouble: MergeTrouble | null;
let merge: 'merged' | 'waiting' | 'no-target';
let files: Record<string, ReturnType<typeof patch>>;
/** The changes since a commit, where they differ from the ones of the whole task. */
let sinceCommit: Record<string, ReturnType<typeof patch>>;
let lists: Record<string, TestList>;
let risky: RiskyRule[];
let checks: { name: string; run: string; minutes: number }[];
let hasBuilder: boolean;
/** The changes up to a commit. */
let committed: Record<string, ReturnType<typeof patch>>;

beforeEach(() => {
  store = openStore(join(mkdtempSync(join(tmpdir(), 'lgtm-review-')), 'lgtm.db'), { limits, secretsOf: () => ['s3cret'] });
  version = 'v1';
  commit = 'c1';
  leftOut = [];
  trouble = null;
  along = [];
  merge = 'waiting';
  files = {};
  sinceCommit = {};
  lists = {};
  risky = [];
  committed = {};
  proofFolder = mkdtempSync(join(tmpdir(), 'lgtm-proof-'));
  checks = [];
  hasBuilder = true;
  reviews = createReviews({ hasBuilder: () => hasBuilder,
    proofFolder, store, limits, silentAfterMs: (project) => (project === 'patient' ? 3_600_000 : 60_000),
    projectOf: () => ({ name: 'Shop', folder: 'C:/shop', team: 'build', checks, env_files: 'leave', merge: 'hand', pull_request: { then: 'you' as const, how: 'merge' as const }, risky, open_tasks_per_project: 3, silent_minutes: 10 }),
    teamOf: () => 'Build',
    targetOf: async ({ target = 'main' }) => target,
    mainOf: async () => 'main',
    mergeStateOf: async () => ({ state: merge, into: 'main' }),
    newestCommit: async () => commit,
    leftOut: async () => leftOut,
    goesAlong: async () => along, stopWork: async () => {},
    mergeTrouble: async () => trouble,
    versionOf: async () => version,
    changesBetween: async (_folder, _from, to) => committed[to] ?? [],
    changesSince: async (folder, from) => ({ version, files: sinceCommit[from] ?? files[folder] ?? [] }),
    testsOf: createTestChanges({ store, versionsUpTo: async () => ['newest', 'older', 'oldest'], testsIn: (_project, name) => lists[name] ?? null }),
    tokens: createTokens({ store, folders: () => [], limit: () => 15_000_000 }),
    models: createModels({ task: store.task, list: () => FIRST_MODELS, inFile: (_, agent) => (agent === 'tech-lead' ? 'opus' : null), newestCommit: async () => commit, foundIn: async () => [] }),
  });
});
afterEach(() => store.close());

function toYourTurn(parts: Part[] = [], proven = true, folder = 'C:/shop', loop: Loop = READY_MADE.build!) {
  const task = store.create({
    project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link' }], parts, chat: { id: 'mine', pid: 7 },
    loop, place: { kind: 'normal', folder },
  });
  const { id } = task;
  store.setBase(id, 'c1');
  for (const run of [1, 2, 3]) {
    store.record(id, { kind: 'started' });
    if (run === 3) {
      const shows = proven ? [{ decision: 'd1', kind: 'test' as const, what: 'x', result: 'passed' as const, note: '', pictures: [] }] : [];
      store.saveEvidence(id, { run, at: 0, version: 'v1', steady: true, checks: [], shows });
    }
    store.record(id, { kind: 'passed', run, why: 'ok', proof: [] });
  }
  return id;
}

test('the page gets the four lines, and when your terminal worked on each part', async () => {
  const { id } = store.create({
    project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link' }], parts: [LOW, { ...HIGH, after: ['p1'] }], chat: { id: 'mine', pid: 7 },
    loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' },
  });
  store.setBase(id, 'c1');
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'passed', run: 1, why: 'a plan', proof: [] });
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'part-worked', part: 1, done: false }, 5);
  store.record(id, { kind: 'part-worked', part: 1, done: true }, 9);
  expect((await reviews.read(id)).inShort).toMatchObject({ done: { text: 'Nothing handed over yet', by: null }, checked: { text: 'Nothing checked yet' } });

  store.record(id, { kind: 'passed', run: 2, why: 'the button filters', proof: [], notDone: [{ part: 'p2', text: 'no s3cret yet' }] });
  const { inShort, parts } = await reviews.read(id);
  expect(parts).toMatchObject([{ id: 'p1', startedAt: 5, doneAt: 9 }, { id: 'p2', after: ['p1'] }]);
  expect(parts[1]).not.toHaveProperty('startedAt');
  expect(inShort).toEqual({
    done: { text: 'the button filters', by: 'Your terminal' },
    checked: { text: 'Nothing checked yet', went: null },
    notDone: { text: 'saved filters: no [hidden] yet', said: [{ part: 'p2', text: 'no [hidden] yet' }], unproven: [] },
    needed: { text: 'Nothing now', kind: null },
    again: false,
  });
});

test('a task saved before lgtm kept these things still opens, and says that the worker did not say what is left', async () => {
  const id = toYourTurn([LOW]);
  expect(store.task(id)).not.toHaveProperty('notDone');
  expect(store.task(id)).not.toHaveProperty('partWork');
  const { inShort, parts } = await reviews.read(id);
  expect(inShort.notDone).toEqual({ text: 'The worker did not say', said: null, unproven: [] });
  expect(parts).toEqual([{ ...LOW, approved: false }]);
});

test('an approval with proof starts code review', async () => {
  const id = toYourTurn();
  await reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] });
  expect(store.task(id).step).toBe('review');
  expect(store.history(id).at(-1)).toMatchObject({ what: 'You approved the result', went: 'well' });
});

test('an approval without proof is recorded as approved without evidence', async () => {
  const id = toYourTurn([], false);
  await reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] });
  expect(store.history(id).at(-1)).toMatchObject({ what: 'You approved the result, without evidence', why: 'Nothing showed: in the link' });
});

test('the page shows what an agent judged, and a yes to something that it did not find met is without evidence', async () => {
  const judged = (verdict: 'met' | 'cannot tell') => {
    const { id } = store.create({
      project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link', judge: true }], parts: [], chat: { id: 'mine', pid: 7 },
      loop: withJudge(looped(READY_MADE.build!, 3)), place: { kind: 'normal', folder: 'C:/shop' },
    });
    store.setBase(id, 'c1');
    for (let run = 1; store.task(id).step !== 'you'; run++) {
      const { step } = store.record(id, { kind: 'started' });
      if (step === 'check') store.saveEvidence(id, { run, at: 0, version: 'v1', steady: true, checks: [], shows: [] });
      if (step === 'lgtm:judge') store.record(id, { kind: 'judged', run, version: 'v1', rulings: [{ decision: 'd1', verdict, says: 'link.ts:4 has s3cret' }] });
      store.record(id, { kind: 'passed', run, why: 'ok', proof: [] });
    }
    return id;
  };
  const met = judged('met');
  const { decisions, inShort } = await reviews.read(met);
  expect(decisions).toMatchObject([{ verdict: 'met', outOfDate: false, ruling: { says: 'link.ts:4 has [hidden]' } }]);
  expect(inShort.checked.text).toContain('0 of 1 decisions proven, 1 met as an agent judged');
  await reviews.approve(met, [], { version: 'v1', commit, goesAlong: [] });
  expect(store.history(met).at(-1)).toMatchObject({ what: 'You approved the result' });
  const unsure = judged('cannot tell');
  await reviews.approve(unsure, [], { version: 'v1', commit, goesAlong: [] });
  expect(store.history(unsure).at(-1)).toMatchObject({ what: 'You approved the result, without evidence' });
});

test('a risky change that nobody planned needs a yes of its own, and the last yes waits for it', async () => {
  risky = [{ name: 'Changes the database', files: ['src/store.ts'], database: true }];
  committed.c1 = [...patch('src/store.ts', 3), ...patch('src/button.ts', 3)];
  const id = toYourTurn([LOW]);
  const [found] = (await reviews.read(id)).found;
  expect(found).toMatchObject({ name: 'Changes the database', risk: 'high', files: [{ path: 'src/store.ts' }], approved: false });

  const seen = { version: 'v1', commit, goesAlong: [] };
  await expect(reviews.approve(id, ['p1', found!.id], seen)).rejects.toThrow('Approve each high-risk part on its own');
  await reviews.approve(id, ['p1'], seen);
  expect(store.task(id).step).toBe('you');
  await reviews.approve(id, [found!.id], seen);
  expect(store.task(id).step).toBe('review');
  expect(store.history(id).at(-1)).toMatchObject({ what: 'You approved Changes the database' });
});

test('a task without parts can not be approved past a risky change, and one yes to that is enough', async () => {
  risky = [{ name: 'Sign-in', files: ['src/access.ts'], database: false }];
  committed.c1 = patch('src/access.ts', 3);
  const id = toYourTurn();
  await expect(reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] })).rejects.toThrow('Say which parts you approve');
  const [found] = (await reviews.read(id)).found;
  await reviews.approve(id, [found!.id], { version: 'v1', commit, goesAlong: [] });
  expect(store.task(id).step).toBe('review');
});

test('after a new commit the yes to a risky change counts no longer', async () => {
  risky = [{ name: 'Sign-in', files: ['src/access.ts'], database: false }];
  committed.c1 = patch('src/access.ts', 3);
  const id = toYourTurn([LOW]);
  await reviews.approve(id, ['found: Sign-in in src/access.ts'], { version: 'v1', commit, goesAlong: [] });
  expect((await reviews.read(id)).found).toMatchObject([{ approved: true }]);
  commit = 'c2';
  committed.c2 = committed.c1!;
  expect((await reviews.read(id)).found).toMatchObject([{ approved: false }]);
});

test('a risky commit needs its yes also when the folder shows something else, and a wider rule needs a new one', async () => {
  risky = [{ name: 'Sign-in', files: ['src/access.ts'], database: false }];
  committed.c1 = [...patch('src/access.ts', 3), ...patch('src/token.ts', 3)];
  files['C:/shop'] = [];
  const id = toYourTurn([LOW]);
  await reviews.approve(id, ['p1'], { version: 'v1', commit, goesAlong: [] });
  expect(store.task(id).step).toBe('you');
  await expect(reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] })).rejects.toThrow('Say which parts you approve');

  const [narrow] = (await reviews.read(id)).found;
  risky = [{ name: 'Sign-in', files: ['src/*.ts'], database: false }];
  await expect(reviews.approve(id, [narrow!.id], { version: 'v1', commit, goesAlong: [] })).rejects.toThrow('has no part');
});

test('a task without a branch is judged by its folder', async () => {
  risky = [{ name: 'Sign-in', files: ['src/access.ts'], database: false }];
  commit = null;
  files['C:/shop'] = patch('src/access.ts', 3);
  expect((await reviews.read(toYourTurn())).found).toHaveLength(1);
});

test('when the rule goes away after you approved the rest, one more yes sends the task on', async () => {
  risky = [{ name: 'Sign-in', files: ['src/access.ts'], database: false }];
  committed.c1 = patch('src/access.ts', 3);
  const id = toYourTurn([LOW]);
  await reviews.approve(id, ['p1'], { version: 'v1', commit, goesAlong: [] });
  risky = [];
  await reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] });
  expect(store.task(id).step).toBe('review');
});

test('the page shows what a review found after your yes, and your choice counts only for that look', async () => {
  const id = toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!));
  await reviews.approve(id, [], { version, commit, goesAlong: [] });
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'remarked', run: 4, why: 'ok', proof: ['all of it, with s3cret'], list: ['a.ts:1 shows s3cret'] });
  const page = await reviews.read(id);
  expect(page).toMatchObject({ state: 'remarks', alert: 'amber', yourTurn: false, now: 'Code review passed, but would fix one thing first', inShort: { needed: { kind: 'choose' } }, remarks: { run: 4, back: 'Do' } });
  expect(page.remarks!.list).toHaveLength(1);
  expect(JSON.stringify([page.remarks, store.history(id)])).not.toContain('s3cret');
  expect(() => reviews.choose(id, 3, false)).toThrow('Load the page again');
  reviews.choose(id, 4, true);
  expect(store.task(id).step).toBe('do');
  expect(store.history(id).at(-1)).toMatchObject({ what: 'You asked for changes, back to Do', why: page.remarks!.list[0] });
  expect(() => reviews.choose(id, 4, false)).toThrow('Load the page again');
  expect((await reviews.read(id)).remarks).toBeNull();
});

test('an approval of an older version is refused', async () => {
  const id = toYourTurn();
  version = 'v2';
  await expect(reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] })).rejects.toThrow('The code changed');
  expect(store.task(id).step).toBe('you');
});

test('an approval counts only for the commit on the page, also when the files look the same', async () => {
  const id = toYourTurn();
  const { version: seen, commit: shown, goesAlong: [] } = await reviews.read(id);
  commit = 'c2';
  await expect(reviews.approve(id, [], { version: seen, commit: shown, goesAlong: [] })).rejects.toThrow('The code changed');
  expect(store.task(id).state.kind).toBe('your-turn');
});

test('a yes to a part ends with a new commit, on the page too', async () => {
  const id = toYourTurn([LOW, HIGH]);
  await reviews.approve(id, ['p2'], { version: 'v1', commit, goesAlong: [] });
  commit = 'c2';
  expect((await reviews.read(id)).parts.map(({ approved }) => approved)).toEqual([false, false]);
});

test('new code after you looked must be looked at again before your yes', async () => {
  const id = toYourTurn();
  reviews.look(id, 'd1', (await reviews.read(id)).decisions[0]!.look);
  expect(await lookedAt(id)).toEqual([true]);
  version = 'v2';
  expect(await lookedAt(id)).toEqual([false]);
  reviews.look(id, 'd1', (await reviews.read(id)).decisions[0]!.look);
  version = 'v3';
  expect(await lookedAt(id)).toEqual([false]);
});

test('a yes is refused while a change you wrote is not sent', async () => {
  const id = toYourTurn();
  reviews.comment(id, null, 'more room');
  await expect(reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] })).rejects.toThrow('not sent yet');
  expect(store.task(id).step).toBe('you');
});

test('a high-risk part is approved on its own, never as part of a group', async () => {
  const id = toYourTurn([LOW, HIGH]);
  await expect(reviews.approve(id, ['p1', 'p2'], { version: 'v1', commit, goesAlong: [] })).rejects.toThrow('on its own');
  await reviews.approve(id, ['p1'], { version: 'v1', commit, goesAlong: [] });
  expect((await reviews.read(id)).parts.map(({ approved }) => approved)).toEqual([true, false]);
  await reviews.approve(id, ['p2'], { version: 'v1', commit, goesAlong: [] });
  expect(store.task(id).step).toBe('review');
});

test('your yes covers the commit you saw, and an earlier yes to a part ends when the code changes', async () => {
  const id = toYourTurn([LOW, HIGH]);
  await reviews.approve(id, ['p1'], { version: 'v1', commit, goesAlong: [] });
  [version, commit] = ['v2', 'c2'];
  await reviews.approve(id, ['p2'], { version: 'v2', commit, goesAlong: [] });
  expect(store.task(id).state).toEqual({ kind: 'your-turn', approved: ['p2'], commit: 'c2' });
  expect(store.history(id).at(-1)!.why).toContain('your earlier approvals no longer count');
  await reviews.approve(id, ['p1'], { version: 'v2', commit, goesAlong: [] });
  expect(store.task(id)).toMatchObject({ step: 'review', approvedCommit: 'c2' });
});

test('the page says that your yes merges, and which files that would leave out', async () => {
  leftOut = ['new.ts'];
  expect(await reviews.read(toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!)))).toMatchObject({ landing: { kind: 'here' }, leftOut: ['new.ts'] });
  expect(await reviews.read(toYourTurn())).toMatchObject({ landing: null, leftOut: [] });
});

test('while the task waits for your check, the page says what a merge would run into, only when lgtm merges', async () => {
  trouble = { into: 'main', clash: ['list.ts'], unsaved: ['notes.md'], folder: 'C:/shop' };
  const id = toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!));
  expect((await reviews.read(id)).mergeTrouble).toEqual(trouble);
  expect((await reviews.read(toYourTurn())).mergeTrouble).toBeNull();
  await reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] });
  expect((await reviews.read(id)).mergeTrouble).toBeNull();
});

test('comments wait until you send them, and go out once as one request', () => {
  const id = toYourTurn();
  expect(() => reviews.askForChanges(id)).toThrow('Write a comment first');
  reviews.comment(id, 'd1', 'use s3cret here');
  reviews.comment(id, null, 'also rename it');
  expect(store.task(id).state.kind).toBe('your-turn');
  reviews.askForChanges(id);
  expect(store.task(id).step).toBe('do');
  expect(store.history(id).at(-1)!.why).toBe('About "in the link": use [hidden] here\nalso rename it');
  expect(store.comments(id).every(({ sent }) => sent)).toBe(true);
  reviews.dropComment(id, store.comments(id)[0]!.id);
  expect(store.comments(id)).toHaveLength(2);
});

test('a done task asks for you until its branch is merged', async () => {
  const finish = async () => {
    const id = toYourTurn();
    await reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] });
    store.record(id, { kind: 'started' });
    store.record(id, { kind: 'passed', run: 4, why: 'ok', proof: [] });
    return id;
  };
  const one = await finish();
  expect(await reviews.list()).toMatchObject([{ id: one, open: false, alert: 'amber', now: `Done. Merge lgtm/task-${one} into main when you want it` }]);
  merge = 'merged';
  const two = await finish();
  expect((await reviews.list()).find(({ id }) => id === two)).toMatchObject({ alert: 'grey', now: 'Done and merged into main' });
  merge = 'no-target';
  const three = await finish();
  expect((await reviews.list()).find(({ id }) => id === three)).toMatchObject({ alert: 'amber', now: `Done, but the branch main is gone, and the work is only on lgtm/task-${three}` });
});

test('a task that lgtm merged itself does not ask for you when its branch is gone later', async () => {
  merge = 'no-target';
  const id = toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!));
  await reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] });
  for (let run = 4; store.task(id).state.kind !== 'done'; run++) {
    store.record(id, { kind: 'started' });
    store.record(id, { kind: 'passed', run, why: 'ok', proof: [] });
  }
  const now = `Done, but the branch main is gone, and the work is only on lgtm/task-${id}`;
  expect(await reviews.list()).toMatchObject([{ id, alert: 'grey', now }]);
});

test('commits after your yes are only on the branch of the task, so it asks for you when the target is gone', async () => {
  merge = 'no-target';
  const id = toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!));
  await reviews.approve(id, [], { version: 'v1', commit, goesAlong: [] });
  for (let run = 4; store.task(id).state.kind !== 'done'; run++) {
    store.record(id, { kind: 'started' });
    store.record(id, { kind: 'passed', run, why: 'ok', proof: [] });
  }
  commit = 'later';
  expect(await reviews.list()).toMatchObject([{ id, alert: 'amber' }]);
});

test('the list says what a task waits for, and asks for you when that was abandoned', async () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  const { id } = store.create({ ...input, after: [{ task: 1, why: 'uses it' }] });
  const line = async () => (await reviews.list()).find((task) => task.id === id);
  expect(await line()).toMatchObject({ after: [1], afterWhy: { 1: 'uses it' }, now: 'Plan waits for task 1', alert: 'grey' });
  store.record(1, { kind: 'abandoned', why: 'not needed' });
  const stuck = { now: 'Plan waits for task 1, which was abandoned. Run lgtm unlink 2 --after 1 to go on without it, or abandon this one too', alert: 'amber' };
  expect(await line()).toMatchObject(stuck);
  expect(await reviews.read(id)).toMatchObject({ ...stuck, asksInTerminal: true });
});

test('a task in the queue says its place there, how full the project is, and that it needs you when it can never start', async () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  for (let i = 0; i < 3; i++) store.create(input);
  const first = store.create(input, 5);
  store.create({ ...input, after: [{ task: 1, why: 'uses it' }] }, 7);
  const lines = async () => (await reviews.list()).filter(({ queue }) => queue).sort((a, b) => a.id - b.id);
  expect(await lines()).toMatchObject([
    { id: 4, state: 'queued', alert: 'grey', open: true, now: 'In the queue, place 1. It starts by itself when there is room', queue: { place: 1, since: 5, open: 3, limit: 3 } },
    { id: 5, state: 'queued', alert: 'grey', now: 'In the queue, place 2. It waits for task 1', queue: { place: 2, since: 7 } },
  ]);
  store.record(1, { kind: 'abandoned', why: 'not needed' });
  expect((await lines())[1]).toMatchObject({ alert: 'amber', now: expect.stringContaining('which was abandoned') });
  expect(await reviews.read(first.id)).toMatchObject({ site: null, files: [], waits: true, folder: 'C:/shop' });
  reviews.stopWaiting(5, 1);
  expect((await lines())[1]).toMatchObject({ alert: 'grey', after: [] });
});

test('the page removes a link only when the task before it was abandoned', () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  store.create(input);
  const { id } = store.create({ ...input, after: [{ task: 1, why: 'uses it' }] });
  expect(() => reviews.stopWaiting(id, 1)).toThrow('Task 1 was not abandoned, so the page keeps this link. To remove it anyway, run lgtm unlink 3 --after 1');
  expect(() => reviews.stopWaiting(id, 2)).toThrow("Task 3 doesn't wait for task 2");
  expect(store.task(id).after).toEqual([1]);

  store.record(1, { kind: 'abandoned', why: 'not needed' });
  reviews.stopWaiting(id, 1);
  expect(store.task(id).after).toEqual([]);
  expect(store.history(id).at(-1)!.what).toBe('No longer waits for task 1');
});

test('a paused task names the task it waits for as soon as the limit is over', async () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  const { id } = store.create(input);
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'linked', after: [{ task: 1, why: 'uses it' }] });
  store.record(id, { kind: 'limit-hit', run: 1, until: Date.now() - 1 });
  expect((await reviews.read(id)).now).toBe('Plan waits for task 1');
});

test('warns when two tasks change the same lines of a file', async () => {
  const one = toYourTurn([], true, 'C:/a');
  const two = toYourTurn([], true, 'C:/b');
  files = { 'C:/a': [...patch('list.ts', 10), ...patch('far.ts', 1)], 'C:/b': [...patch('list.ts', 10), ...patch('far.ts', 90)] };
  expect((await reviews.read(one)).overlaps).toEqual([{ task: two, title: 'Filter', files: ['list.ts'] }]);
});

test('a task says where its work goes, and is not compared with tasks that go to another branch', async () => {
  const one = toYourTurn([], true, 'C:/a');
  const { id: two } = store.create({ project: 'shop', title: 'Filter', target: 'feature', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/b' } });
  store.setBase(two, 'c0');
  files = { 'C:/a': patch('list.ts', 10), 'C:/b': patch('list.ts', 10) };
  expect(await reviews.read(one)).toMatchObject({ mergesInto: 'main', overlaps: [] });
  expect(await reviews.read(two)).toMatchObject({ mergesInto: 'feature', target: 'feature', overlaps: [] });
  expect(await reviews.read(one)).not.toHaveProperty('target');
});

test('a task that names main shows no target, and is compared with one from before tasks had a target', async () => {
  const old = toYourTurn([], true, 'C:/a');
  const { id } = store.create({ project: 'shop', title: 'Filter', target: 'main', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/b' } });
  store.setBase(id, 'c0');
  files = { 'C:/a': patch('list.ts', 10), 'C:/b': patch('list.ts', 10) };
  const review = await reviews.read(id);
  expect(review).toMatchObject({ mergesInto: 'main', overlaps: [{ task: old }] });
  expect(review).not.toHaveProperty('target');
});

test('reads new, changed and binary files from a patch', () => {
  const all = readPatch(
    'diff --git a/new.ts b/new.ts\nnew file mode 100644\n--- /dev/null\n+++ b/new.ts\n@@ -0,0 +1,2 @@\n+a\n+--b\ndiff --git a/x.png b/x.png\nBinary files differ',
  );
  expect(all.map(({ path, added, removed }) => [path, added, removed])).toEqual([['new.ts', 2, 0], ['x.png', 0, 0]]);
  expect(sameLines(all, all)).toEqual(['new.ts']);
});

test('a page comes with its older looks and what is different, and one that is gone is left out', async () => {
  const id = toYourTurn();
  const start = Buffer.alloc(24);
  start.writeUInt32BE(390, 16);
  start.writeUInt32BE(2000, 20);
  const folder = join(proofFolder, String(id), '4');
  mkdirSync(folder, { recursive: true });
  for (const name of ['now-1-phone.png', 'before-1-phone.png']) writeFileSync(join(folder, name), start);
  const difference: Difference = { kind: 'areas', boxes: [{ x: 1, y: 2, width: 3, height: 4 }] };
  store.saveEvidence(id, {
    run: 4, at: 4, version: 'v1', steady: true, checks: [],
    shows: [{
      decision: 'd1', kind: 'page', what: '/', says: { changed: true, text: 'Larger' }, result: 'passed', note: '', pictures: ['now-1-phone.png', 'now-1-desktop.png'],
      against: [{ label: 'Before', note: '', pictures: ['before-1-phone.png', null], differences: [difference, null] }, { label: 'Last try', note: 'This page is new', pictures: [null, null], differences: [null, null] }],
    }],
  });
  expect((await reviews.read(id)).decisions[0]!.shows[0]).toMatchObject({
    says: { text: 'Larger' },
    pictures: [{ size: 'phone', src: `/proof/${id}/4/now-1-phone.png` }],
    against: [
      { label: 'Before', looks: [{ picture: { size: 'phone', src: `/proof/${id}/4/before-1-phone.png` }, difference }] },
      { label: 'Last try', note: 'This page is new', looks: [] },
    ],
  });
});

test('a page whose pictures you deleted says when, and everything else about it stays', async () => {
  const id = toYourTurn();
  const shows = [{ decision: 'd1', kind: 'page' as const, what: '/', result: 'passed' as const, note: 'Fine', pictures: ['now-1-phone.png'], against: [{ label: 'Before' as const, note: '', pictures: ['before-1-phone.png'], differences: [null] }] }];
  store.saveEvidence(id, { run: 4, at: 4, version: 'v1', steady: true, checks: [], shows });
  const before = (await reviews.read(id)).decisions[0]!;
  // After you go back to a backup from before you deleted them, nobody knows when.
  expect(before.shows[0]!.deletedAt).toBeNull();
  store.inOneGo(() => store.cleaning.clearPictures(id, 1_234));
  const after = (await reviews.read(id)).decisions[0]!;
  expect(after).toEqual({ ...before, shows: [{ ...before.shows[0]!, deletedAt: 1_234 }] });
  expect(after).toMatchObject({ shows: [{ note: 'Fine', pictures: [], against: [{ looks: [] }] }] });
});

test('a task in a list has one picture, and one at the width of a phone comes first', async () => {
  const id = toYourTurn();
  const picture = async () => (await reviews.list()).find((task) => task.id === id)!.picture;
  expect(await picture()).toBeNull();
  const start = Buffer.alloc(24);
  start.writeUInt32BE(390, 16);
  start.writeUInt32BE(2000, 20);
  mkdirSync(join(proofFolder, String(id), '4'), { recursive: true });
  for (const name of ['page-1.png', 'page-2-phone.png']) writeFileSync(join(proofFolder, String(id), '4', name), start);
  const show = (picture: string) => ({ decision: 'd1', kind: 'page' as const, what: '/', result: 'passed' as const, note: '', pictures: [picture] });
  store.saveEvidence(id, { run: 4, at: 4, version: 'v1', steady: true, checks: [], shows: [show('page-1.png'), show('page-2-phone.png')] });
  expect(await picture()).toMatchObject({ src: `/proof/${id}/4/page-2-phone.png`, size: 'phone', height: 2000 });
});

test('a task in a list has the desktop picture for a large place, and none without one', async () => {
  const id = toYourTurn();
  const wide = async () => (await reviews.list()).find((task) => task.id === id)!.wide;
  expect(await wide()).toBeNull();
  const start = Buffer.alloc(24);
  start.writeUInt32BE(1280, 16);
  start.writeUInt32BE(900, 20);
  mkdirSync(join(proofFolder, String(id), '4'), { recursive: true });
  const files = ['now-1-phone.png', 'now-1-desktop.png'];
  for (const name of files) writeFileSync(join(proofFolder, String(id), '4', name), start);
  const save = (pictures: string[]) => store.saveEvidence(id, { run: 4, at: 4, version: 'v1', steady: true, checks: [], shows: [{ decision: 'd1', kind: 'page', what: '/', result: 'passed', note: '', pictures }] });
  save(files);
  expect(await wide()).toMatchObject({ src: `/proof/${id}/4/now-1-desktop.png`, size: 'desktop', width: 1280 });
  save(['now-1-phone.png']);
  expect(await wide()).toBeNull();
});

test('the page gets the loop, the path with its failed tries, and where the task is now', async () => {
  const id = toYourTurn();
  store.comment(id, null, 'more room');
  reviews.askForChanges(id);
  for (const [run, kind] of [[4, 'passed'], [5, 'failed']] as const) {
    store.record(id, { kind: 'started' });
    store.record(id, { kind, run, why: 'Failed: Tests', proof: ['log'] });
  }
  const { loop, path, waits, couldWaitFor } = await reviews.read(id);
  expect(loop.map(({ id: step, who, tries, if_fails }) => [step, who, tries, if_fails])).toContainEqual(['check', 'lgtm', 2, 'do']);
  expect(path.flatMap(({ go }) => (go ? [`${go.step} ${go.went}`] : []))).toEqual(['plan passed', 'do passed', 'check passed', 'you sent back', 'do passed', 'check failed', 'do now']);
  expect(path.at(-2)).toMatchObject({ what: 'Check failed, try 1 of 2', why: 'Failed: Tests', proof: ['log'], go: { tryNo: 1, back: 'do' } });
  expect(path.at(-1)!.what).toBe('Do starts next');
  expect([waits, couldWaitFor]).toEqual([false, null]);
});

test('the page gets the rounds of a loop, and the card the one that runs', async () => {
  const id = toYourTurn([], false, 'C:/shop', looped(READY_MADE.build!, 5));
  expect((await reviews.read(id)).rounds).toBeDefined();
  expect((await reviews.read(toYourTurn())).rounds).toBeUndefined();
  const loopTask = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: looped(READY_MADE.build!, 5), place: { kind: 'normal', folder: 'C:/shop' } }).id;
  const step = (run: number, kind: 'passed' | 'failed', more: object = {}) => {
    store.record(loopTask, { kind: 'started' });
    store.record(loopTask, { kind, run, why: kind === 'passed' ? 'filters now' : 'Failed: Tests', proof: [], ...more });
  };
  const round = async () => {
    const { rounds, round: now, path } = await reviews.read(loopTask);
    return { rounds, now, ends: path.flatMap(({ go }) => (go?.went === 'failed' ? [go.round] : [])) };
  };
  step(1, 'passed');
  expect(await round()).toEqual({ rounds: { of: 5, reached: null, failed: [] }, now: { number: 1, of: 5 }, ends: [] });
  step(2, 'passed');
  step(3, 'failed', { failures: [{ kind: 'test', name: 'keeps the filter' }] });
  expect(await round()).toMatchObject({ rounds: { failed: [{ number: 1, step: 'Check', failed: [expect.stringContaining('keeps the filter')], did: 'filters now', isOld: false }] }, now: { number: 2, of: 5 }, ends: [1] });
  for (const run of [4, 5]) step(run, 'passed');
  step(6, 'failed', { failures: [{ kind: 'review', name: 'Code review', says: 'The filter drops the last row.' }] });
  for (const run of [7, 8, 9]) step(run, 'passed');
  const { rounds, now } = await round();
  expect(rounds!.failed.at(-1)).toMatchObject({ number: 2, step: 'Code review', failed: ['The filter drops the last row.'] });
  expect([rounds!.reached, now]).toEqual([3, undefined]);
});

test('the page says when a task is held, and names one it could wait for only when that makes no circle', async () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  store.create({ ...input, after: [{ task: 1, why: 'uses it' }] });
  expect(await reviews.read(1)).toMatchObject({ couldWaitFor: null, waits: false, pausedUntil: null });
  expect(await reviews.read(2)).toMatchObject({ couldWaitFor: null, waits: true, pausedUntil: null });
  store.create(input);
  expect((await reviews.read(1)).couldWaitFor).toBe(3);
  const until = Date.now() + 60_000;
  store.record(1, { kind: 'started' });
  store.record(1, { kind: 'limit-hit', run: 1, until });
  expect(await reviews.read(1)).toMatchObject({ waits: true, pausedUntil: until });
  store.record(1, { kind: 'abandoned', why: 'x' });
  expect((await reviews.read(1)).couldWaitFor).toBeNull();
});

test('a sharp picture stands as large on the page as what it shows', () => {
  const start = Buffer.alloc(24);
  start.writeUInt32BE(780, 16);
  start.writeUInt32BE(1688, 20);
  mkdirSync(join(proofFolder, '90', '1'), { recursive: true });
  writeFileSync(join(proofFolder, '90', '1', 'page-1-phone-2x.png'), start);
  expect(readPictures(proofFolder, 90, 1, ['page-1-phone-2x.png'])).toMatchObject([{ size: 'phone', width: 390, height: 844 }]);
});

const lookedAt = async (id: number) => (await reviews.read(id)).decisions.map(({ looked }) => looked);
const lookAtAll = async (id: number) => {
  for (const { decision, look } of (await reviews.read(id)).decisions) reviews.look(id, decision.id, look);
};
/** Sends the task back, and lets it come to you again with new evidence at another commit. */
function comeAgain(id: number, evidence: Partial<Evidence> = {}) {
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'passed', run: 4, why: 'ok', proof: [] });
  store.record(id, { kind: 'started' });
  store.saveEvidence(id, { ...store.evidence(id)!, run: 5, at: Date.now() + 1_000, version, ...evidence });
  store.record(id, { kind: 'passed', run: 5, why: 'ok', proof: [] });
}

const sameAs = async (id: number) => (await reviews.read(id)).decisions.map(({ same }) => same);
const later = () => new Promise((done) => setTimeout(done, 5));

test('after your answer everything needs a look again, and the page knows what you saw before it', async () => {
  const id = toYourTurn();
  expect(await lookedAt(id)).toEqual([false]);
  await lookAtAll(id);
  expect([await lookedAt(id), await sameAs(id)]).toEqual([[true], [false]]);
  await later();
  reviews.comment(id, null, 'more room');
  reviews.askForChanges(id);
  await later();
  version = 'v2';
  comeAgain(id);
  expect([await lookedAt(id), await sameAs(id)]).toEqual([[false], [true]]);
  // A look now does not make it new, so its place in the review stays.
  await lookAtAll(id);
  expect([await lookedAt(id), await sameAs(id)]).toEqual([[true], [true]]);
});

test('a decision whose proof changed after your answer is not the same as you saw, also when you looked at it', async () => {
  const id = toYourTurn();
  await lookAtAll(id);
  await later();
  reviews.comment(id, 'd1', 'shorter link');
  reviews.askForChanges(id);
  await later();
  comeAgain(id);
  expect(await sameAs(id)).toEqual([false]);
  await lookAtAll(id);
  expect([await lookedAt(id), await sameAs(id)]).toEqual([[true], [false]]);
});

test('a decision needs a new look when its proof changed, or when you asked to change it', async () => {
  const id = toYourTurn();
  await lookAtAll(id);
  store.saveEvidence(id, { ...store.evidence(id)!, shows: [{ decision: 'd1', kind: 'test', what: 'another test', result: 'passed', note: '', pictures: [] }] });
  expect(await lookedAt(id)).toEqual([false]);
  await lookAtAll(id);
  reviews.comment(id, 'd1', 'shorter link');
  expect(await lookedAt(id)).toEqual([true]);
  reviews.askForChanges(id);
  expect(await lookedAt(id)).toEqual([false]);
});

test('a decision that nothing shows needs a new look after every change of the code', async () => {
  const id = toYourTurn([], false);
  await lookAtAll(id);
  expect(await lookedAt(id)).toEqual([true]);
  version = 'v2';
  expect(await lookedAt(id)).toEqual([false]);
});

test('another picture needs a new look, the same picture does not', async () => {
  const id = toYourTurn();
  const page = (picture: string) => {
    mkdirSync(join(proofFolder, String(id), '3'), { recursive: true });
    writeFileSync(join(proofFolder, String(id), '3', 'page.png'), picture);
    store.saveEvidence(id, { ...store.evidence(id)!, shows: [{ decision: 'd1', kind: 'page', what: '/', result: 'passed', note: '', pictures: ['page.png'] }] });
  };
  page('blue');
  await lookAtAll(id);
  page('blue');
  expect(await lookedAt(id)).toEqual([true]);
  page('green');
  expect(await lookedAt(id)).toEqual([false]);
});

test('the second look shows only what changed since you asked for changes', async () => {
  const id = toYourTurn();
  store.saveEvidence(id, { ...store.evidence(id)!, commit: 'seen', base: 'c1' });
  expect((await reviews.read(id)).since).toBeNull();
  reviews.comment(id, null, 'more room');
  reviews.askForChanges(id);
  files = { 'C:/shop': [...patch('a.ts', 1), ...patch('b.ts', 1)] };
  sinceCommit = { seen: patch('b.ts', 1) };
  comeAgain(id, { commit: 'new', base: 'c1' });
  const { since } = await reviews.read(id);
  expect(since).toMatchObject({ approved: false, asked: [{ decision: null, text: 'more room' }], files: [{ path: 'b.ts' }] });
});

test('work that only came from the main branch is not shown as a change since your last look', async () => {
  const id = toYourTurn();
  store.saveEvidence(id, { ...store.evidence(id)!, commit: 'seen', base: 'c1' });
  reviews.comment(id, null, 'more room');
  reviews.askForChanges(id);
  store.setBase(id, 'c2');
  files = { 'C:/shop': patch('b.ts', 1) };
  sinceCommit = { seen: [...patch('b.ts', 1), ...patch('from-main.ts', 1)] };
  comeAgain(id, { commit: 'new', base: 'c2' });
  expect((await reviews.read(id)).since!.files.map(({ path }) => path)).toEqual(['b.ts']);
});

test('tests that are gone or skipped are compared with the newest list from before the task', async () => {
  const id = toYourTurn();
  expect((await reviews.read(id)).tests).toBeNull();
  lists = { v1: { ran: ['adds'], skipped: ['sorts'] }, older: { ran: ['adds', 'sorts', 'removes'], skipped: [] }, oldest: { ran: ['ancient'], skipped: [] } };
  expect((await reviews.read(id)).tests).toEqual({ gone: ['removes'], skipped: ['sorts'], added: 0 });
});

test('your answer is saved as a decision with a message for your chat, and the page says how far that got', async () => {
  const id = toYourTurn();
  store.record(id, { kind: 'asked', question: 'Which date?', options: ['Today', 'Tomorrow'] });
  expect(await reviews.read(id)).toMatchObject({ question: 'Which date?', options: ['Today', 'Tomorrow'] });
  expect((await reviews.read(id)).message).toBeNull();
  reviews.answer(id, { question: 'Which date?', text: 'Today' });
  expect(store.task(id).decisions.at(-1)).toMatchObject({ answers: 'Which date?' });
  expect(store.task(id).message).toMatchObject({ subject: `lgtm task ${id}: your question is answered`, body: `Run: lgtm history ${id}` });
  const says = async () => (await reviews.read(id)).message;
  expect(await says()).toEqual({ state: 'on its way', text: 'Saved. lgtm is telling your chat.' });
  store.changeMessage(id, store.task(id).message!, { taken: { by: 'l1', pid: 7, at: 1, times: 1 }, problem: undefined });
  expect(await says()).toEqual({ state: 'on its way', text: 'Saved. Your chat gets it when it is free.' });
  store.told(id, store.task(id).message!);
  expect(await says()).toEqual({ state: 'read', text: 'Your chat got your answer.' });
  expect(store.task(id).decisions.at(-1)).toMatchObject({ text: 'Today\nYour answer to: Which date?' });
  expect(await reviews.read(id)).toMatchObject({ question: null, options: [] });
});

test('a question of an agent says who asks, and your answer goes to the agent and not to your chat', async () => {
  const loop = quick(READY_MADE.research!);
  const { id } = store.create({ project: 'shop', title: 'Compare', decisions: [], parts: [], loop, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } });
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'launched', run: 1, agent: { id: 'a1', chat: 'c1' } });
  store.record(id, { kind: 'agent-asked', run: 1, questions: [{ question: 'Is s3cret right?', options: ['Yes', 'No'] }] });
  const { question, number } = questionOf(store.task(id))!;
  expect(await reviews.read(id)).toMatchObject({ asker: 'researcher', asks: true, alert: 'amber', questionNumber: 1, now: `researcher asks you: ${question}`, options: ['Yes', 'No'] });
  expect(() => reviews.answer(id, { question, text: 'Yes' })).toThrow('answered already');
  reviews.answer(id, { question, number: number!, text: 'Yes' });
  expect(store.task(id).message).toBeUndefined();
  const after = await reviews.read(id);
  expect(after).toMatchObject({ asks: false, answered: true, alert: 'grey', now: 'researcher gets your answer now', question: null });
  expect(after).not.toHaveProperty('asker');
});

test('an answer to an older question is refused', async () => {
  const id = toYourTurn();
  store.record(id, { kind: 'asked', question: 'Which place?' });
  expect(() => reviews.answer(id, { question: 'Which date?', text: 'Today' })).toThrow('answered already');
  expect(store.task(id).question).toBe('Which place?');
});

test.each([
  ['closed', 'Saved, but your chat is not open. Open it with `claude --resume abc`, and lgtm tells it by itself.'],
  ['unsure', "Saved, but lgtm can't tell which chat works on this. Tell the right chat to run `lgtm here 1`."],
  ['held', 'Saved, but your chat got the message and did not act on it. Type anything in that chat.'],
  ['not listening', 'Saved, but your chat is open and does not hear lgtm. Type anything in that chat. If that does not help, run `npm run setup` in the folder of lgtm, close the window of that chat, and then open the chat again.'],
] as const)('an answer that nobody got says so, with what you can do: %s', async (problem, text) => {
  const id = toYourTurn();
  store.setChat(id, { id: 'abc', pid: 1 });
  store.record(id, { kind: 'asked', question: 'Which place?' });
  reviews.answer(id, { question: 'Which place?', text: 'Bangkok' });
  store.changeMessage(id, store.task(id).message!, { problem });
  expect((await reviews.read(id)).message).toEqual({ state: 'problem', text });
  expect(store.task(id).decisions.at(-1)).toMatchObject({ text: 'Bangkok\nYour answer to: Which place?' });
});

test('a step that your chat did not read yet waits for it, and is at work after that', async () => {
  const id = toYourTurn();
  reviews.comment(id, null, 'more room');
  reviews.askForChanges(id);
  store.recordAndTell(id, { kind: 'started' }, stepWords);
  expect(await reviews.read(id)).toMatchObject({ alert: 'grey', now: 'Do waits until your chat is free', waitsForChat: true });
  store.told(id, store.task(id).message!);
  const { now, waitsForChat } = await reviews.read(id);
  expect([now, waitsForChat]).toEqual(['Do, done by your terminal', undefined]);
});

test('a step that your chat was not told of turns the card amber and says why', async () => {
  const id = toYourTurn();
  reviews.comment(id, null, 'more room');
  reviews.askForChanges(id);
  store.recordAndTell(id, { kind: 'started' }, stepWords);
  store.changeMessage(id, store.task(id).message!, { problem: 'closed' });
  expect(await reviews.read(id)).toMatchObject({ alert: 'amber', now: 'Your chat is not open. Open it with claude --resume mine, and lgtm tells it by itself', message: { state: 'problem' } });
});

test('a task turns red after the silent minutes of its own project', async () => {
  const quietFor = async (project: string) => {
    const { id } = store.create({ project, title: project, decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: `C:/${project}` } });
    store.record(id, { kind: 'started' }, Date.now() - 600_000);
    store.heard(id, false, Date.now() - 600_000);
    return (await reviews.list()).find((task) => task.id === id)!.alert;
  };
  expect([await quietFor('shop'), await quietFor('patient')]).toEqual(['red', 'grey']);
});

/** A task whose work is at origin after your yes. */
function atOrigin(landing: Landing, asks: boolean): number {
  const id = toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!, landing));
  store.record(id, { kind: 'approved', parts: [], commit: 'c1' });
  for (const run of [4, 5]) {
    store.record(id, { kind: 'started' });
    store.record(id, { kind: 'passed', run, why: 'ok', proof: [], testedCommit: 'tested' });
  }
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'sent-away', run: 6, did: 'Pull request #1 is open on GitHub', says: 'Pull request #1 waits until you merge it on GitHub', asks, pullRequest: { number: 1, url: 'https://github.com/me/shop/pull/1' } });
  return id;
}

test('work at origin shows its pull request, needs you only when it asks, and can be sent back', async () => {
  const id = atOrigin({ kind: 'pull-request', then: 'you', how: 'merge' }, true);
  const review = await reviews.read(id);
  expect(review).toMatchObject({ state: 'away', open: true, isAway: true, canRetry: false, alert: 'amber', now: 'Pull request #1 waits until you merge it on GitHub', pullRequest: { url: 'https://github.com/me/shop/pull/1' }, changeStep: 'do' });
  expect(review.inShort.needed).toEqual({ text: 'Pull request #1 waits until you merge it on GitHub', kind: 'look' });
  expect(review.path.at(-1)).toMatchObject({ go: { step: 'lgtm:merge', went: 'now' } });
  store.record(id, { kind: 'looked', run: 6, says: 'Pull request #1 waits for one check on GitHub', asks: false });
  expect((await reviews.read(id)).alert).toBe('grey');
  expect(() => reviews.retry(id, '')).toThrow();
  reviews.retry(id, 'Use the short name');
  expect(store.task(id).step).toBe('do');
});

test('a task whose pull request is open or merged never says that it is ready to merge here', async () => {
  for (const [then, says] of [['open', 'Done. The pull request is open'], ['checks', 'Done, and merged on GitHub']] as const) {
    const id = atOrigin({ kind: 'pull-request', then, how: 'merge' }, false);
    store.record(id, { kind: 'passed', run: 6, why: 'ok', proof: [] });
    expect(await reviews.read(id)).toMatchObject({ state: 'done', now: says, alert: 'grey', pullRequest: { number: 1 } });
  }
});

test('while you check, the page names your commits that would go to origin with the work', async () => {
  along = ['a1b2c3 Fix the menu'];
  expect((await reviews.read(toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!, { kind: 'push' })))).goesAlong).toEqual(along);
  expect((await reviews.read(toYourTurn())).goesAlong).toEqual([]);
});

test('your yes counts only for the other commits that the page named, and the task remembers them', async () => {
  const id = toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!, { kind: 'push' }));
  along = ['a1b2c3 Fix the menu'];
  const { goesAlong } = await reviews.read(id);
  along = ['d4e5f6 Not finished', ...along];
  await expect(reviews.approve(id, [], { version: 'v1', commit, goesAlong })).rejects.toThrow('Other commits of your main branch would go to origin');
  await reviews.approve(id, [], { version: 'v1', commit, goesAlong: along });
  expect(store.task(id).alongSeen).toEqual(along);
});

test('the page gets the model of each step of an agent, who chose it, and the names to choose from', async () => {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  store.record(id, { kind: 'started', model: { by: 'file', name: 'opus' } });
  reviews.chooseModel(id, 'review', 'haiku');
  const { models, modelNames } = await reviews.read(id);
  expect(modelNames).toEqual(['haiku', 'sonnet', 'opus']);
  expect(models).toEqual([
    { step: 'plan', auto: { by: 'file', name: 'opus' }, yours: null, now: { by: 'file', name: 'opus' } },
    { step: 'review', auto: { by: 'default' }, yours: 'haiku', now: null },
  ]);
  reviews.chooseModel(id, 'review', null);
  expect((await reviews.read(id)).models[1]!.yours).toBeNull();
});

test('a choice that arrives after a newer one of the same window does not count', () => {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  const yours = () => store.task(id).yourModels;
  reviews.chooseModel(id, 'review', 'opus', { window: 'a', number: 2 });
  reviews.chooseModel(id, 'review', 'haiku', { window: 'a', number: 1 });
  reviews.chooseModel(id, 'plan', 'haiku', { window: 'a', number: 1 });
  expect(yours()).toEqual({ review: 'opus', plan: 'haiku' });
  // Another window has numbers of its own, and a choice that lgtm refused is no newer one.
  expect(() => reviews.chooseModel(id, 'plan', 'gpt-6', { window: 'a', number: 9 })).toThrow('not on the list');
  reviews.chooseModel(id, 'plan', 'sonnet', { window: 'a', number: 3 });
  reviews.chooseModel(id, 'review', 'sonnet', { window: 'b', number: 1 });
  expect(yours()).toEqual({ review: 'sonnet', plan: 'sonnet' });
});

test.each([['review', 'gpt-6'], ['review', '--bg'], ['do', 'opus'], ['nope', 'opus']])('step "%s" can not get "%s"', (step, model) => {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  expect(() => reviews.chooseModel(id, step, model)).toThrow(/not on the list|No agent does|no step/);
  expect(store.task(id)).not.toHaveProperty('yourModels');
});

test('a task that ended shows no models to choose', async () => {
  const id = toYourTurn();
  store.record(id, { kind: 'abandoned', why: 'no' });
  expect((await reviews.read(id)).models).toEqual([]);
});

test('the page shows what a task used by step and model, and a limit of its own counts instead of the one in Settings', async () => {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  expect((await reviews.read(id)).tokens).toBeNull();
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'launched', run: 1, agent: { id: 'a1', chat: 'a1' } });
  const none = { input: 0, write5m: 0, write1h: 0, read: 0, output: 0 };
  store.tokens.add('a1', 'a1.jsonl', { readTo: 1, odd: [], isCut: false, said: [{ ...none, message: 'm1', at: 1, model: 'claude-opus-5-6', read: 1_000_000, output: 10 }, { ...none, message: 'm2', at: 1, model: 'claude-haiku-5-5', input: 100 }] });
  const { tokens, overLimit } = await reviews.read(id);
  expect(overLimit).toBeNull();
  expect(tokens).toMatchObject({ used: 50_150, limit: 15_000_000, missing: false, rows: [{ step: 'plan', model: 'claude-haiku-5-5', used: 100 }, { step: 'plan', model: 'claude-opus-5-6', used: 50_050 }] });
  reviews.setTokenLimit(id, null);
  expect((await reviews.read(id)).tokens!.limit).toBeNull();
  reviews.setTokenLimit(id, 20_000_000);
  expect((await reviews.read(id)).tokens!.limit).toBe(20_000_000);
  store.record(id, { kind: 'abandoned', why: 'no' });
  expect((await reviews.read(id)).tokens).toMatchObject({ used: 50_150, limit: null });
});

test('a task over its limit says so, and goes on after you raise it', async () => {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  store.record(id, { kind: 'over-limit', used: 16_200_000, limit: 15_000_000 });
  expect(await reviews.read(id)).toMatchObject({ canRetry: true, overLimit: { used: 16_200_000, limit: 15_000_000 }, now: 'Stopped at Plan. The task used 16.2 million weighted tokens, and its limit is 15 million' });
  expect(() => reviews.setTokenLimit(id, 16_000_000)).toThrow('choose a higher limit');
  reviews.setTokenLimit(id, 30_000_000);
  expect(await reviews.read(id)).toMatchObject({ canRetry: false, overLimit: null, now: 'Plan starts next' });
  store.record(id, { kind: 'over-limit', used: 31_000_000, limit: 30_000_000 });
  reviews.retry(id, '');
  expect(store.history(id).at(-1)!.kind).toBe('one-more-step');
  expect(await reviews.read(id)).toMatchObject({ overLimit: null, now: 'Plan starts next' });
});

test('the switch of a swarm asks for the agent "builder" only where your chat would do the work', () => {
  checks = [{ name: 'Tests', run: 'npm test', minutes: 5 }];
  hasBuilder = false;
  const create = (loop: Loop) => store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'mine', pid: 7 }, loop, place: { kind: 'normal', folder: 'C:/shop' } }).id;
  expect(() => reviews.setSwarm(create(READY_MADE.build!), 5)).toThrow('The agent "builder" is not installed');
  const research = create(READY_MADE.research!);
  reviews.setSwarm(research, 5);
  expect(store.task(research).swarm).toMatchObject({ most: 5 });
});

test('the switch of a swarm turns on and off until the work begins, and your terminal gets its step back', async () => {
  const { id } = store.create({
    project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link' }], parts: [], chat: { id: 'mine', pid: 7 },
    loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' },
  });
  const workOf = () => store.task(id).loop.steps.find((step) => step.id === 'do')!.who;
  expect((await reviews.read(id)).swarm).toMatchObject({ most: null, locked: expect.stringContaining('the project has no checks') });
  expect(() => reviews.setSwarm(id, 5)).toThrow('A swarm is not possible, because the project has no checks');
  checks = [{ name: 'Tests', run: 'npm test', minutes: 5 }];
  expect((await reviews.read(id)).swarm).toMatchObject({ most: null, locked: null, agents: [] });
  store.record(id, { kind: 'started' });
  reviews.setSwarm(id, 3);
  expect([(await reviews.read(id)).swarm!.most, workOf()]).toEqual([3, 'builder']);
  reviews.setSwarm(id, null);
  expect([(await reviews.read(id)).swarm, workOf()]).toMatchObject([{ most: null, offers: 3 }, 'main']);

  store.record(id, { kind: 'passed', run: 1, why: 'a plan', proof: [] });
  store.record(id, { kind: 'started' });
  expect(() => reviews.setSwarm(id, 5)).toThrow();
  expect(store.task(id)).not.toHaveProperty('swarm');
  expect((await reviews.read(id)).swarm).toBeNull();
});
