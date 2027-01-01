import { expect, test, vi } from 'vitest';
import type { Task } from '../core/task.ts';
import { fakeHost } from '../host/fake.ts';
import { type Chat, type Helper, HostError, type Session } from '../host/host.ts';
import { createSessions } from './sessions.ts';

const session = (more: Partial<Session>): Session => ({
  id: 'p1', terminal: 't1', project: 'shop', folder: 'C:/code/shop', workspace: 'filters', branch: 'filters', title: 'Add filters', asked: 'make it blue', said: 'Done with key s3cret', doing: '', state: 'idle', since: 5, helperIds: [], ...more,
});
const helper = (more: Partial<Helper> = {}): Helper => ({
  id: 'h1', parent: null, type: 'Explore', about: 'Find the filters', model: 'haiku', startedAt: 1, heardAt: 2, state: 'working', ...more,
});
const chat = (more: Partial<Chat> = {}): Chat => ({
  id: 'c1', folder: 'C:/code/shop', where: 'orca', title: 'Add filters', asked: '', said: '', doing: '', state: 'idle', since: 5, pid: 1, helpers: [helper()], helpersUnreadable: false, ...more,
});
type Place = { top: string; project: string; branch: string };
function sessions(rows: Session[], tasks: Partial<Task>[] = [], chats: Chat[] | Error = [], places: Record<string, Place> = {}) {
  const { host, shown, breaks } = fakeHost();
  const ask = vi.fn(async () => rows);
  const show = vi.fn(async () => {});
  const readChats = async () => {
    if (chats instanceof Error) throw chats;
    return chats;
  };
  let now = 0;
  return {
    ask, show, shown, breaks, wait: (ms: number) => (now += ms),
    ...{ list: createSessions({ host: { ...host, sessions: ask, show }, chats: readChats, placeOf: async (folder) => places[folder] ?? null, openTasks: () => tasks as Task[], projects: () => ({ webshop: { folder: 'C:/code/webshop' } }), secretsIn: (folder) => (folder === 'C:/code/api' ? ['top-s3cret'] : ['s3cret']), home: 'C:/Users/me', now: () => now }) },
  };
}

test.each(['C:/Users/me', 'C:\\Users\\me', 'C:/Users', 'C:/'])('the words of a chat in %s never reach the page', async (folder) => {
  const { list } = sessions([session({ folder, project: '~', title: 'very personal', asked: 'something intimate', said: 'about something intimate' })]);
  const lines = (await list.list()).sessions;
  expect(JSON.stringify(lines)).not.toMatch(/personal|intimate|filters/);
  expect(lines[0]).toMatchObject({ project: 'No project', workspace: '', branch: '', title: '' });
});

test.each(['C:/code/shop', 'D:/shop', 'C:/Users/me/code/shop', 'C:/Users/meg'])('a chat in the project %s has its title', async (folder) => {
  expect((await sessions([session({ folder })]).list.list()).sessions[0]).toMatchObject({ project: 'shop', title: 'Add filters', asked: 'make it blue', said: 'Done with key [hidden]', open: true });
});

test('what a chat does reaches the page without secrets, and never from a private chat', async () => {
  const rows = [session({ doing: 'Edits s3cret.ts' }), session({ id: 'home', folder: 'C:/Users/me', doing: 'Edits diary.md' })];
  expect((await sessions(rows).list.list()).sessions.map(({ doing }) => doing)).toEqual(['Edits [hidden].ts', '']);
});

const reviewed = (more: Partial<Task> = {}): Partial<Task> => ({
  id: 5, chat: { id: 'yours', pid: 9, terminal: 't9' }, step: 'review', loop: { steps: [{ id: 'review', name: 'Code review' }] } as never, place: { kind: 'normal', folder: 'C:/code/shop' },
  state: { kind: 'running', run: 1, given: true, agent: { id: 'a1', chat: 'agent' } }, ...more,
});
const asksAdvice = (waiting: boolean): Partial<Task> => reviewed({ id: 6, state: { kind: 'needs-you', why: 'x' }, advice: { kind: 'asked', ask: 1, at: 0, given: true, waiting, agent: { id: 'a2', chat: 'adviser' } } });

test('a chat that is open twice is on the page once, as its window with the latest change', async () => {
  const twice = [chat({ where: 'terminal', pid: 1, state: 'working', since: 9 }), chat({ where: 'terminal', pid: 2, since: 5 })];
  expect((await sessions([], [], twice).list.list()).sessions).toMatchObject([{ id: 'c1', state: 'working' }]);
});

