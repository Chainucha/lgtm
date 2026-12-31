import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { openStore } from './store.ts';

const options = { limits: { agentsAtOnce: 2, openTasksPerProject: () => 3 }, secretsOf: () => [] };

// The child works through a task without a pause until it is killed.
const child = (file: string) => `
  import { openStore } from ${JSON.stringify(new URL('./store.ts', import.meta.url).href)};
  import { READY_MADE } from ${JSON.stringify(new URL('../core/ready-made.ts', import.meta.url).href)};
  const store = openStore(${JSON.stringify(file)}, { limits: { agentsAtOnce: 2, openTasksPerProject: () => 3 }, secretsOf: () => [] });
  const { id } = store.create({ project: 'shop', title: 't', decisions: [], parts: [], loop: READY_MADE.build, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'x' } });
  console.log('working');
  for (let run = 1; ; ) {
    const { state } = store.task(id);
    if (state.kind === 'ready') store.record(id, { kind: 'started' });
    else if (state.kind === 'running') store.record(id, { kind: 'passed', run: run++, why: 'ok', proof: [] });
    else store.record(id, { kind: 'changes-requested', why: 'again' });
  }`;

test.each([20, 60, 110])('killed after %i ms of work, the task continues where it was', async (ms) => {
  const file = join(mkdtempSync(join(tmpdir(), 'lgtm-crash-')), 'lgtm.db');
  const worker = spawn(process.execPath, ['--input-type=module', '-e', child(file)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => worker.stdout.once('data', resolve));
  await new Promise((resolve) => setTimeout(resolve, ms));
  const gone = new Promise((resolve) => worker.once('exit', resolve));
  worker.kill('SIGKILL');
  await gone;

  const store = openStore(file, options);
  const task = store.task(1);
  const history = store.history(1);
  const starts = history.filter((line) => line.what.includes('started'));
  expect(starts.length).toBeGreaterThan(0);
  expect(task.runs).toBe(starts.length);

  if (task.state.kind === 'ready') expect(store.record(1, { kind: 'started' }).step).toBe(task.step);
  if (task.state.kind === 'running') {
    expect(history.at(-1)!.step).toBe(task.step);
    const next = store.record(1, { kind: 'passed', run: task.state.run, why: 'ok', proof: [] });
    expect(next.step).not.toBe(task.step);
  }
  store.close();
});
