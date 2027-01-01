import { dirname } from 'node:path';
import { adviceRequest, isAdvice } from '../core/advice.ts';
import { readResult } from '../core/answer.ts';
import { askAgain, type Lesson, lessonRequest, readLessons, wikiRequest } from '../core/lesson.ts';
import { agentsAtWork, type Limits } from '../core/schedule.ts';
import { ADVICE_LATE_MS, NotAllowed, type Task } from '../core/task.ts';
import { type Agent, agentTitle, type Host, LESSONS_TITLE } from '../host/host.ts';
import type { Learning, Uses } from '../store/lessons.ts';
import type { Store } from '../store/store.ts';
import { moveErrand } from './errand.ts';
import type { Knowledge } from './knowledge.ts';
import type { TokenCounter } from './tokens.ts';

const ROLE = 'adviser';
const MOST_TASKS = 5;
const AGAIN_AFTER_MS = 60 * 60_000;

type Options = {
  store: Store;
  /** Says when a task used more tokens than it may. */
  tokens: Pick<TokenCounter, 'over'>;
  host: Host;
  limits: Limits;
  knowledge: Knowledge;
  /** The folder of the wiki, or null when you have none. */
  wiki: () => string | null;
  /** Reads by itself once this many ended tasks wait. Null means only when you ask. */
  lessonsAfter: () => number | null;
  folderOf: (project: string) => string;
  model?: string;
};

type Running = Extract<Learning, { kind: 'running' }>;
export type LessonsAnswer = {
  /** `given` is null while no task got the lesson. */
  lessons: (Lesson & { shownBy: string | null; given: Uses | null })[];
  waiting: { id: number; title: string }[];
  now: { kind: 'idle' } | { kind: 'reading' | 'writing'; asksInTerminal: boolean } | { kind: 'failed'; why: string };
  /** The wiki doesn't know about these yet. */
  untold: number;
  wiki: boolean;
  lessonsAfter: number | null;
};
export type Adviser = ReturnType<typeof createAdviser>;

