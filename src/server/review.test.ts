import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readPatch, sameLines } from '../core/changes.ts';
import { type Loop, withMerge } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import type { Part } from '../core/task.ts';
import type { MergeTrouble } from '../folders/merge.ts';
import { openStore, type Store } from '../store/store.ts';
import { readPictures } from './pictures.ts';
import { createReviews, type Reviews } from './review.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: 3 };
const patch = (path: string, line: number) =>
  readPatch(`diff --git a/${path} b/${path}\nindex 1..2\n--- a/${path}\n+++ b/${path}\n@@ -${line},2 +${line},2 @@\n same\n-old\n+new`);
const LOW: Part = { id: 'p1', name: 'button', risk: 'low', changesDatabase: false };
const HIGH: Part = { id: 'p2', name: 'saved filters', risk: 'high', changesDatabase: true };

let store: Store;
let reviews: Reviews;
let proofFolder: string;
let version: string;
let commit: string | null;
let leftOut: string[];
let trouble: MergeTrouble | null;
let merge: 'merged' | 'waiting';
let files: Record<string, ReturnType<typeof patch>>;

beforeEach(() => {
  store = openStore(join(mkdtempSync(join(tmpdir(), 'lgtm-review-')), 'lgtm.db'), { limits, secretsOf: () => ['s3cret'] });
  version = 'v1';
  commit = 'c1';
  leftOut = [];
  trouble = null;
  merge = 'waiting';
  files = {};
  proofFolder = mkdtempSync(join(tmpdir(), 'lgtm-proof-'));
  reviews = createReviews({
    proofFolder, store, limits, silentAfterMs: 60_000,
    projectOf: () => ({ name: 'Shop', folder: 'C:/shop', team: 'build', checks: [], env_files: 'leave', merge: 'hand' }),
    teamOf: () => 'Build',
    versionOf: async () => version,
    mergeStateOf: async () => ({ state: merge, into: 'main' }),
    newestCommit: async () => commit,
    leftOut: async () => leftOut,
    mergeTrouble: async () => trouble,
    changesSince: async (folder) => ({ version, files: files[folder] ?? [] }),
  });
});
afterEach(() => store.close());

function toYourTurn(parts: Part[] = [], proven = true, folder = 'C:/shop', loop: Loop = READY_MADE.build!) {
  const task = store.create({
    project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link' }], parts, terminal: 't1',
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

test('an approval with proof starts code review', async () => {
  const id = toYourTurn();
  await reviews.approve(id, [], 'v1');
  expect(store.task(id).step).toBe('review');
  expect(store.history(id).at(-1)).toMatchObject({ what: 'You approved the result', went: 'well' });
});

test('an approval without proof is recorded as approved without evidence', async () => {
  const id = toYourTurn([], false);
  await reviews.approve(id, [], 'v1');
  expect(store.history(id).at(-1)).toMatchObject({ what: 'You approved the result, without evidence', why: 'Nothing showed: in the link' });
});

test('an approval of an older version is refused', async () => {
  const id = toYourTurn();
  version = 'v2';
  await expect(reviews.approve(id, [], 'v1')).rejects.toThrow('The code changed');
  expect(store.task(id).step).toBe('you');
});

test('a high-risk part is approved on its own, never as part of a group', async () => {
  const id = toYourTurn([LOW, HIGH]);
  await expect(reviews.approve(id, ['p1', 'p2'], 'v1')).rejects.toThrow('on its own');
  await reviews.approve(id, ['p1'], 'v1');
  expect((await reviews.read(id)).parts.map(({ approved }) => approved)).toEqual([true, false]);
  await reviews.approve(id, ['p2'], 'v1');
  expect(store.task(id).step).toBe('review');
});

test('your yes covers the commit you saw, and an earlier yes to a part ends when the code changes', async () => {
  const id = toYourTurn([LOW, HIGH]);
  await reviews.approve(id, ['p1'], 'v1');
  [version, commit] = ['v2', 'c2'];
  await reviews.approve(id, ['p2'], 'v2');
  expect(store.task(id).state).toEqual({ kind: 'your-turn', approved: ['p2'], commit: 'c2' });
  expect(store.history(id).at(-1)!.why).toContain('your earlier approvals no longer count');
  await reviews.approve(id, ['p1'], 'v2');
  expect(store.task(id)).toMatchObject({ step: 'review', approvedCommit: 'c2' });
});

test('the page says that your yes merges, and which files that would leave out', async () => {
  leftOut = ['new.ts'];
  expect(await reviews.read(toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!)))).toMatchObject({ mergedByLgtm: true, leftOut: ['new.ts'] });
  expect(await reviews.read(toYourTurn())).toMatchObject({ mergedByLgtm: false, leftOut: [] });
});

test('while the task waits for your check, the page says what a merge would run into, only when lgtm merges', async () => {
  trouble = { into: 'main', clash: ['list.ts'], unsaved: ['notes.md'], folder: 'C:/shop' };
  const id = toYourTurn([], true, 'C:/shop', withMerge(READY_MADE.build!));
  expect((await reviews.read(id)).mergeTrouble).toEqual(trouble);
  expect((await reviews.read(toYourTurn())).mergeTrouble).toBeNull();
  await reviews.approve(id, [], 'v1');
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
    await reviews.approve(id, [], 'v1');
    store.record(id, { kind: 'started' });
    store.record(id, { kind: 'passed', run: 4, why: 'ok', proof: [] });
    return id;
  };
  const one = await finish();
  expect(await reviews.list()).toMatchObject([{ id: one, open: false, alert: 'amber', now: `Done. Merge lgtm/task-${one} into main when you want it` }]);
  merge = 'merged';
  const two = await finish();
  expect((await reviews.list()).find(({ id }) => id === two)).toMatchObject({ alert: 'grey', now: 'Done and merged into main' });
});

