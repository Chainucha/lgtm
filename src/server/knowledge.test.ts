import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Evidence } from '../core/proof.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { readableProjects } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { createKnowledge, type Knowledge } from './knowledge.ts';

let home: string;
let store: Store;
let knowledge: Knowledge;

const project = (...lines: string[]) => writeFileSync(join(home, 'projects/shop.yaml'), ['name: Shop', 'folder: C:/shop', 'team: build', ...lines].join('\n'));
const CHECKS = ['checks:', '  - name: Tests', '    run: npm test', '  - name: Browser', '    run: npm run e2e', '    once: true', 'scripts:', '  - name: seed', '    run: npm run seed', '    for: data'];
const proofFolder = (task: number, run: number) => join(home, 'proof', String(task), String(run));

function newTask(title: string) {
  return store.create({ project: 'shop', title, decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } });
}
function seen(task: number, run: number, ok: boolean, command = 'npm run e2e') {
  const evidence: Evidence = { run, at: 5, version: 'v1', steady: true, commit: 'c1', shows: [], checks: [{ name: 'Browser', command, ok, seconds: 1, log: '2-browser.log', end: '' }] };
  store.saveEvidence(task, evidence);
  mkdirSync(proofFolder(task, run), { recursive: true });
  writeFileSync(join(proofFolder(task, run), '2-browser.log'), 'log');
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-knowledge-'));
  mkdirSync(join(home, 'projects'));
  project(...CHECKS);
  store = openStore(join(home, 'lgtm.db'), { limits: { agentsAtOnce: 2, openTasksPerProject: () => 3 }, secretsOf: () => [] });
  knowledge = createKnowledge({ store, wiki: () => null, projects: () => readableProjects(home), proofFolder });
});
afterEach(() => store.close());

test('gives the scripts, and the last result of this task or else of the project', () => {
  const first = newTask('One');
  const second = newTask('Two');
  expect(knowledge.for(second)).toMatchObject({ scripts: [{ name: 'seed', run: 'npm run seed', for: 'data' }], once: [{ name: 'Browser', command: 'npm run e2e' }] });
  expect(knowledge.for(second).once[0]).not.toHaveProperty('last');

  seen(first.id, 2, false);
  expect(knowledge.for(second).once[0]!.last).toEqual({ ok: false, steady: true, version: 'v1', commit: 'c1', at: 5, task: first.id, log: join(proofFolder(first.id, 2), '2-browser.log') });

  seen(second.id, 1, true);
  seen(first.id, 3, false);
  expect(knowledge.for(second).once[0]!.last).toMatchObject({ ok: true, task: null, log: join(proofFolder(second.id, 1), '2-browser.log') });
});

test('a result of another command is left out, and so is a log that is gone', () => {
  const task = newTask('One');
  seen(task.id, 1, true, 'npm run e2e -- --old');
  expect(knowledge.for(task).once).toEqual([{ name: 'Browser', command: 'npm run e2e' }]);
  store.saveEvidence(task.id, { ...store.evidence(task.id)!, run: 2, checks: [{ name: 'Browser', command: 'npm run e2e', ok: true, seconds: 1, log: '2-browser.log', end: '' }] });
  expect(knowledge.for(task).once[0]!.last).toBeDefined();
  expect(knowledge.for(task).once[0]!.last).not.toHaveProperty('log');
});

test('a mistake in the project file leaves these out and does not break the rest', () => {
  const task = newTask('One');
  project('checks: nonsense');
  expect(knowledge.for(task)).toEqual({ lessons: [], pages: [], scripts: [], once: [] });
});