test('a chat names the task it works on, as its terminal or as its agent', async () => {
  const { list } = sessions(
    [session({ id: 'main' }), session({ id: 'other', terminal: null })],
    [{ id: 4, chat: { id: 'c4', pid: 4, terminal: 't1' }, state: { kind: 'done' } as never }, reviewed(), asksAdvice(false)],
    [chat({ id: 'agent', where: 'agent', state: 'working', doing: 'Reads list.ts' }), chat({ id: 'adviser', where: 'agent' })],
  );
  const lines = (await list.list()).sessions;
  expect(lines.map(({ id, task, step }) => [id, task, step])).toEqual([['main', 4, null], ['other', null, null], ['agent', 5, 'Code review'], ['adviser', 6, 'Advice']]);
  expect(lines[2]).toMatchObject({ where: 'agent', open: true, doing: 'Reads list.ts', state: 'working' });
});

test('an agent of lgtm that no open task holds is not a chat of its own', async () => {
  const { list } = sessions([], [reviewed()], [chat({ id: 'agent', where: 'agent' }), chat({ id: 'ended', where: 'agent' }), chat({ id: 'yours', where: 'terminal' })]);
  expect((await list.list()).sessions.map(({ id }) => id)).toEqual(['agent', 'yours']);
});

test('"Show terminal" of a task shows its agent, and without Orca it gives the command', async () => {
  const { list, show, shown, breaks } = sessions([session({})], [reviewed()], [chat({ id: 'agent', where: 'agent' })]);
  expect(await list.showTask(reviewed() as Task)).toEqual({ command: null });
  expect(await list.show('agent')).toEqual({ command: null });
  expect(shown).toEqual([{ agent: 'a1', beside: 't9' }, { agent: 'a1', beside: 't9' }]);
  expect(show).not.toHaveBeenCalled();
  breaks('Orca gave no answer');
  expect(await list.showTask(reviewed() as Task)).toEqual({ command: 'claude attach a1', says: "Orca doesn't answer. Run this in a terminal outside Orca:" });
  expect(await list.show('agent')).toMatchObject({ command: 'claude attach a1' });
});

test('"Show terminal" shows your own chat while the agent of the step waits for your answer', async () => {
  const { list, show, shown } = sessions([session({})]);
  const state = (open: unknown[]) => ({ kind: 'running', run: 1, given: true, agent: { id: 'a1', chat: 'agent' }, asks: { open, heard: [] } }) as never;
  await list.showTask(reviewed({ state: state([{ number: 1, question: 'Which date?' }]) }) as Task);
  expect(show).toHaveBeenCalledExactlyOnceWith('t9');
  await list.showTask(reviewed({ state: state([]) }) as Task);
  expect(shown).toEqual([{ agent: 'a1', beside: 't9' }]);
});

const OUTSIDE = { command: 'claude --resume c1', says: "lgtm can't show this chat. Look for its window. If it is closed, run this in the folder of the project:" };
test('"Show terminal" of a chat outside Orca gives the command that opens it', async () => {
  const mine = (terminal?: string) => reviewed({ state: { kind: 'ready' }, chat: { id: 'c1', pid: 1, ...(terminal && { terminal }) } }) as Task;
  const outside = sessions([], [], [chat({ where: 'terminal' })]);
  expect(await outside.list.showTask(mine())).toEqual(OUTSIDE);
  expect(outside.show).not.toHaveBeenCalled();
  // Orca closed that terminal, and the chat is nowhere else.
  const closed = sessions([]);
  closed.show.mockRejectedValue(new HostError('closed'));
  expect(await closed.list.showTask(mine('old'))).toEqual(OUTSIDE);
});

test('"Show terminal" finds a chat whose terminal got another name in Orca', async () => {
  const { list, show } = sessions([session({ terminal: 'new', helperIds: ['h1'] })], [], [chat()]);
  show.mockImplementation(async (...args: unknown[]) => {
    if (args[0] === 'old') throw new HostError('closed');
  });
  expect(await list.showTask(reviewed({ state: { kind: 'ready' }, chat: { id: 'c1', pid: 1, terminal: 'old' } }) as Task)).toEqual({ command: null });
  expect(show).toHaveBeenLastCalledWith('new');
});

