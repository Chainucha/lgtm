import { expect, test } from 'vitest';
import { HostError } from './host.ts';
import { orcaHost } from './orca.ts';

// Recorded from Orca 1.4.321 on 26 December 2026, with ids changed and unused fields left out.
const agent = { terminal: 'term_1', pane: 'tab-1:leaf-1' };
const row = (state: string, more = {}) => ({
  orcaSessionId: 'session-1', kind: 'terminal', agent: 'claude', state, workspace: 'lgtm', paneKey: agent.pane, lastAssistantMessage: null, ...more,
});
const said = (role: string, text: string) => ({ kind: 'message', role, text });

function host(answers: Record<string, unknown>) {
  const calls: string[][] = [];
  const orca = orcaHost(async (args) => {
    calls.push(args);
    const result = answers[args.slice(0, 2).join(' ')];
    if (typeof result === 'string') return result;
    return JSON.stringify({ id: 'x', ok: true, result, _meta: { runtimeId: 'y' } });
  });
  return { orca, calls };
}

const created = { terminal: { processId: 1, handle: agent.terminal, paneKey: agent.pane, title: 't', surface: 'visible' } };
const waited = (satisfied: boolean, more = {}) => ({ wait: { handle: agent.terminal, condition: 'tui-idle', satisfied, status: 'running', exitCode: null, ...more } });
const sent = (...stages: string[]) => ({ send: { handle: agent.terminal, accepted: true, bytesWritten: 9, prompt: { requestId: 'r', stages } } });

test('starting an agent gives back where it runs', async () => {
  const { orca } = host({ 'terminal create': created });
  expect(await orca.startAgent({ role: 'boss', folder: 'C:/a b', title: 't' })).toEqual(agent);
});

test.each([
  ['ready', waited(true)],
  ['starting', waited(false)],
  ['waiting', waited(false, { blockedReason: 'agent-trust-workspace' })],
])('a new agent is %s', async (expected, answer) => {
  expect(await host({ 'terminal wait': answer }).orca.isReady(agent)).toBe(expected);
});

test('a role or folder that would change the command never reaches Orca', async () => {
  const { orca, calls } = host({});
  await expect(orca.startAgent({ role: 'boss && del x', folder: 'C:/a', title: 't' })).rejects.toThrow(HostError);
  await expect(orca.startAgent({ role: 'boss', folder: 'C:/a" && del x', title: 't' })).rejects.toThrow(HostError);
  expect(calls).toEqual([]);
});

test.each([
  ['working', 'working'],
  ['blocked', 'waiting'],
  ['waiting', 'waiting'],
  ['done', 'idle'],
])('Orca calls it %s, lgtm calls it %s', async (theirs, ours) => {
  expect(await host({ 'agent list': { agents: [row('working', { paneKey: 'other' }), row(theirs)] } }).orca.look(agent)).toBe(ours);
});

test('an agent that is no longer listed is gone', async () => {
  const { orca } = host({ 'agent list': { agents: [row('working', { paneKey: 'other' })] } });
  expect(await orca.look(agent)).toBe('gone');
  expect(await orca.readAnswer(agent)).toBeNull();
});

test('the answer is the reply to the last thing the agent was told', async () => {
  const read = (state: string, ...entries: unknown[]) =>
    host({ 'agent list': { agents: [row(state)] }, 'agent read': { entries, state } }).orca.readAnswer(agent);
  expect(await read('done', said('user', 'go'), said('assistant', 'looking'), { kind: 'tool' }, said('assistant', 'MANGO'))).toEqual({ text: 'MANGO', cut: false });
  expect(await read('done', said('assistant', 'old'), said('user', 'again'))).toBeNull();
  expect(await read('working', said('user', 'go'), said('assistant', 'looking'))).toBeNull();
});

test.each([
  ['is read in full from the list', 'a'.repeat(5000), 'a'.repeat(5000), false],
  ['is marked as cut at the limit of the list', 'a'.repeat(8000), 'a'.repeat(8000), true],
  ['is marked as cut when the list has another message', 'older words', 'a'.repeat(1200), true],
])('a long answer %s', async (_name, listed, text, cut) => {
  const { orca } = host({
    'agent list': { agents: [row('done', { lastAssistantMessage: listed })] },
    'agent read': { entries: [said('user', 'go'), said('assistant', `${'a'.repeat(1200)}\n… (truncated)`)] },
  });
  expect(await orca.readAnswer(agent)).toEqual({ text, cut });
});

test('work that was typed but not started is an error', async () => {
  await expect(host({ 'terminal send': sent('input_accepted') }).orca.giveWork(agent, 'go')).rejects.toThrow('did not start');
  await host({ 'terminal send': sent('input_accepted', 'turn_started') }).orca.giveWork(agent, '--go');
});

test('a refusal shows the reason from Orca', async () => {
  const no = JSON.stringify({ ok: false, error: { code: 'terminal_gone', message: 'That terminal is closed' } });
  await expect(host({ 'terminal send': no }).orca.giveWork(agent, 'go')).rejects.toThrow('That terminal is closed');
});

test.each([
  ['text instead of JSON', 'Welcome to Orca 2'],
  ['an unknown shape', JSON.stringify({ ok: true, result: { rows: [] } })],
  ['an unknown state', JSON.stringify({ ok: true, result: { agents: [row('sleeping')] } })],
])('%s is a clear error', async (_name, answer) => {
  await expect(host({ 'agent list': answer }).orca.look(agent)).rejects.toThrow(`"orca agent list" in a way lgtm doesn't know`);
});

test('says in plain words that the terminal to wake is closed', async () => {
  const orca = orcaHost(async () => JSON.stringify({ ok: false, error: { code: 'x', message: 'Terminal t1 has no live pane or durable mailbox.' } }));
  await expect(orca.wake('t1', 'lgtm task 3: Do', '')).rejects.toThrow('The terminal of this task is closed');
});

test('lists every chat with what it needs from you', async () => {
  const chat = (state: string, more = {}) => ({ paneKey: 'p', address: 't1', state, hasLivePty: true, stateStartedAt: 7, conversationName: 'Filters', prompt: 'go', ...more });
  const agents = [
    chat('working'), chat('blocked'), chat('waiting'), chat('done'),
    chat('done', { activity: { unread: true } }), chat('done', { interrupted: true, hasLivePty: false }),
  ];
  const place = { repo: 'shop', path: 'C:/shop', branch: 'refs/heads/filters', displayName: 'filters', agents };
  const { orca } = host({ 'worktree ps': { worktrees: [place, { ...place, isArchived: true }] } });
  const sessions = await orca.sessions();
  expect(sessions.map(({ state }) => state)).toEqual(['working', 'waiting', 'waiting', 'idle', 'finished', 'stopped']);
  expect(sessions[0]).toMatchObject({ terminal: 't1', project: 'shop', branch: 'filters', title: 'Filters', asked: 'go', since: 7 });
  expect(sessions[5]!.terminal).toBeNull();
});

test('says what a chat does only while the chat itself works', async () => {
  const chat = (state: string, main: string | null) => ({ paneKey: 'p', state, stateStartedAt: 7, toolName: 'Bash', toolInput: 'npm test', ...(main && { mainAgent: { state: main } }) });
  const agents = [chat('working', 'working'), chat('working', 'done'), chat('done', 'working'), chat('working', null)];
  const { orca } = host({ 'worktree ps': { worktrees: [{ repo: 'shop', path: 'C:/shop', displayName: 'shop', agents }] } });
  expect((await orca.sessions()).map(({ doing }) => doing)).toEqual(['Runs npm test', '', '', '']);
});
