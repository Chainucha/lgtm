import type { ChatRef } from '../../src/core/task.ts';
import { type Agents, agentTitle, type Chat, type Helper, type Runs, type Session, type Terminals } from '../../src/host/host.ts';

/** Made-up chats, and a made-up Orca and Claude. Nothing here talks to a real program. */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const start = Date.now();

const helper = (id: string, more: Partial<Helper>): Helper => ({
  id, parent: null, type: 'Explore', about: '', model: 'claude-opus-5-6', startedAt: start - 9 * MINUTE, heardAt: Date.now(), state: 'working', ...more,
});
const finished = (chat: string, about: string[]) =>
  about.map((text, i) => helper(`${chat}-${i}`, { type: ['Explore', 'researcher', 'code-reviewer'][i % 3]!, about: text, startedAt: start - (60 - i) * MINUTE, heardAt: start - (56 - i) * MINUTE, state: 'finished' }));

type Line = { id: string; project: string; folder?: string; title: string; asked: string; said: string; state: Session['state']; ago: number; terminal: string | null; doing?: string; helpers?: Helper[] };

const inOrca: Line[] = [
  { id: 's-ask', project: 'shop', title: 'Filter the ranking by Genre', asked: 'keep the filter in the link so I can share it', said: 'The filter works and stays in the link.\n\nShould I also delete the old table?', state: 'waiting', ago: 6 * MINUTE, terminal: 'term-x' },
  {
    id: 's-7', project: 'shop', title: 'Search that forgives typing mistakes', asked: 'go on', said: 'Two helpers read the search code.', state: 'working', ago: 4 * MINUTE, terminal: 'term-8', doing: 'Edits search.js',
    helpers: [
      helper('w1', { type: 'poteto-agent', about: 'Build the search with one wrong letter', startedAt: start - 11 * MINUTE }),
      helper('w2', { parent: 'w1', about: 'Find every place that calls the old search', startedAt: start - 2 * MINUTE }),
      ...finished('s-7', ['Read how the search works today', 'Compare three search libraries', 'Review the first version', 'Read how the search works today']),
    ],
  },
  {
    id: 's-16', project: 'shop', title: 'Filter rankings without a reload', asked: 'go on', said: '', state: 'working', ago: 22 * MINUTE, terminal: 'term-16', doing: 'Runs npm test',
    helpers: [
      helper('f1', { type: 'coder', about: 'Put each filter in the page link', mark: { task: 16, parts: [1] }, startedAt: start - 38 * MINUTE, heardAt: start - 24 * MINUTE, state: 'finished' }),
      helper('f2', { type: 'coder', about: 'Builds the bar and its buttons', mark: { task: 16, parts: [3] } }),
      helper('f3', { type: 'researcher', about: 'Finds the old filter styles', mark: { task: 16, parts: [3] }, startedAt: start - 2 * MINUTE }),
      helper('f4', { about: 'Looks for other pages that reload', startedAt: start - 3 * MINUTE }),
    ],
  },
  { id: 's-17', project: 'reff-menu', title: 'Share a dish', asked: 'go on', said: '', state: 'working', ago: 5 * MINUTE, terminal: 'term-17', doing: 'Reads share.js' },
  { id: 's-10', project: 'shop', title: 'Pay with PromptPay', asked: 'go on', said: 'The payment works. The review runs now.', state: 'idle', ago: 9 * MINUTE, terminal: 'term-10' },
  {
    id: 's-red', project: 'gamerank', title: 'Gamerank redesign, phase 2', asked: 'make the ranking page like version B', said: 'Done. The ranking page has the new look, 41 tests pass.', state: 'finished', ago: 50 * MINUTE, terminal: 'term-y',
    helpers: finished('s-red', ['Look at the ranking page and list what depends on it', 'Check the contrast of the new colours', 'Read the change', 'Look for old styles', 'Measure the page', 'Read the change again']),
  },
  { id: 's-cf', project: 'gamerank', title: 'Move the site to Cloudflare', asked: 'check what it costs', said: 'It would cost nothing at this size.', state: 'idle', ago: 30 * HOUR, terminal: null },
  { id: 's-th', project: 'reff-menu', title: 'ตรวจคำแปลเมนูภาษาไทยอีกครั้ง', asked: 'ตรวจคำแปล', said: 'ตรวจครบแล้ว แก้ไป 3 คำ', state: 'finished', ago: 3 * HOUR, terminal: 'term-z' },
  { id: 's-old', project: 'reff-menu', title: 'Menu management replacing Canva', asked: 'use the sheet as the source', said: 'Stopped halfway.', state: 'stopped', ago: 11 * 24 * HOUR, terminal: null },
];

