import { afterEach, expect, test, vi } from 'vitest';
import { TerminalClosed } from './host.ts';
import { orcaHost } from './orca.ts';
import type { Process } from './processes.ts';

// Recorded from Orca 1.4.321 on 26 December 2026, with ids changed and unused fields left out.
const agent = { id: '28220f2a', chat: '28220f2a-0eac' };

/** The shell of the terminal "term_1" has the process 20, and `inShell` runs in it. */
function host(answers: Record<string, unknown>, inShell: string[] = ['claude.exe']) {
  const calls: string[][] = [];
  const running = () => new Map<number, Process>([[20, { parent: 1, name: 'cmd.exe', startedAt: 1 }], ...inShell.map((name, i): [number, Process] => [30 + i, { parent: 20, name, startedAt: 2 }])]);
  const orca = orcaHost(async (args) => {
    calls.push(args);
    const result = { 'terminal list': shells, 'diagnostics memory': shellProcesses, ...answers }[args.slice(0, 2).join(' ')];
    if (typeof result === 'string') return result;
    return JSON.stringify({ id: 'x', ok: true, result, _meta: { runtimeId: 'y' } });
  }, { isAlive: () => true, list: async () => running() });
  return { orca, calls, inShell };
}

const shells = { terminals: [{ handle: 'term_1', tabId: 'tab-1', leafId: 'leaf-1', connected: true }] };
const shellProcesses = { worktrees: [{ sessions: [{ paneKey: 'tab-1:leaf-1', pid: 20 }] }] };
const created = { terminal: { processId: 1, handle: 'term_1', paneKey: 'tab-1:leaf-1', title: 't', surface: 'visible' } };
const workspace = (worktreeId: string, lastActivityAt: number, more = {}) => ({ worktreeId, hostId: 'local', lastActivityAt, repo: 'shop', path: 'C:/shop', displayName: 'shop', agents: [], ...more });
const chatAt = (address: string) => ({ paneKey: 'p', address, state: 'done', stateStartedAt: 7 });
const places = { worktrees: [workspace('w-old', 1, { agents: [chatAt('main-1')] }), workspace('w-new', 3), workspace('w-archived', 9, { isArchived: true }), workspace('w-away', 9, { hostId: 'server' })] };

afterEach(() => vi.unstubAllEnvs());

// lgtm runs without a terminal, so Orca can't guess a workspace and refuses to open one.
test.each([
  ['beside the terminal of its task', 'main-1', 'w-old'],
  ['in the workspace used last, when that terminal is closed', 'closed', 'w-new'],
  ['in the workspace used last, when there is no terminal', undefined, 'w-new'],
])('you see an agent %s', async (_name, beside, expected) => {
  const { orca, calls } = host({ 'worktree ps': places, 'terminal create': created, 'terminal switch': {} });
  await orca.showAgent(agent, beside);
  expect(calls.at(-2)).toContain(`--worktree=id:${expected}`);
  expect(calls.at(-1)).toEqual(expect.arrayContaining(['terminal', 'switch', '--terminal=term_1']));
});

