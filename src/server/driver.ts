import { readResult } from '../core/answer.ts';
import { brief } from '../core/brief.ts';
import { LGTM, MAIN, YOU } from '../core/loop.ts';
import { type Limits, waitsFor } from '../core/schedule.ts';
import { stepOf, type Task } from '../core/task.ts';
import type { Agent, Host } from '../host/host.ts';
import { limitEnds } from '../host/usage-limit.ts';
import type { Store } from '../store/store.ts';

type Options = {
  store: Store;
  host: Host;
  limits: Limits;
  makePlace: (task: Task) => Promise<void>;
  /** For the cheap model in tests. */
  model?: string;
};

const START_LIMIT_MS = 60_000;

const NO_RESULT = 'Your last reply has no LGTM line. Reply again with the full result, and end with "LGTM: passed - why" or "LGTM: failed - why".';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Moves every open task on by one step at a time. It keeps nothing itself, so a new server continues from the store. */
export function createDriver({ store, host, limits, makePlace, model }: Options) {
  const busy = new Set<number>();
  const reminded = new Set<string>();

  async function giveToMain(task: Task, run: number): Promise<void> {
    await host.wake(task.terminal, `lgtm task ${task.id}: ${stepOf(task).name}`, `Run: lgtm history ${task.id}`);
    store.record(task.id, { kind: 'given', run });
  }

  async function launch(task: Task, run: number): Promise<void> {
    const { who, name } = stepOf(task);
    const title = `lgtm ${task.id} ${name}`;
    const agent = await host.startAgent({ role: who, folder: task.place.folder, title, ...(model && { model }) });
    store.record(task.id, { kind: 'launched', run, agent });
  }

  async function giveToAgent(task: Task, run: number, agent: Agent, launchedAt: number): Promise<void> {
    const ready = await host.isReady(agent);
    if (ready === 'waiting') return store.heard(task.id, true);
    if (ready === 'starting') {
      if (Date.now() - launchedAt < START_LIMIT_MS) return;
      await host.stopAgent(agent).catch(() => {});
      throw new Error(`${stepOf(task).who} did not start within a minute`);
    }
    await host.giveWork(agent, brief(task, store.history(task.id)));
    store.record(task.id, { kind: 'given', run });
    store.heard(task.id);
  }

  async function finish(task: Task, run: number, agent: Agent, text: string): Promise<void> {
    const until = limitEnds(text, Date.now());
    const result = readResult(text);
    const key = `${task.id}/${run}`;
    if (until === null && !result && !reminded.has(key)) {
      reminded.add(key);
      return host.giveWork(agent, NO_RESULT);
    }
    reminded.delete(key);

    if (until !== null) store.record(task.id, { kind: 'limit-hit', run, until });
    else if (!result) store.record(task.id, { kind: 'failed', run, why: `${stepOf(task).who} gave no result`, proof: [text] });
    else {
      if (result.passed && result.parts.length && !task.parts.length) {
        store.record(task.id, { kind: 'parts-set', parts: result.parts });
      }
      store.record(task.id, { kind: result.passed ? 'passed' : 'failed', run, why: result.why, proof: [text] });
    }
    await host.stopAgent(agent).catch(() => {});
  }

  async function follow(task: Task, run: number, agent: Agent): Promise<void> {
    const state = await host.look(agent);
    if (state === 'gone') {
      store.record(task.id, { kind: 'failed', run, why: `${stepOf(task).who} stopped before it was finished`, proof: [] });
      await host.stopAgent(agent).catch(() => {});
      return;
    }
    store.heard(task.id, state === 'waiting');
    const text = state === 'idle' ? await host.readAnswer(agent) : null;
    if (text !== null) await finish(task, run, agent, text);
  }

  async function moveOn(task: Task): Promise<void> {
    const { state } = task;
    if (state.kind === 'ready' && !task.placeReady) {
      try {
        await makePlace(task);
        store.record(task.id, { kind: 'place-ready' });
      } catch (error) {
        store.record(task.id, { kind: 'place-failed', why: message(error) });
      }
      return;
    }

    if (state.kind === 'ready' || state.kind === 'paused') {
      const { who } = stepOf(task);
      // TODO(L5): lgtm runs the checks here.
      if (who === LGTM || who === YOU) return;
      if (waitsFor(task, store.openTasks(), limits, Date.now())) return;
      return moveOn(store.record(task.id, { kind: 'started' }));
    }

    if (state.kind !== 'running') return;
    if (state.given) return state.agent && follow(task, state.run, state.agent);
    try {
      if (stepOf(task).who === MAIN) await giveToMain(task, state.run);
      else if (state.agent) await giveToAgent(task, state.run, state.agent, state.heardAt ?? 0);
      else await launch(task, state.run);
    } catch (error) {
      store.record(task.id, { kind: 'failed', run: state.run, why: message(error), proof: [] });
    }
  }

  return {
    /** One round over all open tasks. A task that is still busy from an earlier round is left alone. */
    async round(): Promise<void> {
      const free = store.openTasks().filter((task) => !busy.has(task.id));
      await Promise.all(
        free.map(async (task) => {
          busy.add(task.id);
          try {
            await moveOn(task);
          } catch (error) {
            console.error(`Task ${task.id}: ${message(error)}`);
          } finally {
            busy.delete(task.id);
          }
        }),
      );
    },
  };
}