test('a task from before lgtm knew its chat says how to give it one', async () => {
  const { chat: _, ...old } = reviewed({ state: { kind: 'ready' } });
  await expect(sessions([]).list.showTask(old as Task)).rejects.toThrow('Tell the right chat to run "lgtm here 5"');
});

test('a chat outside Orca names the task it works on', async () => {
  const { list } = sessions([], [{ id: 4, chat: { id: 'c1', pid: 1 }, state: { kind: 'ready' } as never, place: { kind: 'normal', folder: 'C:/code/shop' } }], [chat({ where: 'terminal' })]);
  expect((await list.list()).sessions).toMatchObject([{ id: 'c1', task: 4, where: 'terminal' }]);
});

test('"Show terminal" of a stopped task shows its adviser only while that one asks for something', async () => {
  const { list, show, shown } = sessions([]);
  await list.showTask(asksAdvice(true) as Task);
  expect(shown).toEqual([{ agent: 'a2', beside: 't9' }]);
  await list.showTask(asksAdvice(false) as Task);
  expect(show).toHaveBeenCalledExactlyOnceWith('t9');
  // An agent from before it ran in the background is gone, so your own terminal is all there is.
  await list.showTask(reviewed({ state: { kind: 'running', run: 1, given: true, agent: { terminal: 'x', pane: 'y' } as never } }) as Task);
  expect(show).toHaveBeenCalledTimes(2);
});

test('every chat of a repository gets the name lgtm uses for that project', async () => {
  const { list } = sessions([session({ project: 'shop in Orca', folder: 'C:\\code\\webshop' }), session({ id: 'copy', project: 'shop in Orca', folder: 'C:/orca/filters' })]);
  expect((await list.list()).sessions.map(({ project }) => project)).toEqual(['webshop', 'webshop']);
});

test('Orca is asked once for pages that look at the same time, and again later', async () => {
  const { list, ask, wait } = sessions([session({})]);
  await Promise.all([list.list(), list.list()]);
  expect(ask).toHaveBeenCalledTimes(1);
  wait(5_000);
  await list.list();
  expect(ask).toHaveBeenCalledTimes(2);
});

test('only an open terminal of a known chat can be shown', async () => {
  const { list, show } = sessions([session({}), session({ id: 'closed', terminal: null })]);
  await list.show('p1');
  expect(show).toHaveBeenCalledWith('t1');
  await expect(list.show('closed')).rejects.toThrow('closed');
  await expect(list.show('t1')).rejects.toThrow('closed');
});

const only = async (made: ReturnType<typeof sessions>) => (await made.list.list()).sessions;

test('a chat outside Orca is a line of its own, with its project, copy and branch from Git', async () => {
  const outside = chat({ id: 'vs', folder: 'C:/code/webshop-copy/src', where: 'editor', title: 'Fix login', asked: 'fix it', said: 'Used s3cret', state: 'waiting', since: 9 });
  const place = { top: 'C:/code/webshop-copy', project: 'C:/code/webshop', branch: 'login' };
  const lines = await only(sessions([session({})], [], [outside], { 'C:/code/webshop-copy/src': place }));
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatchObject({ id: 'p1', where: 'orca', open: true, helpers: [] });
  expect(lines[1]).toMatchObject({
    id: 'vs', where: 'editor', open: false, project: 'webshop', workspace: 'webshop-copy', branch: 'login', folder: 'C:/code/webshop-copy/src',
    title: 'Fix login', asked: 'fix it', said: 'Used [hidden]', state: 'waiting', since: 9, private: false, task: null, step: null, helperCount: { working: 1, done: 0 },
  });
});

test('a chat outside Orca also hides the secrets of the project around its folder', async () => {
  const outside = chat({ folder: 'C:/code/api/src', where: 'terminal', said: 'It is top-s3cret', helpers: [helper({ about: 'Try top-s3cret', type: 's3cret' })] });
  const [line] = await only(sessions([], [], [outside], { 'C:/code/api/src': { top: 'C:/code/api', project: 'C:/code/api', branch: '' } }));
  expect(line).toMatchObject({ project: 'api', said: 'It is [hidden]', helpers: [{ about: 'Try [hidden]', type: '[hidden]' }] });
});

