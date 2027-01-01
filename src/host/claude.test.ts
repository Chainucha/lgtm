import { appendFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { claudeChats, claudeRuns, configFolders } from './claude.ts';
import type { StartedAgent } from './host.ts';
import { type Process, readProcesses } from './processes.ts';

const NOW = Date.now();
const MINUTE = 60_000;
const START = NOW - 60 * MINUTE;
const CWD = join(tmpdir(), 'shop');

/** A made-up computer: one config folder of Claude, and the processes that run. */
function computer(agents: StartedAgent[] = [], ofTasks: string[] = []) {
  const config = mkdtempSync(join(tmpdir(), 'lgtm-claude-'));
  const project = join(config, 'projects', 'C--code-shop');
  mkdirSync(join(config, 'sessions'), { recursive: true });
  mkdirSync(project, { recursive: true });
  const running = new Map<number, Process>([[1, { parent: 0, name: 'explorer.exe', startedAt: 1 }], [2, { parent: 1, name: 'Orca.exe', startedAt: 2 }], [3, { parent: 2, name: 'bash.exe', startedAt: 3 }]]);
  let lists = 0;
  let isBroken = false;
  let now = NOW;
  const runs = (pid: number, more: Partial<Process> = {}) => running.set(pid, { parent: 1, name: 'claude.exe', startedAt: START - 2_000, ...more });
  const jsonl = (rows: unknown[]) => rows.map((row) => `${typeof row === 'string' ? row : JSON.stringify(row)}\n`).join('');
  const processes = {
    isAlive: (pid: number) => running.has(pid),
    list: async () => {
      lists++;
      if (isBroken) throw new Error('no list');
      return running;
    },
  };
  return {
    config, project, running, runs, now: claudeRuns({ folders: () => [config], processes, now: () => now }),
    lists: () => lists,
    breaks: (now: boolean) => void (isBroken = now),
    wait: (ms: number) => (now += ms),
    chat(pid: number, more = {}, process: Partial<Process> = {}) {
      runs(pid, process);
      writeFileSync(join(config, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: `chat-${pid}`, cwd: CWD, startedAt: START, kind: 'interactive', entrypoint: 'cli', name: `Chat ${pid}`, nameSource: 'auto', status: 'busy', statusUpdatedAt: START + pid, ...more }));
    },
    says: (pid: number, ...rows: unknown[]) => appendFileSync(join(project, `chat-${pid}.jsonl`), jsonl(rows)),
    helper(pid: number, id: string, meta: unknown = {}, quietFor = 0) {
      const folder = join(project, `chat-${pid}`, 'subagents');
      mkdirSync(folder, { recursive: true });
      const at = new Date(NOW - quietFor);
      const write = (name: string, text: string) => {
        writeFileSync(join(folder, name), text);
        utimesSync(join(folder, name), at, at);
      };
      write(`agent-${id}.jsonl`, '{}\n');
      if (meta !== null) write(`agent-${id}.meta.json`, typeof meta === 'string' ? meta : JSON.stringify({ agentType: 'Explore', description: `About ${id}`, model: 'haiku', spawnDepth: 1, ...(meta as object) }));
    },
    read: claudeChats({
      agents: () => agents,
      ofTasks: () => ofTasks,
      folders: () => [config],
      now: () => now,
      processes,
    }),
  };
}
const human = (content: string) => ({ type: 'user', origin: { kind: 'human' }, message: { content } });
const claude = (text: string) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });

test('ended chats, reused process numbers and broken files are left out, the others stay', async () => {
  const pc = computer();
  pc.chat(10);
  pc.chat(11);
  pc.running.delete(11);
  pc.chat(12, {}, { name: 'notepad.exe', startedAt: START + 10 * MINUTE });
  pc.chat(13);
  writeFileSync(join(pc.config, 'sessions', '13.json'), '{"pid": 13, "sess');
  pc.chat(14, { status: 'a new word' });
  pc.chat(15, { sessionId: '../../other' });
  writeFileSync(join(pc.config, 'sessions', '10.abc.key'), 'secret');
  expect((await pc.read()).map(({ id }) => id)).toEqual(['chat-10']);
});

