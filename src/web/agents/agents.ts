import type { Alert } from '../../core/alert.ts';
import { type Branch, treeOf } from '../../core/decisions.ts';
import { HELP, LADDER, type Rung } from '../../core/help.ts';
import type { Helper } from '../../host/host.ts';
import { type Loaded, Offline, type SessionLine, type TaskLine } from '../api.ts';
import { type Card, chatStatus, type Mark, waitsForHelpers } from '../board/cards.ts';
import type { Tree } from '../shell/blocks.ts';
import { ago, count, timeOf } from '../words.ts';
import { chatsOf, contestIn, type Groups, titleOf } from '../work.ts';
import { type HelperState, helperState, isBusy } from './helpers.ts';

/** A helper, or the `agent` that lgtm started for a step. Of an agent lgtm may not know when it was last heard. */
export type HelperLine = Omit<Helper, 'state' | 'heardAt'> & { heardAt: number | null; state: HelperState; agent?: true };
/** A helper that is not over, or that has one below it that is not. */
export type Row = { helper: HelperLine; rows: Row[] };

/** One chat, or all chats of one task. */
export type Block = {
  key: string;
  card: Card;
  title: string;
  task: TaskLine | null;
  /** The chat you go to from here. It is the one that waits for you, when one does. */
  session: SessionLine;
  /** The chat at the top of the drawing, which started the others. */
  head: SessionLine;
  alert: Alert;
  mark: Mark;
  status: string;
  at: number;
  /** Where it belongs. Empty for a private chat. */
  place: string;
  rows: Row[];
  over: HelperLine[];
  /** Private helpers, of which only the numbers are known. */
  hidden: SessionLine['helperCount'] | null;
  unreadable: boolean;
  /** So many helpers started since you point at the list. They wait, because a new row would push the others down. */
  news: number;
};

/** `added` holds chats that started while you point at the list. They stand below everything else, so nothing moves. */
export type AgentsView = { missing: string[]; live: Block[]; added: Block[]; earlier: Card[] };

const DAY_MS = 24 * 3_600_000;
const STALE_MS = 60_000;

const isOver = ({ state }: HelperLine) => state === 'finished' || state === 'stopped';
const isAtWork = ({ state }: HelperLine) => state === 'working' || state === 'waiting';
export const helpersIn = (rows: Row[]): HelperLine[] => rows.flatMap(({ helper, rows }) => [helper, ...helpersIn(rows)]);
const byStart = (a: HelperLine, b: HelperLine) => a.startedAt - b.startedAt;

/** A helper that is over goes away, unless one below it goes on. Without it the tree would have a hole. */
function rowsOf(branches: Branch<HelperLine>[]): Row[] {
  const rows = branches.map(({ item, answers }) => ({ helper: item, rows: rowsOf(answers) })).filter(({ helper, rows }) => !isOver(helper) || rows.length);
  // The silent ones come last, because behind "Show 5 more" they hide the least.
  const quiet = (row: Row) => Number(!helpersIn([row]).some(isAtWork));
  return rows.sort((a, b) => quiet(a) - quiet(b) || byStart(a.helper, b.helper));
}

const linesOf = (chat: SessionLine, under: string | null): HelperLine[] => chat.helpers.map((helper) => ({ ...helper, parent: helper.parent ?? under, state: helperState(helper, chat) }));

const HELPS: Record<Rung, string> = { adviser: 'Gives advice', researcher: 'Looks up facts', brainstorm: 'Makes a proposal' };

