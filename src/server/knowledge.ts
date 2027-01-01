import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Known } from '../core/brief.ts';
import { matches } from '../core/match.ts';
import type { Task } from '../core/task.ts';
import type { Project } from '../store/files.ts';
import type { Store } from '../store/store.ts';

const MOST_LESSONS = 5;
const MOST_PAGES = 3;
/** Reports of single sessions. The other pages already hold what matters from them. */
const LEFT_OUT = 'sources';

/** The wiki lists every page once, as "- [[page]]: what it says", under a heading that names its folder. */
function readIndex(wiki: string): Known['pages'] {
  let text: string;
  try {
    text = readFileSync(join(wiki, 'index.md'), 'utf8');
  } catch {
    return [];
  }
  let folder = '';
  return text.split(/\r?\n/).flatMap((line) => {
    folder = /^## (.+)/.exec(line)?.[1]?.trim().toLowerCase() ?? folder;
    const [, name, about] = /^- \[\[([\w-]+)\]\]: (.+)/.exec(line) ?? [];
    const file = name && folder !== LEFT_OUT ? join(wiki, folder, `${name}.md`) : '';
    return file && existsSync(file) ? [{ file, about: about! }] : [];
  });
}

export type Knowledge = ReturnType<typeof createKnowledge>;

type Options = {
  store: Store;
  wiki: () => string | null;
  /** Leaves out a project whose file has a mistake, so that the brief still comes. */
  projects: () => Record<string, Project>;
  proofFolder: (task: number, run: number) => string;
};

/** Looks up what earlier work says about a task. lgtm only reads the wiki, and no agent runs for this. */
export function createKnowledge({ store, wiki, projects, proofFolder }: Options) {
  /** The last result of this task, or else the last one in the project. It counts only for the command that the file has now. */
  function fromProject({ id, project, contest }: Pick<Task, 'id' | 'project' | 'contest'>): Pick<Known, 'scripts' | 'once'> {
    const file = projects()[project];
    const once = file?.checks.filter((check) => check.once) ?? [];
    const own = once.length ? store.evidence(id) : null;
    const seen = own ? { ...own, task: id } : once.length ? store.lastEvidenceIn(project, contest?.id) : null;
    return {
      scripts: file?.scripts ?? [],
      once: once.map(({ name, run: command }) => {
        const result = seen?.checks.find((one) => one.command === command);
        if (!seen || !result) return { name, command };
        const log = join(proofFolder(seen.task, seen.run), result.log);
        const { steady, version, commit, at, task } = seen;
        const last = { ok: result.ok, steady, version, at, task: task === id ? null : task, ...(commit && { commit }), ...(existsSync(log) && { log }) };
        return { name, command, last };
      }),
    };
  }

  return {
    for({ id, title, decisions, project, contest }: Pick<Task, 'id' | 'title' | 'decisions' | 'project' | 'contest'>): Known {
      const about = [title, ...decisions.map(({ text }) => text)].join('\n');
      const lessons = store.lessons.all().filter((lesson) => lesson.state === 'in use' && lesson.task !== id);
      // Only its own words count. Those that lgtm puts around it, such as "Keep" and "task", say nothing about the work.
      const found = matches(about, lessons, ({ text, cause }) => `${text} ${cause ?? ''}`).map(({ item }) => item);
      const folder = wiki();
      const pages = folder ? matches(about, readIndex(folder), ({ file, about: text }) => `${file.slice(folder.length)} ${text}`) : [];
      return { lessons: found.slice(0, MOST_LESSONS), pages: pages.slice(0, MOST_PAGES).map(({ item }) => item), ...fromProject({ id, project, ...(contest && { contest }) }) };
    },
  };
}