test('it is an error, and not an empty list, when no file of a running chat fits any more', async () => {
  const pc = computer();
  expect(await pc.read()).toEqual([]);
  pc.chat(10, { sessionId: undefined });
  await expect(pc.read()).rejects.toThrow();
});

test('a chat is gone as soon as its process ended, also when its file stays behind', async () => {
  const pc = computer();
  pc.chat(10);
  expect(await pc.read()).toHaveLength(1);
  pc.running.delete(10);
  expect(await pc.read()).toEqual([]);
});

test('the parents of the process tell whether a chat runs in Orca', async () => {
  const pc = computer();
  pc.chat(10, {}, { parent: 3 });
  pc.chat(11, { entrypoint: 'cli' });
  pc.chat(12, { entrypoint: 'claude-vscode' });
  pc.chat(13, { entrypoint: 'something new' });
  // Orca started after this chat, so it only got the number of the real parent.
  pc.running.set(4, { parent: 0, name: 'Orca.exe', startedAt: NOW });
  pc.chat(14, {}, { parent: 4 });
  expect((await pc.read()).map(({ where }) => where)).toEqual(['orca', 'terminal', 'editor', 'elsewhere', 'terminal']);
});

test('a chat keeps its id in another process, and tells what that runs in and since when it waits', async () => {
  const pc = computer();
  pc.chat(10, { sessionId: 'same' }, { parent: 3 });
  pc.chat(11, { sessionId: 'same', status: 'idle' });
  pc.chat(12, {}, { startedAt: START + 10 * MINUTE });
  expect(await pc.now.all()).toEqual([
    { chat: 'same', pid: 10, parents: [3, 2, 1], idleSince: null },
    { chat: 'same', pid: 11, parents: [1], idleSince: START + 11 },
  ]);
  expect(await Promise.all([10, 12, 99].map(pc.now.chatOf))).toEqual(['same', 'chat-12', null]);
  pc.running.delete(10);
  expect(await pc.now.chatOf(10)).toBeNull();
});

test('the chat of a process is gone without its file, and not known while the file can not be read', async () => {
  const pc = computer();
  pc.chat(10);
  const file = join(pc.config, 'sessions', '10.json');
  writeFileSync(file, '{"pid": 10, "sess');
  expect(await pc.now.chatOf(10)).toBeUndefined();
  rmSync(file);
  expect(await pc.now.chatOf(10)).toBeNull();
});

test('a process that started after the file was written is not that Claude, and asking again costs nothing for a minute', async () => {
  const pc = computer();
  pc.chat(10);
  pc.chat(11, {}, { name: 'notepad.exe', startedAt: START + 10 * MINUTE });
  // Its file was cut off, so the time of its last change counts.
  pc.chat(12, {}, { name: 'notepad.exe', startedAt: NOW + 10 * MINUTE });
  pc.chat(13);
  for (const pid of [12, 13]) writeFileSync(join(pc.config, 'sessions', `${pid}.json`), '{"pid": 1');
  const all = () => Promise.all([10, 11, 12, 13, 99].map(pc.now.isClaude));
  expect(await all()).toEqual([true, false, false, true, false]);
  const lists = pc.lists();
  await all();
  expect(pc.lists()).toBe(lists);
  // A Claude that was stopped the hard way meanwhile, and another program with its number.
  pc.runs(10, { startedAt: NOW });
  pc.wait(MINUTE);
  expect(await pc.now.isClaude(10)).toBe(false);
  // The same chat, opened again in a process that got the old number.
  pc.chat(10, { startedAt: NOW }, { startedAt: NOW - 2_000 });
  expect(await pc.now.isClaude(10)).toBe(true);
});

test('when the processes can not be listed it is an error, and lgtm asks for the list again after half a minute', async () => {
  const pc = computer();
  pc.chat(10);
  pc.breaks(true);
  await expect(pc.now.isClaude(10)).rejects.toThrow('no list');
  pc.breaks(false);
  await expect(pc.now.isClaude(10)).rejects.toThrow('no list');
  expect(pc.lists()).toBe(1);
  pc.wait(MINUTE / 2);
  expect(await pc.now.isClaude(10)).toBe(true);
});