function agentLine(chat: SessionLine, task: TaskLine): HelperLine {
  // Another agent of a swarm has its number behind the name of the step.
  const [, shared, number] = (task.agents && /^(.*) (\d)$/.exec(chat.step ?? '')) || [];
  const step = task.steps.find(({ name }) => name === (shared ?? chat.step));
  const rung = LADDER.find((one) => HELP[one].does === chat.step);
  const letter = contestIn(task)?.attempts.find(({ id }) => id === chat.task)?.letter;
  const state = isBusy(chat) ? (chat.state === 'waiting' ? 'waiting' : 'working') : chat.state === 'stopped' ? 'stopped' : 'finished';
  return { id: chat.id, parent: null, type: step?.who ?? (rung ? HELP[rung].agent : 'Chat'), about: [letter && `Attempt ${letter}`, step ? [number ? `Agent ${number} of the step ${step.name}` : `Does the step ${step.name}`, chat.doing].filter(Boolean).join('. ') : rung ? HELPS[rung] : titleOf(chat)].filter(Boolean).join('. '), model: null, startedAt: chat.since, heardAt: task.heardAt, state, agent: true };
}

/** Null for a task without a chat. */
export function blockOf(card: Card): Block | null {
  const task = card.item.kind === 'task' ? card.item.task : null;
  const chats = chatsOf(card.item);
  // Your terminal is the head. The agents that lgtm started for steps are its helpers.
  const head = chats.find(({ step, private: hidden }) => step === null && !hidden) ?? chats[0];
  if (!head) return null;
  const helpers = [...linesOf(head, null), ...(task ? chats.filter((chat) => chat !== head).flatMap((chat) => [agentLine(chat, task), ...linesOf(chat, chat.id)]) : [])];
  const rows = rowsOf(treeOf(helpers, ({ id, parent }) => ({ id, ...(parent !== null && { after: parent }) })));
  const open = new Set(helpersIn(rows));

  const quiet = chats.filter((chat) => chat.helpersPrivate).map(({ helperCount }) => helperCount);
  const hidden = { working: quiet.reduce((sum, { working }) => sum + working, 0), done: quiet.reduce((sum, { done }) => sum + done, 0) };
  const working = [...open].filter(({ state }) => state === 'working');
  const asks = chats.find(({ state }) => state === 'waiting');
  const doing = asks ?? (head.state === 'working' ? head : null);
  const step = task?.steps.find(({ state }) => state === 'now')?.name;
  return {
    key: card.key,
    card,
    title: card.title,
    task,
    session: asks ?? head,
    head,
    ...(doing ? chatStatus(doing) : chats.some(isBusy) ? waitsForHelpers(working.length + hidden.working, head.where) : { alert: card.alert, mark: card.mark, status: card.status }),
    at: doing ? doing.since : Math.max(head.since, ...(working.length ? [Math.min(...working.map(({ startedAt }) => startedAt))] : [])),
    place: task ? [task.project, `task ${task.id}`, step].filter(Boolean).join(', ') : head.private ? '' : [head.project, head.branch].filter(Boolean).join(', '),
    rows,
    over: helpers.filter((helper) => !open.has(helper)).sort(byStart),
    hidden: hidden.working + hidden.done ? hidden : null,
    unreadable: chats.some(({ helpersUnreadable }) => helpersUnreadable),
    news: 0,
  };
}

const works = ({ item }: Card) => chatsOf(item).some(isBusy);
/** The same for only one card. */
export const agentsOfCard = (card: Card): AgentsView => ({ missing: [], live: works(card) ? [blockOf(card)!] : [], added: [], earlier: works(card) ? [] : [card] });

/** Who works now, those that wait for you first, and what was at work in the last day. */
export function agentsOf(cards: Card[], missing: string[], now: number): AgentsView {
  const waits = ({ mark }: Block) => Number(mark !== 'asks');
  return {
    missing,
    live: cards.filter(works).map((card) => blockOf(card)!).sort((a, b) => waits(a) - waits(b) || a.at - b.at),
    added: [],
    earlier: cards.filter((card) => !works(card) && chatsOf(card.item).length > 0 && now - card.item.at < DAY_MS).sort((a, b) => b.item.at - a.item.at),
  };
}

/** Without an answer for a minute, a chat may have ended long ago. While Orca is silent, those outside it are still read. */
export function freshChats({ value, problem, at }: Loaded<SessionLine[]>, now: number): SessionLine[] {
  if (!value || !problem || now - at <= STALE_MS) return value ?? [];
  return problem instanceof Offline ? [] : value.filter(({ where }) => where !== 'orca');
}