test('a secret is hidden before a long text is cut, so no half of it is left', async () => {
  const said = `${'a'.repeat(997)}s3cret${'b'.repeat(3_000)}`;
  const [line] = await only(sessions([session({ said })]));
  expect(line!.said).not.toContain('s3c');
});

test.each([
  ['in Orca', [session({ folder: 'C:/Users/me', title: 'private title' })], chat({ folder: 'C:/Users/me', title: 'private title' })],
  ['outside Orca', [], chat({ folder: 'C:/Users/me', where: 'terminal' })],
  ['in a project terminal that went to the home folder', [session({ helperIds: ['private-1'] })], chat({ folder: 'C:/Users/me' })],
] as [string, Session[], Chat][])('of a private chat %s only the number of helpers leaves', async (_name, rows, base) => {
  const helpers = [helper({ id: 'private-1', type: 'private type', about: 'private work', model: 'private model' }), helper({ id: 'private-2', parent: 'private-1', state: 'finished', about: 'private' }), helper({ id: 'private-3', state: 'silent', about: 'private' })];
  const secret = { ...base, title: 'private title', asked: 'private question', said: 'private answer', helpers, helpersUnreadable: true };
  const lines = await only(sessions(rows, [], [secret], { 'C:/Users/me': { top: 'C:/Users/me', project: 'C:/Users/me', branch: 'private-branch' } }));
  expect(lines).toHaveLength(1);
  expect(JSON.stringify(lines).replace('"private":true', '').replace('"helpersPrivate":true', '')).not.toMatch(/private|Users/);
  expect(lines[0]).toMatchObject({ project: 'No project', title: '', folder: '', private: true, helpersPrivate: true, helpers: [], helperCount: { working: 1, done: 1 }, helpersUnreadable: false });
});

test('a chat in the home folder shows its helpers while it works on a task, and never its own words', async () => {
  const home = { folder: 'C:/Users/me', title: 'personal', asked: 'personal', said: 'personal' };
  const rows = [session({ ...home, branch: 'personal', helperIds: ['h1'] }), session({ ...home, id: 'other', terminal: 't2', helperIds: ['h2'] })];
  const chats = [chat({ ...home, helpers: [helper({ about: 'Try top-s3cret', mark: { task: 7, parts: [2] } })] }), chat({ ...home, id: 'c2', helpers: [helper({ id: 'h2', about: 'personal' })] })];
  const task = { id: 7, chat: { id: 'c7', pid: 7, terminal: 't1' }, state: { kind: 'your-turn' }, place: { kind: 'normal', folder: 'C:/code/api' } } as unknown as Task;
  const lines = await only(sessions(rows, [task], chats));
  expect(lines).toMatchObject([
    { task: 7, private: true, title: '', helpersPrivate: false, helpers: [{ id: 'h1', about: 'Try [hidden]', mark: { task: 7, parts: [2] } }] },
    { task: null, private: true, title: '', helpersPrivate: true, helpers: [] },
  ]);
  expect(JSON.stringify(lines)).not.toMatch(/personal|Users/);
});

test('a chat in a home folder that is a Git project stays private in every folder of that project', async () => {
  const notes = chat({ folder: 'C:/Users/me/notes', where: 'terminal', title: 'personal', said: 'personal' });
  const lines = await only(sessions([], [], [notes], { 'C:/Users/me/notes': { top: 'C:/Users/me', project: 'D:/dotfiles', branch: 'personal' } }));
  expect(lines[0]).toMatchObject({ private: true, branch: '', workspace: '', folder: '' });
  expect(JSON.stringify(lines)).not.toContain('personal');
});

test('a row in Orca gets the helpers of its chat by helper, by name, or as the only one left in the folder', async () => {
  const rows = [
    session({ id: 'by helper', title: 'Same name', helperIds: ['h1'] }),
    session({ id: 'by name', title: 'Same name' }),
    session({ id: 'left over', title: 'Old name' }),
    session({ id: 'closed', title: 'New name', terminal: null }),
    session({ id: 'other folder', title: 'New name', folder: 'C:/code/shop/copies/x' }),
  ];
  const chats = [
    chat({ id: 'c3', title: 'New name', helpers: [helper({ id: 'h3' })] }),
    chat({ id: 'c2', title: 'Same name', helpers: [helper({ id: 'h2' })] }),
    chat({ id: 'c1', title: 'Same name', helpers: [helper({ id: 'h1' })] }),
  ];
  const lines = await only(sessions(rows, [], chats));
  expect(lines.map(({ id, helpers }) => [id, helpers.map((one) => one.id)])).toEqual([['by helper', ['h1']], ['by name', ['h2']], ['left over', ['h3']], ['closed', []], ['other folder', []]]);
});