/** Two folders of Claude, as with a profile of Orca. `at` is when a chat wrote its file there. */
function twoFolders(...more: string[]) {
  const folders = [0, 1].map(() => mkdtempSync(join(tmpdir(), 'lgtm-claude-')));
  const running = new Map<number, Process>([[10, { parent: 1, name: 'claude.exe', startedAt: START }]]);
  for (const folder of folders) mkdirSync(join(folder, 'sessions'));
  return {
    writes: (folder: 0 | 1, chat: string, at: number) =>
      writeFileSync(join(folders[folder]!, 'sessions', '10.json'), JSON.stringify({ pid: 10, sessionId: chat, cwd: CWD, startedAt: at, kind: 'interactive', entrypoint: 'cli', name: chat, nameSource: 'auto', status: 'idle', statusUpdatedAt: at })),
    now: claudeRuns({ folders: () => [...more, ...folders], processes: { isAlive: (pid) => running.has(pid), list: async () => running } }),
  };
}

test('when two folders have a file with the number of a process, the newest one counts', async () => {
  for (const newest of [0, 1] as const) {
    const pc = twoFolders();
    pc.writes(newest, 'new', START + MINUTE);
    pc.writes(newest === 0 ? 1 : 0, 'old', START);
    expect(await pc.now.chatOf(10)).toBe('new');
  }
});

test('a folder that can not be looked at does not hide the file in another one, and alone it does not mean that there is none', async () => {
  // Every system refuses this name with another error than "there is no such file".
  const pc = twoFolders('not\0a folder');
  expect(await pc.now.chatOf(10)).toBeUndefined();
  expect(await pc.now.isClaude(10)).toBe(true);
  pc.writes(1, 'mine', START);
  expect(await pc.now.chatOf(10)).toBe('mine');
});

test('a chat that is open twice is there once for each process', async () => {
  const pc = computer();
  pc.chat(10, { sessionId: 'same' });
  pc.chat(11, { sessionId: 'same', status: 'idle' });
  expect((await pc.read()).map(({ id, pid, state }) => [id, pid, state])).toEqual([['same', 10, 'working'], ['same', 11, 'idle']]);
});

test('a chat outside Orca tells what you asked last and what it said last', async () => {
  const pc = computer();
  pc.chat(10, { name: 'shop-3f', nameSource: 'derived', status: 'waiting' });
  pc.says(10,
    { type: 'ai-title', aiTitle: 'Blue filters' }, human('make it blue'), claude('Which blue?'), human('dark'), claude('Done'),
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash' }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } },
    { type: 'user', isMeta: true, message: { content: 'a note' } },
    { type: 'user', origin: { kind: 'task-notification' }, message: { content: 'a helper ended' } },
    { type: 'user', message: { content: '<local-command-stdout>x</local-command-stdout>' } },
    { type: 'something new', message: 5 }, 'half a li');
  expect((await pc.read())[0]).toMatchObject({ title: 'Blue filters', asked: 'dark', said: 'Done', state: 'waiting', since: START + 10, folder: CWD, helpers: [] });
});

test('of the chats in Orca only those of an open task tell their last words', async () => {
  const pc = computer([], ['chat-10']);
  for (const pid of [10, 11]) {
    pc.chat(pid, {}, { parent: 3 });
    pc.says(pid, claude("You've hit your 5-hour limit"));
  }
  expect((await pc.read()).map(({ where, said }) => [where, said])).toEqual([['orca', "You've hit your 5-hour limit"], ['orca', '']]);
});