test('the list says what a task waits for, and asks for you when that was abandoned', async () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], terminal: 't1', loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  const { id } = store.create({ ...input, after: [1] });
  const line = async () => (await reviews.list()).find((task) => task.id === id);
  expect(await line()).toMatchObject({ after: [1], now: 'Plan waits for task 1', alert: 'grey' });
  store.record(1, { kind: 'abandoned', why: 'not needed' });
  const stuck = { now: 'Plan waits for task 1, which was abandoned. Run lgtm unlink 2 --after 1 to go on without it, or abandon this one too', alert: 'amber' };
  expect(await line()).toMatchObject(stuck);
  expect(await reviews.read(id)).toMatchObject({ ...stuck, asksInTerminal: true });
});

test('the page removes a link only when the task before it was abandoned', () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], terminal: 't1', loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  store.create(input);
  const { id } = store.create({ ...input, after: [1] });
  expect(() => reviews.stopWaiting(id, 1)).toThrow('Task 1 was not abandoned, so the page keeps this link. To remove it anyway, run lgtm unlink 3 --after 1');
  expect(() => reviews.stopWaiting(id, 2)).toThrow("Task 3 doesn't wait for task 2");
  expect(store.task(id).after).toEqual([1]);

  store.record(1, { kind: 'abandoned', why: 'not needed' });
  reviews.stopWaiting(id, 1);
  expect(store.task(id).after).toEqual([]);
  expect(store.history(id).at(-1)!.what).toBe('No longer waits for task 1');
});

test('a paused task names the task it waits for as soon as the limit is over', async () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], terminal: 't1', loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  const { id } = store.create(input);
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'linked', after: [1] });
  store.record(id, { kind: 'limit-hit', run: 1, until: Date.now() - 1 });
  expect((await reviews.read(id)).now).toBe('Plan waits for task 1');
});

test('warns when two tasks change the same lines of a file', async () => {
  const one = toYourTurn([], true, 'C:/a');
  const two = toYourTurn([], true, 'C:/b');
  files = { 'C:/a': [...patch('list.ts', 10), ...patch('far.ts', 1)], 'C:/b': [...patch('list.ts', 10), ...patch('far.ts', 90)] };
  expect((await reviews.read(one)).overlaps).toEqual([{ task: two, title: 'Filter', files: ['list.ts'] }]);
});

test('reads new, changed and binary files from a patch', () => {
  const all = readPatch(
    'diff --git a/new.ts b/new.ts\nnew file mode 100644\n--- /dev/null\n+++ b/new.ts\n@@ -0,0 +1,2 @@\n+a\n+--b\ndiff --git a/x.png b/x.png\nBinary files differ',
  );
  expect(all.map(({ path, added, removed }) => [path, added, removed])).toEqual([['new.ts', 2, 0], ['x.png', 0, 0]]);
  expect(sameLines(all, all)).toEqual(['new.ts']);
});

test('a page shows how it looked in the last try, and says when nothing changed', async () => {
  const png = (width: number, height: number, end = '') => {
    const start = Buffer.alloc(24);
    start.writeUInt32BE(width, 16);
    start.writeUInt32BE(height, 20);
    return Buffer.concat([start, Buffer.from(end)]);
  };
  const id = toYourTurn();
  const save = (run: number, end: string) => {
    mkdirSync(join(proofFolder, String(id), String(run)), { recursive: true });
    writeFileSync(join(proofFolder, String(id), String(run), 'page-1-phone.png'), png(390, 2000, end));
    const shows = [{ decision: 'd1', kind: 'page' as const, what: '/', result: 'passed' as const, note: '', pictures: ['page-1-phone.png'] }];
    store.saveEvidence(id, { run, at: run, version: 'v1', steady: true, checks: [], shows });
  };
  save(4, 'old');
  save(5, 'new');
  const shown = async () => (await reviews.read(id)).decisions[0]!.shows[0]!;
  expect(await shown()).toMatchObject({
    pictures: [{ size: 'phone', src: `/proof/${id}/5/page-1-phone.png`, width: 390, height: 2000 }],
    before: { label: 'Last try', same: false, pictures: [{ src: `/proof/${id}/4/page-1-phone.png` }] },
  });
  save(6, 'new');
  expect((await shown()).before).toMatchObject({ same: true });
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

test('the page says when a task is held, and names one it could wait for only when that makes no circle', async () => {
  const input = { project: 'shop', title: 'Filter', decisions: [], parts: [], terminal: 't1', loop: READY_MADE.build!, place: { kind: 'normal' as const, folder: 'C:/shop' } };
  store.create(input);
  store.create({ ...input, after: [1] });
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