/** What waits for you is in the number beside Work. */
export const atWorkIn = (groups: Groups): number =>
  [groups.needsYou, groups.finished, groups.working, groups.older].flat().filter((item) => chatsOf(item).some(isBusy) && !chatsOf(item).some(({ state }) => state === 'waiting')).length;

function holdBlock(shown: Block, next: Block | undefined): Block {
  // lgtm closes an agent when its step is over. A helper only goes away with its chat.
  const stopped = (helper: HelperLine): HelperLine => (isOver(helper) ? helper : { ...helper, state: helper.agent ? 'finished' : 'stopped' });
  if (!next) return { ...shown, alert: 'grey', mark: 'done', status: 'Ended', rows: mapRows(shown.rows, stopped) };
  const all = [...helpersIn(next.rows), ...next.over];
  const byId = new Map(all.map((helper) => [helper.id, helper]));
  const fresh = (helper: HelperLine) => byId.get(helper.id) ?? stopped(helper);
  const known = new Set([...helpersIn(shown.rows), ...shown.over].map(({ id }) => id));
  return {
    ...next,
    // These lines and buttons take room, so they don't come or go either.
    session: next.session.open === shown.session.open ? next.session : shown.session,
    hidden: shown.hidden && next.hidden,
    unreadable: shown.unreadable,
    rows: mapRows(shown.rows, fresh),
    over: shown.over.map(fresh),
    news: all.filter(({ id }) => !known.has(id)).length,
  };
}
const mapRows = (rows: Row[], to: (helper: HelperLine) => HelperLine): Row[] => rows.map(({ helper, rows }) => ({ helper: to(helper), rows: mapRows(rows, to) }));

/** Everything stays where you see it. Only words and times are new. */
export function hold(shown: AgentsView, next: AgentsView): AgentsView {
  const blocks = new Map(next.live.map((block) => [block.key, block]));
  const cards = new Map(next.earlier.map((card) => [card.key, card]));
  const nowOf = (key: string) => {
    const card = cards.get(key);
    return blocks.get(key) ?? (card && blockOf(card)) ?? undefined;
  };
  const still = (block: Block) => holdBlock(block, nowOf(block.key));
  const known = new Set([...shown.live, ...shown.added].map(({ key }) => key));
  return {
    missing: shown.missing,
    live: shown.live.map(still),
    added: [...shown.added.map(still), ...next.live.filter(({ key }) => !known.has(key))],
    earlier: shown.earlier.map((card) => cards.get(card.key) ?? card),
  };
}

/** The blocks and helpers that go away when `next` takes the place of `shown`. */
export function goneFrom(shown: AgentsView, next: AgentsView): Set<string> {
  const keys = ({ live, added }: AgentsView) => [...live, ...added].flatMap(({ key, rows }) => [key, ...helpersIn(rows).map(({ id }) => id)]);
  const left = new Set(keys(next));
  return new Set(keys(shown).filter((key) => !left.has(key)));
}

/** The first rows as you read them, and how many are left out. */
export function firstRows(rows: Row[], limit: number): { rows: Row[]; more: number } {
  const first = new Set(helpersIn(rows).slice(0, limit));
  const cut = (rows: Row[]): Row[] => rows.filter(({ helper }) => first.has(helper)).map(({ helper, rows }) => ({ helper, rows: cut(rows) }));
  return { rows: cut(rows), more: helpersIn(rows).length - first.size };
}

/** What one block of the drawing shows. `more`: helpers that are left out. `counted`: those of a private chat. */
export type Part =
  | { kind: 'chat' }
  | { kind: 'helper'; helper: HelperLine }
  | { kind: 'more'; more: number; atWork: boolean }
  | { kind: 'counted'; counts: SessionLine['helperCount'] }
  | { kind: 'over'; over: HelperLine[] };