const folderOf = (project: string) => `${process.env.DEMO_CODE}/${project}`;

const agent = (task: number, project: string, step: string, more: Pick<Chat, 'said' | 'doing' | 'state' | 'since'>, mate = 1): Chat => ({
  id: mate === 1 ? `s-task-${task}` : `s-task-${task}-${mate}`, pid: 3000 + task + (mate - 1) * 100, folder: folderOf(project), where: 'agent', title: agentTitle(task, step), asked: '', helpers: [], helpersUnreadable: false, ...more,
});
const agents: Chat[] = [
  agent(9, 'gamerank', 'Do', { said: '', doing: 'Searches the code', state: 'working', since: start - 12 * MINUTE }),
  agent(10, 'shop', 'Code review', { said: 'May I run npm audit?', doing: '', state: 'waiting', since: start - 3 * MINUTE }),
  agent(27, 'gamerank', 'Do', { said: '', doing: 'Edits follow.js', state: 'working', since: start - 32 * MINUTE }),
  agent(27, 'gamerank', 'Do 3', { said: '', doing: 'Edits profile.html', state: 'working', since: start - 32 * MINUTE }, 3),
];

const outside: Chat[] = [
  {
    id: 'o-edit', pid: 3001, folder: folderOf('shop'), where: 'editor', title: 'Sort the price list', asked: 'sort it by price', said: '', doing: '', state: 'working', since: start - 31 * MINUTE, helpersUnreadable: false,
    helpers: [helper('s1', { type: 'code-reviewer', about: 'Read the change to the price list', state: 'silent', startedAt: start - 30 * MINUTE, heardAt: start - 22 * MINUTE })],
  },
  { id: 'o-none', pid: 3002, folder: 'D:/elsewhere', where: 'elsewhere', title: 'private', asked: 'private', said: 'private', doing: '', state: 'idle', since: start - 5 * MINUTE, helpers: [], helpersUnreadable: false },
];

const nothing = async () => {};
const open = inOrca.filter(({ terminal }) => terminal);
const pidOf = (id: string) => 2000 + inOrca.findIndex((line) => line.id === id);
/** The chat of a task. Its terminal in Orca has the number of the task, or is not there. */
export function chatOf(task: number): ChatRef {
  const terminal = `term-${task}`;
  const id = open.find((line) => line.terminal === terminal)?.id ?? `s-${task}`;
  return { id: `c-${id}`, pid: pidOf(id), terminal };
}

export const orcaHost = (): Terminals => ({
  sessions: async () =>
    inOrca.map(({ ago, helpers = [], project, doing = '', ...line }) => ({ ...line, doing, project, folder: folderOf(project), workspace: project, branch: 'main', since: start - ago, helperIds: helpers.map(({ id }) => id) })),
  show: nothing,
  showAgent: nothing,
});

export const claudeAgents = (): Agents => ({
  startAgent: async () => ({ id: 'demo', chat: 'demo' }),
  look: async () => 'working',
  readAnswer: async () => null,
  readModel: async () => null,
  tellAgent: nothing,
  stopAgent: nothing,
  removeLeftovers: nothing,
});

export const claudeChats = () => async (): Promise<Chat[]> => [
  // Claude lists every open chat. A task whose chat is missing here would need you after five minutes.
  ...inOrca.flatMap(({ id, project, title, asked, said, state, ago, terminal, helpers = [] }): Chat[] =>
    terminal || helpers.length ? [{ id: `c-${id}`, pid: pidOf(id), folder: folderOf(project), where: 'orca', title, asked, said, doing: '', state: state === 'working' || state === 'waiting' ? state : 'idle', since: start - ago, helpers, helpersUnreadable: false }] : []),
  ...agents,
  ...outside,
];

export const claudeRuns = (): Runs => ({
  all: async () => open.map(({ id }) => ({ chat: `c-${id}`, pid: pidOf(id), parents: [1], idleSince: null })),
  chatOf: async () => null,
  isClaude: async () => false,
});

export const configFolders = (): string[] => [];