test('only what lgtm started is an agent of lgtm, and it tells what it does right now', async () => {
  const pc = computer([
    { name: 'lgtm 5 Code review 0a1b2c', at: 0, id: 'a1', chat: 'chat-10' },
    { name: 'lgtm lessons 3d4e5f', at: 0, id: null, chat: null },
    { name: 'ended', at: 0, id: 'a3', chat: 'chat-13' },
  ]);
  const uses = (name: string, input: unknown) => ({ type: 'assistant', message: { content: [{ type: 'text', text: 'Looking' }, { type: 'tool_use', name, input }] } });
  const agent = { kind: 'bg', nameSource: 'peer' };
  pc.chat(10, { ...agent, name: 'lgtm 5 Code review 0a1b2c' });
  pc.says(10, human('Do only this step'), uses('Bash', { command: 'npm test' }), uses('Read', { file_path: join(CWD, 'list.ts') }));
  // Claude has not told its id yet.
  pc.chat(11, { ...agent, name: 'lgtm lessons 3d4e5f', status: 'idle' });
  pc.says(11, uses('Grep', { pattern: 'x' }));
  pc.chat(12, { ...agent, name: 'lgtm 17 fix the queue' });
  pc.says(12, uses('Grep', { pattern: 'x' }));
  // You went on with the conversation of an agent in a terminal of your own.
  pc.chat(13, { name: 'lgtm 5 Code review 0a1b2c' });
  const chats = (await pc.read()).sort((a, b) => a.id.localeCompare(b.id));
  expect(chats.map(({ where, doing }) => [where, doing])).toEqual([['agent', 'Reads list.ts'], ['agent', ''], ['terminal', ''], ['terminal', '']]);
  expect(chats[0]).toMatchObject({ title: 'lgtm 5 Code review', said: 'Looking', state: 'working' });
});

test('a chat that left a command running stays on the list, and waits for you', async () => {
  const pc = computer([{ name: 'lgtm 5 Do 0a1b2c', at: 0, id: 'a1', chat: 'chat-11' }]);
  pc.chat(10, { status: 'shell' });
  pc.chat(11, { status: 'shell', kind: 'bg' });
  // lgtm still waits for its own agent.
  expect((await pc.read()).map(({ id, state }) => [id, state]).sort()).toEqual([['chat-10', 'idle'], ['chat-11', 'working']]);
  expect((await pc.now.all())[0]).toMatchObject({ chat: 'chat-10', idleSince: START + 10 });
});

test('new lines are seen, and a line that is still being written waits', async () => {
  const pc = computer();
  pc.chat(10);
  pc.says(10, human('first'), claude('one'));
  await pc.read();
  const line = JSON.stringify(claude('twö'));
  appendFileSync(join(pc.project, 'chat-10.jsonl'), line.slice(0, 20));
  expect((await pc.read())[0]).toMatchObject({ asked: 'first', said: 'one' });
  appendFileSync(join(pc.project, 'chat-10.jsonl'), `${line.slice(20)}\n`);
  expect((await pc.read())[0]).toMatchObject({ asked: 'first', said: 'twö' });
  pc.says(10, { ...human('<command-message>x</command-message><command-name>/review</command-name><command-args>the last commit</command-args>') });
  expect((await pc.read())[0]).toMatchObject({ asked: '/review the last commit', said: 'twö' });
});

test('of a very big transcript the end is enough', async () => {
  const pc = computer();
  pc.chat(10);
  pc.says(10, human('long ago'), { type: 'attachment', filler: 'x'.repeat(5 * 1024 * 1024) }, claude('the end'));
  expect((await pc.read())[0]).toMatchObject({ asked: '', said: 'the end' });
});

test('helpers tell what they do, who started them and whether they still work', async () => {
  const pc = computer();
  pc.chat(10, {}, { parent: 3 });
  pc.says(10, human('go'));
  pc.helper(10, 'a1', { finished: true }, MINUTE);
  pc.helper(10, 'a2', { model: undefined }, 30 * MINUTE);
  pc.helper(10, 'a3', { parentAgentId: 'a2', spawnDepth: 2 }, MINUTE);
  pc.helper(10, 'a4', { spawnDepth: 2 }, 30 * MINUTE);
  pc.helper(10, 'a5', { parentAgentId: 'nobody' }, MINUTE);
  pc.helper(10, 'a6', {}, 25 * 60 * MINUTE);
  const [chat] = await pc.read();
  expect(chat).toMatchObject({ helpersUnreadable: false });
  const helpers = Object.fromEntries(chat!.helpers.map(({ id, parent, state }) => [id, [parent, state]]));
  // a2 is quiet because it waits for a3. Nothing says who started a4 and a5.
  expect(helpers).toEqual({ a1: [null, 'finished'], a2: [null, 'working'], a3: ['a2', 'working'], a4: [null, 'silent'], a5: [null, 'working'] });
  expect(chat!.helpers.find(({ id }) => id === 'a1')).toEqual({ id: 'a1', parent: null, type: 'Explore', about: 'About a1', model: 'haiku', startedAt: expect.any(Number), heardAt: NOW - MINUTE, state: 'finished' });
});

