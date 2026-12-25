import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Known } from '../core/brief.ts';
import { lessonText } from '../core/lesson.ts';
import { matches } from '../core/match.ts';
import type { Task } from '../core/task.ts';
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

/** Looks up what earlier work says about a task. lgtm only reads the wiki, and no agent runs for this. */
export function createKnowledge({ store, wiki }: { store: Store; wiki: string | null }) {
  return {
    for({ id, title, decisions, project }: Pick<Task, 'id' | 'title' | 'decisions' | 'project'>): Known {
      const about = [title, ...decisions.map(({ text }) => text)].join('\n');
      const lessons = store.lessons.all().filter((lesson) => lesson.state === 'in use' && lesson.task !== id);
      const found = matches(about, lessons, lessonText).map(({ item }) => item);
      const near = lessons.filter((lesson) => lesson.project === project && !found.includes(lesson));
      const pages = wiki ? matches(about, readIndex(wiki), ({ file, about: text }) => `${file.slice(wiki.length)} ${text}`) : [];
      return { lessons: [...found, ...near].slice(0, MOST_LESSONS), pages: pages.slice(0, MOST_PAGES).map(({ item }) => item) };
    },
  };
}