test('the terminal of an agent looks where lgtm starts its agents, and not in the profile of Orca', async () => {
  const command = async () => {
    const { orca, calls } = host({ 'worktree ps': places, 'terminal create': created, 'terminal switch': {} });
    await orca.showAgent(agent);
    return calls[1]!.find((word) => word.startsWith('--command='))!;
  };
  vi.stubEnv('CLAUDE_CONFIG_DIR', 'C:\\me\\orca\\claude-profiles\\1\\home');
  expect(await command()).toMatch(/(CLAUDE_CONFIG_DIR=" &|-u CLAUDE_CONFIG_DIR) claude attach 28220f2a && exit$/);
  vi.stubEnv('CLAUDE_CONFIG_DIR', 'D:/claude');
  expect(await command()).toMatch(/CLAUDE_CONFIG_DIR=('D:\/claude'|D:\/claude" &) claude attach 28220f2a && exit$/);
});

test('an agent that you look at again keeps its terminal, until you close it', async () => {
  const answers: Record<string, unknown> = { 'worktree ps': places, 'terminal create': created, 'terminal switch': {} };
  const { orca, calls } = host(answers);
  const commands = () => calls.splice(0).map((args) => args.slice(0, 2).join(' '));
  await orca.showAgent(agent);
  commands();
  await orca.showAgent(agent);
  const again = commands();
  expect(again.at(-1)).toBe('terminal switch');
  expect(again).not.toContain('terminal create');
  answers['terminal switch'] = JSON.stringify({ ok: false, error: { code: 'terminal_gone', message: 'gone' } });
  await expect(orca.showAgent(agent)).rejects.toThrow('gone');
  expect(commands().slice(-3)).toEqual(['worktree ps', 'terminal create', 'terminal switch']);
});

test('a terminal in which Claude could not show the agent makes room for a new try', async () => {
  const { orca, calls, inShell } = host({ 'worktree ps': places, 'terminal create': created, 'terminal switch': {}, 'terminal close': {} });
  await orca.showAgent(agent);
  // Only the shell is left, with the error in it.
  inShell.length = 0;
  calls.length = 0;
  await orca.showAgent(agent);
  const commands = calls.map((args) => args.slice(0, 2).join(' '));
  expect(commands.slice(-4)).toEqual(['terminal close', 'worktree ps', 'terminal create', 'terminal switch']);
});

test('without any workspace it says what to do', async () => {
  await expect(host({ 'worktree ps': { worktrees: [] } }).orca.showAgent(agent)).rejects.toThrow('Orca has no open workspace');
});

test('a message to your terminal comes from a terminal of its own, which closes again', async () => {
  const { orca, calls } = host({ 'worktree ps': places, 'terminal create': created, 'orchestration send': { messageId: 'msg_1' }, 'terminal close': {} });
  expect(await orca.wake('main-1', 'lgtm task 3: Do', 'Run: lgtm history 3')).toBe('msg_1');
  expect(calls.map((args) => args.slice(0, 2).join(' '))).toEqual(['worktree ps', 'terminal create', 'orchestration send', 'terminal close']);
  expect(calls[1]).toContain('--worktree=id:w-old');
  expect(calls[2]).toEqual(expect.arrayContaining(['--from=term_1', '--to=main-1', '--subject=lgtm task 3: Do']));
  expect(calls[3]).toContain('--terminal=term_1');
});

test('a refusal shows the reason from Orca', async () => {
  const no = JSON.stringify({ ok: false, error: { code: 'terminal_gone', message: 'That terminal is closed' } });
  await expect(host({ 'terminal switch': no }).orca.show('term_1')).rejects.toThrow('That terminal is closed');
});

test.each([
  ['text instead of JSON', 'Welcome to Orca 2'],
  ['an unknown shape', JSON.stringify({ ok: true, result: { rows: [] } })],
  ['an unknown state', JSON.stringify({ ok: true, result: { worktrees: [workspace('w', 1, { agents: [{ ...chatAt('t1'), state: 'sleeping' }] })] } })],
])('%s is a clear error', async (_name, answer) => {
  await expect(host({ 'worktree ps': answer }).orca.sessions()).rejects.toThrow(`"orca worktree ps" in a way lgtm doesn't know`);
});

test('says in plain words that the terminal to wake is closed', async () => {
  const refused = JSON.stringify({ ok: false, error: { code: 'x', message: 'Terminal t1 has no live pane or durable mailbox.' } });
  const { orca, calls } = host({ 'worktree ps': places, 'terminal create': created, 'orchestration send': refused, 'terminal close': {} });
  await expect(orca.wake('t1', 'lgtm task 3: Do', '')).rejects.toThrow(TerminalClosed);
  expect(calls.at(-1)!.slice(0, 2)).toEqual(['terminal', 'close']);
});

test('a message counts as read only when Orca says so, also when Orca does not know it any more', async () => {
  const { orca } = host({ 'orchestration inbox': { messages: [{ id: 'm1', handled: true }, { id: 'm2', handled: false }] } });
  expect(await Promise.all(['m1', 'm2', 'm3'].map(orca.isRead))).toEqual([true, false, false]);
});

test('gives the process of each open terminal', async () => {
  const pane = (handle: string, connected = true) => ({ handle, tabId: 'tab', leafId: handle, connected });
  const { orca } = host({
    'terminal list': { terminals: [pane('t1'), pane('closed', false), pane('unknown'), { handle: 'no tab', connected: true }] },
    'diagnostics memory': { worktrees: [{ sessions: [{ paneKey: 'tab:t1', pid: 11 }, { paneKey: 'tab:closed', pid: 12 }] }, { sessions: [{ paneKey: null, pid: 13 }] }] },
  });
  expect(await orca.terminals()).toEqual([{ terminal: 't1', pid: 11 }]);
});

test('lists every chat with what it needs from you', async () => {
  const chat = (state: string, more = {}) => ({ paneKey: 'p', address: 't1', state, hasLivePty: true, stateStartedAt: 7, conversationName: 'Filters', prompt: 'go', ...more });
  const agents = [
    chat('working'), chat('blocked'), chat('waiting'), chat('done'),
    chat('done', { activity: { unread: true } }), chat('done', { interrupted: true, hasLivePty: false }),
  ];
  const place = workspace('w', 1, { branch: 'refs/heads/filters', displayName: 'filters', agents });
  const { orca } = host({ 'worktree ps': { worktrees: [place, { ...place, isArchived: true }] } });
  const sessions = await orca.sessions();
  expect(sessions.map(({ state }) => state)).toEqual(['working', 'waiting', 'waiting', 'idle', 'finished', 'stopped']);
  expect(sessions[0]).toMatchObject({ terminal: 't1', project: 'shop', branch: 'filters', title: 'Filters', asked: 'go', since: 7 });
  expect(sessions[5]!.terminal).toBeNull();
});

test('says what a chat does only while the chat itself works', async () => {
  const chat = (state: string, main: string | null) => ({ paneKey: 'p', state, stateStartedAt: 7, toolName: 'Bash', toolInput: 'npm test', ...(main && { mainAgent: { state: main } }) });
  const agents = [chat('working', 'working'), chat('working', 'done'), chat('done', 'working'), chat('working', null)];
  const { orca } = host({ 'worktree ps': { worktrees: [workspace('w', 1, { agents })] } });
  expect((await orca.sessions()).map(({ doing }) => doing)).toEqual(['Runs npm test', '', '', '']);
});