test('a helper tells which parts of a task it works on, when its description starts with that', async () => {
  const pc = computer();
  pc.chat(10);
  pc.says(10, human('go'));
  pc.helper(10, 'a1', { description: 'lgtm 10/2,3: Write the form' });
  pc.helper(10, 'a2', { description: 'Write the form' });
  const [marked, plain] = (await pc.read())[0]!.helpers.sort((a, b) => a.id.localeCompare(b.id));
  expect(marked).toMatchObject({ about: 'Write the form', mark: { task: 10, parts: [2, 3] } });
  expect(plain).toMatchObject({ about: 'Write the form' });
  expect(plain).not.toHaveProperty('mark');
});

test('a finished helper that got more work is working again', async () => {
  const pc = computer();
  pc.chat(10);
  pc.says(10, human('go'));
  pc.helper(10, 'a1', { finished: true }, 20 * MINUTE);
  utimesSync(join(pc.project, 'chat-10', 'subagents', 'agent-a1.jsonl'), new Date(NOW), new Date(NOW));
  expect((await pc.read())[0]!.helpers[0]).toMatchObject({ state: 'working' });
});

test.each([['broken', '{'], ['missing', null]])('a helper with a %s description is left out and said so', async (_name, meta) => {
  const pc = computer();
  pc.chat(10);
  pc.says(10, human('go'));
  pc.helper(10, 'a1');
  pc.helper(10, 'a2', meta);
  const [chat] = await pc.read();
  expect(chat).toMatchObject({ helpersUnreadable: true });
  expect(chat!.helpers.map(({ id }) => id)).toEqual(['a1']);
});

test('all processes are asked for only when there is a new one, or after a break', async () => {
  const pc = computer();
  await pc.read();
  expect(pc.lists()).toBe(0);
  pc.chat(10);
  await pc.read();
  pc.wait(30_000);
  await pc.read();
  expect(pc.lists()).toBe(1);
  pc.chat(11);
  await pc.read();
  expect(pc.lists()).toBe(2);
  // Meanwhile the chat crashed and another program got its number.
  pc.wait(5 * MINUTE);
  pc.runs(10, { name: 'notepad.exe', startedAt: NOW });
  expect((await pc.read()).map(({ id }) => id)).toEqual(['chat-11']);
  expect(pc.lists()).toBe(3);
});

test('a folder that is a link to another one counts once', () => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-home-'));
  const profiles = join(home, 'apps', 'orca', 'claude-profiles');
  mkdirSync(join(home, '.claude'));
  mkdirSync(join(profiles, 'one', 'home'), { recursive: true });
  mkdirSync(join(profiles, 'two'));
  symlinkSync(join(home, '.claude'), join(profiles, 'two', 'home'), 'junction');
  expect(configFolders({ APPDATA: join(home, 'apps'), CLAUDE_CONFIG_DIR: join(home, '.claude') }, home)).toHaveLength(2);
  expect(configFolders({ APPDATA: join(home, 'none') }, join(home, 'nobody'))).toEqual([]);
});

test('the lists of Windows, Mac and Linux read the same way', () => {
  const at = new Date(2026, 11, 5, 10, 5, 9).getTime();
  expect([...readProcesses(`2764 11 ${at} claude.exe\r\n`)]).toEqual([[2764, { parent: 11, startedAt: at, name: 'claude.exe' }]]);
  expect([...readProcesses('   70     1 Sat Dec  5 10:05:09 2026     /Applications/Orca.app/Contents/MacOS/Orca\n  nonsense\n')]).toEqual([[70, { parent: 1, startedAt: at, name: 'Orca' }]]);
});