test('two chats in one folder that can not be told apart get no helpers, and no extra line', async () => {
  const rows = [session({ id: 'a', title: 'Same' }), session({ id: 'b', title: 'Same' })];
  const lines = await only(sessions(rows, [], [chat({ id: 'c1', title: 'Same' }), chat({ id: 'c2', title: 'Same' })]));
  expect(lines.map(({ id, helpers, helperCount }) => [id, helpers, helperCount.working])).toEqual([['a', [], 0], ['b', [], 0]]);
});

test('without the files of Claude the chats in Orca are still there', async () => {
  const { list } = sessions([session({ helperIds: ['h1'] }), session({ id: 'p2' })], [], new Error('no'));
  const { sessions: lines, outsideRead } = await list.list();
  expect(outsideRead).toBe(false);
  expect(lines.map(({ id, title, helpersUnreadable }) => [id, title, helpersUnreadable])).toEqual([['p1', 'Add filters', true], ['p2', 'Add filters', false]]);
});

test('a chat outside Orca that is in no project is private, and one in a project Orca or lgtm knows is not', async () => {
  const at = (id: string, folder: string) => chat({ id, folder, where: 'terminal', title: `title of ${id}` });
  const lines = await only(sessions([session({})], [], [at('nowhere', 'D:/diary'), at('orca', 'C:/code/shop'), at('lgtm', 'C:/code/webshop')]));
  expect(lines.slice(1).map(({ private: hidden, title, folder }) => [hidden, title, folder])).toEqual([[true, '', ''], [false, 'title of orca', 'C:/code/shop'], [false, 'title of lgtm', 'C:/code/webshop']]);
  expect(JSON.stringify(lines[1])).not.toMatch(/diary|nowhere of/);
});

test('while Orca is closed you see the chats outside it, and those in Orca as they were', async () => {
  const outside = chat({ id: 'vs', folder: 'C:/code/webshop', where: 'editor' });
  const { list, ask, wait } = sessions([session({})], [], [outside]);
  ask.mockRejectedValueOnce(new HostError('Orca gave no answer'));
  expect(await list.list()).toMatchObject({ sessions: [{ id: 'vs' }], orcaProblem: { why: 'Orca gave no answer', seenAt: null } });
  expect(await list.list()).toMatchObject({ sessions: [{ id: 'p1' }, { id: 'vs' }], orcaProblem: null });
  wait(5_000);
  ask.mockRejectedValueOnce(new HostError('Orca gave no answer'));
  const { sessions: lines, orcaProblem } = await list.list();
  expect(lines.map(({ id }) => id)).toEqual(['p1', 'vs']);
  expect(orcaProblem!.seenAt).not.toBeNull();
});

test('a terminal with several tasks works on the one that has a step for it now, and otherwise on the newest', async () => {
  const loop = { steps: [{ id: 'do', name: 'Do', who: 'main' }, { id: 'check', name: 'Check', who: 'lgtm' }] } as never;
  const task = (id: number, kind: string, step = 'do') => ({ id, chat: { id: 'mine', pid: 1, terminal: 't1' }, step, loop, state: { kind } as never });
  const worksOn = async (tasks: Partial<Task>[]) => (await only(sessions([session({})], tasks)))[0]!.task;
  expect(await worksOn([task(1, 'your-turn'), task(2, 'running'), task(3, 'ready')])).toBe(2);
  expect(await worksOn([task(1, 'running'), task(2, 'running', 'check')])).toBe(1);
  expect(await worksOn([task(1, 'your-turn'), task(2, 'your-turn')])).toBe(2);
});

test('a chat has nothing to do with its task in the queue yet', async () => {
  const task = (id: number, kind: 'queued' | 'ready') => ({ id, chat: { id: 'mine', pid: 1, terminal: 't1' }, state: { kind } as Task['state'] });
  expect((await sessions([session({})], [task(4, 'queued')]).list.list()).sessions[0]!.task).toBeNull();
  expect((await sessions([session({})], [task(3, 'ready'), task(4, 'queued')]).list.list()).sessions[0]!.task).toBe(3);
});