/** A chat with an arrow to each helper it started, and from those to their own. */
export function drawingOf({ key, rows, over, hidden }: Block, limit: number): Tree<Part> {
  const { rows: first, more } = firstRows(rows, limit);
  const part = (item: Part): Tree<Part> => ({ key: `${item.kind} ${key}`, item, children: [] });
  const helpers = (rows: Row[]): Tree<Part>[] => rows.map(({ helper, rows }) => ({ key: helper.id, item: { kind: 'helper', helper }, children: helpers(rows) }));
  const left = helpersIn(rows).slice(limit);
  return {
    key,
    item: { kind: 'chat' },
    children: [
      ...helpers(first),
      ...(more ? [part({ kind: 'more', more, atWork: left.every(({ state }) => state === 'working') })] : []),
      ...(hidden ? [part({ kind: 'counted', counts: hidden })] : []),
      ...(over.length ? [part({ kind: 'over', over })] : []),
    ],
  };
}

/** Beside a helper. `hidden` is only for people who hear the page. */
export function timeWords({ state, startedAt, heardAt }: HelperLine, now: number, folded: boolean): { hidden: string; text: string } {
  const lasted = (from: number, to: number) => (to - from < 60_000 ? null : ago(from, to));
  if (state === 'waiting') return { hidden: '', text: 'Waits for you' };
  if (state === 'silent') return { hidden: '', text: `No sign of life for ${ago(heardAt ?? startedAt, now)}` };
  if (state === 'stopped') return { hidden: '', text: 'Stopped without an answer' };
  if (state === 'finished') return { hidden: '', text: folded && heardAt ? `took ${lasted(startedAt, heardAt) ?? 'less than a minute'}` : 'Finished' };
  const time = lasted(startedAt, now);
  return time ? { hidden: 'at work for ', text: time } : { hidden: '', text: 'just started' };
}

/** "claude-opus-5-6" reads as "Opus 5.6". A name of another kind stays as it is. */
export function modelName(model: string): string {
  const name = /^(?:.*claude-)?([a-z0-9-]*(?:fable|opus|sonnet|haiku)[a-z0-9-]*)/.exec(model)?.[1];
  if (!name) return model;
  const parts = name.replace(/-(\d{8}|v\d).*$/, '').split('-');
  const numbers = parts.filter((part) => /^\d+$/.test(part)).join('.');
  return [...parts.filter((part) => !/^\d+$/.test(part)).map((part) => part[0]!.toUpperCase() + part.slice(1)), numbers].filter(Boolean).join(' ');
}

/** What an open helper block tells below its text. */
export function moreAbout({ model, startedAt, heardAt, state }: HelperLine, now: number): string {
  const heard = heardAt === null ? '' : state === 'finished' ? `Finished at ${timeOf(heardAt, now)}` : `Last sign of life ${now - heardAt < 60_000 ? 'just now' : `${ago(heardAt, now)} ago`}`;
  return [model && modelName(model), `Started at ${timeOf(startedAt, now)}`, heard].filter(Boolean).map((part) => `${part}.`).join(' ');
}

export function overWords(over: HelperLine[]): string {
  const stopped = over.filter(({ state }) => state === 'stopped').length;
  const finished = over.length - stopped;
  if (!finished) return `${count(stopped, 'helper')} stopped`;
  return `${count(finished, 'helper')} finished${stopped ? `, ${stopped} stopped` : ''}`;
}

export function hiddenWords({ working, done }: SessionLine['helperCount']): string {
  return working ? `${count(working + done, 'helper')}, ${working} at work` : `${count(done, 'helper')} finished`;
}

/** Those that wait for you come first here too. */
export function howManyWords(live: Block[]): string {
  const waiting = live.filter(({ mark }) => mark === 'asks').length;
  const working = live.length - waiting;
  return [waiting && `${waiting} ${waiting === 1 ? 'waits' : 'wait'} for you`, working && `${working} at work`].filter(Boolean).join(', ');
}

/** Nobody is a big word while lgtm can't look everywhere. */
export const nobodyWords = (orcaSilent: boolean, outsideRead: boolean) =>
  orcaSilent && !outsideRead ? "lgtm can't tell who is working" : `Nobody is working${orcaSilent ? ' outside Orca' : outsideRead ? '' : ' in Orca'}`;