export function createAdviser({ store, tokens, host, limits, knowledge, wiki, lessonsAfter, folderOf, model }: Options) {
  const keyOf = (task: number, ask: number) => `${task}/${ask}`;
  /** The agents this server follows, so that one nobody waits for any more is stopped. Those of an earlier server are in it from the start, because the next round of a loop can begin before the first look at them. */
  const following = new Map<string, Agent>(store.openTasks().flatMap(({ id, advice }) => (advice?.kind === 'asked' && advice.agent ? [[keyOf(id, advice.ask), advice.agent] as const] : [])));
  let busy = false;

  const isFull = () => agentsAtWork(store.tasksInPlay(), limits) >= limits.agentsAtOnce;
  async function stop(key: string): Promise<void> {
    const agent = following.get(key);
    following.delete(key);
    if (agent) await host.stopAgent(agent).catch(() => {});
  }

  async function advise(task: Task): Promise<void> {
    const { advice } = task;
    if (advice?.kind !== 'asked' || (!advice.agent && isFull())) return;
    const over = !advice.agent && advice.byItself ? await tokens.over(task.id) : null;
    if (over) {
      return void store.record(task.id, { kind: 'no-advice', ask: advice.ask, why: `${over.uncounted ? "lgtm can't count the tokens of this task" : 'The task is over its limit of tokens'}, so lgtm did not ask the adviser` });
    }
    // You may have answered while lgtm counted.
    const now = store.task(task.id).advice;
    if (now?.kind !== 'asked' || now.ask !== advice.ask) return;
    const { ask, kind: _, byItself: __, ...errand } = advice;
    const key = keyOf(task.id, ask);
    if (errand.agent) following.set(key, errand.agent);
    const news = await moveErrand(host, errand, {
      role: ROLE, folder: task.place.folder, title: agentTitle(task.id, 'advice'), isWhole: isAdvice, ...(model && { model }),
      text: () => adviceRequest(task, store.history(task.id), knowledge.for(task)),
    });
    if (!news) return;
    if (news.kind === 'moved') {
      if (news.errand.agent) following.set(key, news.errand.agent);
      return void store.record(task.id, { kind: 'advice-moved', ask, errand: news.errand });
    }
    store.record(task.id, news.kind === 'answered' ? { kind: 'advised', ask, text: news.text } : { kind: 'no-advice', ask, why: news.why });
    await stop(key);
  }

  const failed = (why: string, notBefore = Date.now() + AGAIN_AFTER_MS): Learning => ({ kind: 'failed', at: Date.now(), why, notBefore });
  const endedOf = (ids: number[]) => ids.map((id) => store.lessons.withLines(store.task(id)));

  /** The stage after the lessons, or null when the wiki has nothing new to hear. */
  function toWiki(tasks: number[], agent?: Agent): Learning | null {
    const telling = store.lessons.untold().map(({ id, state }) => ({ lesson: id, state }));
    if (!wiki() || (!telling.length && !tasks.some((id) => store.task(id).decisions.length))) return null;
    return { kind: 'running', stage: 'wiki', tasks, telling, at: Date.now(), given: false, ...(agent && { agent }) };
  }

  /** `learn` never comes here for the wiki without a folder. */
  function requestOf(run: Running, folder: string | null): string {
    const ended = endedOf(run.tasks);
    if (run.stage === 'wiki') {
      const lessons = store.lessons.all();
      const told = run.telling.flatMap(({ lesson, state }) => lessons.filter(({ id }) => id === lesson).map((one) => ({ ...one, state })));
      return wikiRequest(folder!, told, ended.map(({ task }) => task));
    }
    const projects = new Set(ended.map(({ task }) => task.project));
    return lessonRequest(ended, store.lessons.all().filter(({ project, state }) => state === 'in use' && projects.has(project)));
  }

  async function answered(run: Running, text: string): Promise<Learning | null> {
    const result = readResult(text);
    if (run.stage === 'wiki') {
      if (!result?.passed) return failed(result ? `The wiki was not changed. ${result.why}` : 'The adviser did not say whether the wiki was changed');
      store.lessons.told(run.telling);
      return null;
    }
    if (!result) return failed('The adviser gave no result');
    const ended = endedOf(run.tasks);
    const learned = readLessons(text, ended, store.lessons.all());
    if (learned.problems.length && run.stage === 'lessons') {
      await host.tellAgent(run.agent!, askAgain(learned.problems));
      return { ...run, stage: 'lessons again' };
    }
    store.lessons.learned(ended.map(({ task }) => task), learned);
    return toWiki(run.tasks, run.agent);
  }

  function begin(): Learning | null {
    const tasks = store.lessons.waiting().slice(0, MOST_TASKS).map(({ id }) => id);
    if (tasks.length) return { kind: 'running', stage: 'lessons', tasks, at: Date.now(), given: false };
    return store.lessons.untold().length ? toWiki([]) : null;
  }

  async function learn(): Promise<void> {
    const run = store.lessons.learning();
    if (run?.kind !== 'running') {
      const enough = lessonsAfter();
      const due = enough !== null && store.lessons.waiting().length >= enough && (run?.notBefore ?? 0) <= Date.now();
      if (due) store.lessons.setLearning(begin());
      return;
    }
    if (run.agent) following.set('lessons', run.agent);
    const folder = wiki();
    // You took the wiki out of the settings meanwhile. What it didn't hear stays untold.
    if (run.stage === 'wiki' && !folder) {
      store.lessons.setLearning(null);
      return stop('lessons');
    }
    if (!run.agent && isFull()) return;
    const news = await moveErrand(host, run, {
      role: ROLE, folder: folder ? dirname(folder) : folderOf(store.task(run.tasks[0]!).project), title: LESSONS_TITLE, ...(model && { model }),
      text: () => requestOf(run, folder),
    });
    if (!news) return;
    if (news.kind === 'moved') return store.lessons.setLearning({ ...run, ...news.errand });
    let next: Learning | null;
    try {
      next = news.kind === 'answered' ? await answered(run, news.text) : failed(news.why, news.until);
    } catch (error) {
      next = failed((error as Error).message);
    }
    store.lessons.setLearning(next);
    if (next?.kind !== 'running') await stop('lessons');
  }

  return {
    /** One round over everything the adviser was asked. */
    async round(): Promise<void> {
      if (busy) return;
      busy = true;
      try {
        for (const task of store.openTasks()) {
          try {
            await advise(task);
          } catch (error) {
            // A loop waits until the adviser begins, so it has to hear that this never happens.
            const { advice } = store.task(task.id);
            if (advice?.kind === 'asked') store.record(task.id, { kind: 'no-advice', ask: advice.ask, why: (error as Error).message });
          }
        }
        await learn();
        const wanted = new Set(store.openTasks().flatMap(({ id, advice }) => (advice?.kind === 'asked' ? [keyOf(id, advice.ask)] : [])));
        for (const key of following.keys()) if (key !== 'lessons' && !wanted.has(key)) await stop(key);
      } catch (error) {
        console.error(`Adviser: ${(error as Error).message}`);
      } finally {
        busy = false;
      }
    },

    ask: (id: number): Task => store.record(id, { kind: 'advice-asked' }),

    /** Reads the ended tasks now. */
    readTasks(): string {
      if (store.lessons.learning()?.kind === 'running') return 'The adviser is already reading.';
      const run = begin();
      if (!run) throw new NotAllowed('No ended task has something new to teach');
      store.lessons.setLearning(run);
      const count = run.kind === 'running' ? run.tasks.length : 0;
      return count ? `The adviser reads ${count === 1 ? 'one ended task' : `${count} ended tasks`}. New lessons appear on the Lessons page.` : 'The adviser brings the wiki up to date.';
    },

    /** The agent that reads the ended tasks now. */
    reader(): Agent | null {
      const run = store.lessons.learning();
      return (run?.kind === 'running' && run.agent) || null;
    },

    choose: store.lessons.choose,

    lessons(): LessonsAnswer {
      const run = store.lessons.learning();
      const uses = store.lessons.uses();
      const ended = new Map<number, ReturnType<typeof store.lessons.withLines>>();
      const linesOf = (id: number) => ended.get(id) ?? ended.set(id, store.lessons.withLines(store.task(id))).get(id)!;
      return {
        lessons: store.lessons.all().map((lesson) => ({ ...lesson, shownBy: linesOf(lesson.task).lines.find(({ id }) => id === lesson.line)?.what ?? null, given: uses.get(lesson.id) ?? null })),
        waiting: store.lessons.waiting().map(({ id, title }) => ({ id, title })),
        now: !run ? { kind: 'idle' } : run.kind === 'failed' ? { kind: 'failed', why: run.why } : { kind: run.stage === 'wiki' ? 'writing' : 'reading', asksInTerminal: !!run.waiting },
        untold: wiki() ? store.lessons.untold().length : 0,
        wiki: wiki() !== null,
        lessonsAfter: lessonsAfter(),
      };
    },
  };
}

/** What the page shows about advice for a task. */
export type AdviceView =
  | { kind: 'asked'; late: boolean; asksInTerminal: boolean }
  | { kind: 'given'; text: string; late: boolean }
  | { kind: 'none'; why: string };
export const viewAdvice = ({ advice }: Task): AdviceView | null =>
  advice?.kind === 'asked' ? { kind: 'asked', late: Date.now() - advice.at > ADVICE_LATE_MS, asksInTerminal: !!advice.waiting } : (advice ?? null);
