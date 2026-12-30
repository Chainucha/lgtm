import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { agentEnvironment, answerIn, claudeAgents } from './agents.ts';
import { HostError, NotTrusted } from './host.ts';

// Recorded from Claude Code 2.1.358 on 30 December 2026, with ids changed.
const agent = { id: '28220f2a', chat: '28220f2a-0eac' };
const row = (more = {}) => ({ pid: 1, id: agent.id, cwd: 'C:/shop', kind: 'background', startedAt: 7, sessionId: agent.chat, name: 'lgtm 5 Review', state: 'working', ...more });
const yours = { pid: 2, cwd: 'C:/shop', kind: 'interactive', startedAt: 8, sessionId: 'yours', status: 'busy' };
const started = (id = agent.id) => `backgrounded · ${id} · lgtm 5 Review\n  claude agents             list sessions\n`;

type Answer = { ok?: boolean; out?: string; err?: string };
/** `answers` goes by the first word of the command. A list gives one answer after the other. */
function claude(answers: Record<string, Answer | string | unknown[]>) {
  const projects = mkdtempSync(join(tmpdir(), 'lgtm-agents-'));
  mkdirSync(join(projects, 'C--shop'));
  const calls: { args: string[]; folder: string | undefined }[] = [];
  let now = 0;
  const agents = claudeAgents({
    projects,
    now: () => now,
    pause: async () => {},
    async run(args, folder) {
      calls.push({ args, folder });
      const found = answers[args[0]!] ?? (args[0] === 'agents' ? [] : {});
      const answer = Array.isArray(found) ? { out: JSON.stringify(found) } : typeof found === 'string' ? { out: found } : (found as Answer);
      return { ok: true, out: '', err: '', ...answer };
    },
  });
  return {
    agents, calls, answers,
    commands: () => calls.map(({ args }) => args[0]),
    starts: () => calls.filter(({ args }) => args[0] === '--agent'),
    wait: (ms: number) => (now += ms),
    says: (...rows: unknown[]) => appendFileSync(join(projects, 'C--shop', `${agent.chat}.jsonl`), rows.map((one) => `${JSON.stringify(one)}\n`).join('')),
  };
}
const START = { role: 'code-reviewer', folder: 'C:/shop', title: 'lgtm 5 Review', text: '--Look at "this"\nand that' };
const said = (text: string, id = 'm1', more = {}) => ({ type: 'assistant', message: { id, content: [{ type: 'text', text }] }, ...more });
const asked = (content: unknown, more = {}) => ({ type: 'user', message: { content }, ...more });

test('an agent that a cut-off start left behind goes away when the new one starts', async () => {
  const { agents, calls } = claude({
    '--agent': started(),
    agents: [row(), row({ id: 'left', state: 'failed' }), row({ id: 'elsewhere', cwd: 'C:/other' }), row({ id: 'other-step', name: 'lgtm 5 Plan' }), { ...yours, name: 'lgtm 5 Review' }],
  });
  expect(await agents.startAgent({ ...START, folder: 'C:/shop/' })).toEqual(agent);
  expect(calls.filter(({ args }) => args[0] === 'rm').map(({ args }) => args[1])).toEqual(['left']);
});

test('while the background service of Claude is off, only an agent with a process counts as not stopped', async () => {
  const err = "couldn't remove 28220f2a — the background service may be restarting. Try again in a moment.";
  await claude({ rm: { ok: false, err }, agents: [row({ status: undefined, state: 'failed' })] }).agents.stopAgent(agent);
  await expect(claude({ rm: { ok: false, err }, agents: [row({ status: 'busy' })] }).agents.stopAgent(agent)).rejects.toThrow('did not stop the agent');
});

test('an agent starts in its folder with its whole work, and without a worktree of its own', async () => {
  const { agents, starts } = claude({ '--agent': started(), agents: [yours, row()] });
  expect(await agents.startAgent({ ...START, model: 'haiku' })).toEqual(agent);
  expect(starts()[0]).toEqual({
    folder: 'C:/shop',
    args: ['--agent', 'code-reviewer', '--model', 'haiku', '--name', 'lgtm 5 Review', '--settings', '{"worktree":{"bgIsolation":"none"}}', '--bg', '--', START.text],
  });
  const other = claude({ '--agent': started(), agents: [row()] });
  await other.agents.startAgent(START);
  expect(other.starts()[0]!.args).not.toContain('--model');
});

test('a folder that Claude does not trust is for you to solve', async () => {
  const { agents, commands } = claude({ '--agent': { ok: false, err: 'Workspace not trusted. Run `claude` in C:\\shop once and accept the trust prompt, then retry.' } });
  const error = await agents.startAgent(START).catch((error: unknown) => error);
  expect(error).toBeInstanceOf(NotTrusted);
  expect((error as Error).message).toContain('Run "claude" there once');
  expect(commands()).toEqual(['--agent']);
});

test('an agent that did not start right does not stay', async () => {
  const unknown = claude({ '--agent': { out: started(), err: "warning: no agent named 'code-reviewer' — starting with the default template" }, agents: [row()] });
  await expect(unknown.agents.startAgent(START)).rejects.toThrow('no agent with the name code-reviewer');
  expect(unknown.calls.at(-1)!.args).toEqual(['rm', agent.id]);

  const lost = claude({ '--agent': started(), agents: [yours] });
  await expect(lost.agents.startAgent(START)).rejects.toThrow('does not list it');
  expect(lost.calls.at(-1)!.args).toEqual(['rm', agent.id]);

  const silent = claude({ '--agent': { ok: false, err: 'Something else' } });
  await expect(silent.agents.startAgent(START)).rejects.toThrow('Claude did not start the agent. Something else');
});

test('work that is too long for a command is refused before Claude gets it', async () => {
  const { agents, starts } = claude({ '--agent': started(), agents: [row()] });
  await agents.startAgent({ ...START, text: 'x'.repeat(30_000) });
  await expect(agents.startAgent({ ...START, text: 'x'.repeat(30_001) })).rejects.toThrow('the most is 30000');
  // Each of these takes three characters in the command.
  await expect(agents.startAgent({ ...START, text: '\\"'.repeat(10_000) })).rejects.toThrow('has 40000 characters');
  expect(starts()).toHaveLength(1);
});

test.each([
  ['busy', 'working', 'working'],
  ['busy', 'done', 'working'],
  ['busy', 'blocked', 'working'],
  ['waiting', 'blocked', 'waiting'],
  ['waiting', 'working', 'waiting'],
  ['waiting', 'done', 'waiting'],
  ['idle', 'done', 'idle'],
  ['idle', 'working', 'idle'],
  ['idle', 'blocked', 'idle'],
  [undefined, 'done', 'idle'],
  [undefined, 'working', 'working'],
  [undefined, 'blocked', 'working'],
  [undefined, 'failed', 'gone'],
  [undefined, 'stopped', 'gone'],
  [undefined, undefined, 'gone'],
])('with status %s and state %s an agent is %s', async (status, state, expected) => {
  expect(await claude({ agents: [yours, row({ status, state })] }).agents.look(agent)).toBe(expected);
});

test('an agent that is not on the list is gone, and one from before it ran in the background too', async () => {
  const { agents, calls } = claude({ agents: [yours] });
  expect(await agents.look(agent)).toBe('gone');
  calls.length = 0;
  const old = { terminal: 'term_1', pane: 'tab:leaf' } as never;
  expect(await agents.look(old)).toBe('gone');
  await agents.stopAgent(old);
  await expect(agents.tellAgent(old, 'go on')).rejects.toThrow('gone');
  expect(calls).toEqual([]);
});

test('an agent without a process has a minute to come back', async () => {
  const { agents, answers, wait } = claude({ agents: [row()] });
  expect(await agents.look(agent)).toBe('working');
  wait(59_000);
  expect(await agents.look(agent)).toBe('working');
  answers.agents = [row({ status: 'busy' })];
  wait(5_000);
  expect(await agents.look(agent)).toBe('working');
  answers.agents = [row()];
  wait(5_000);
  expect(await agents.look(agent)).toBe('working');
  wait(60_000);
  expect(await agents.look(agent)).toBe('gone');
});

test('one answer of Claude is enough for all tasks of a round', async () => {
  const { agents, calls, wait } = claude({ agents: [row({ status: 'busy' })] });
  await Promise.all([agents.look(agent), agents.look({ id: 'other', chat: 'x' }), agents.look(agent)]);
  expect(calls).toHaveLength(1);
  wait(1_000);
  await agents.look(agent);
  expect(calls).toHaveLength(2);
});

test('a list that lgtm does not know is a fault, and not an ended agent', async () => {
  await expect(claude({ agents: 'Usage: claude' }).agents.look(agent)).rejects.toThrow('Claude may have changed');
  await expect(claude({ agents: [row({ status: 'dreaming' })] }).agents.look(agent)).rejects.toThrow('Claude says "dreaming"');
});

test('the answer is all that the agent said last', () => {
  const read = (...rows: unknown[]) => answerIn(rows.map((one) => JSON.stringify(one)));
  const uses = { type: 'assistant', message: { id: 'm2', content: [{ type: 'tool_use' }] } };
  const result = asked([{ type: 'tool_result' }]);
  const long = 'word '.repeat(9_000).trim();
  expect(read(asked('go'), said(long))).toBe(long);
  expect(read(asked('go'), said('Looking.'), uses, result, { type: 'assistant', message: { id: 'm3', content: [{ type: 'thinking' }] } }, said('First', 'm3'), said('second', 'm3'))).toBe('First\nsecond');
  expect(read(asked('go'), said('One', 'm1'), said('Two', 'm2'))).toBe('Two');
  // Claude writes more after the answer, and notes that nobody said.
  expect(read(asked('go'), said('Done'), { type: 'system' }, asked('A hook ran', { isMeta: true }), said('of a helper', 'm9', { isSidechain: true }), { type: 'last-prompt' })).toBe('Done');
  expect(read(asked('go'), said("You've hit your 5-hour limit · resets 6:50am (Asia/Bangkok)", 'm1', { isApiErrorMessage: true }))).toMatch(/^You've hit your/);
});

test('there is no answer while the agent has something to do', () => {
  const read = (...rows: unknown[]) => answerIn(rows.map((one) => (typeof one === 'string' ? one : JSON.stringify(one))));
  expect(read()).toBeNull();
  expect(read(asked('go'))).toBeNull();
  expect(read(said('Old'), asked('More'))).toBeNull();
  expect(read(asked('go'), said('Looking.'), { type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use' }] } })).toBeNull();
  expect(read(asked('go'), said('Done'), '{"type":"assistant","mess')).toBe('Done');
});

test('more text goes on in the same conversation, and only a newer answer counts', async () => {
  const { agents, calls, says } = claude({ '--resume': `note: woke session ${agent.id} with its saved options.\n${started()}`, agents: [row({ status: 'idle', state: 'done' })] });
  expect(await agents.readAnswer(agent)).toBeNull();
  says(asked('go'), said('No result'));
  expect(await agents.readAnswer(agent)).toBe('No result');
  await agents.tellAgent(agent, '-- again');
  expect(calls.slice(1)).toEqual([{ args: ['stop', agent.id], folder: undefined }, { args: ['--resume', agent.chat, '--bg', '--', '-- again'], folder: 'C:/shop' }]);
  expect(await agents.readAnswer(agent)).toBeNull();
  says(asked('-- again'), said('LGTM: passed', 'm2'));
  expect(await agents.readAnswer(agent)).toBe('LGTM: passed');
});

test('a copy in place of the same conversation is a fault, and does not stay', async () => {
  const { agents, calls } = claude({ '--resume': `note: session ${agent.id} is already running in the background, so this started a copy as 727535b6.\n${started('727535b6')}`, agents: [row({ status: 'idle' })] });
  await expect(agents.tellAgent(agent, 'again')).rejects.toThrow('a copy');
  expect(calls.at(-1)!.args).toEqual(['rm', '727535b6']);
});

test('when the text does not reach the agent, its old answer still counts', async () => {
  const { agents, says } = claude({ '--resume': { ok: false, err: 'Something else' }, agents: [row({ status: 'idle' })] });
  says(asked('go'), said('No result'));
  await expect(agents.tellAgent(agent, 'again')).rejects.toThrow('Something else');
  expect(await agents.readAnswer(agent)).toBe('No result');
});

test('an agent can be stopped twice', async () => {
  const { agents, answers, calls } = claude({ rm: 'removed 28220f2a', agents: [row({ status: 'busy' })] });
  await agents.stopAgent(agent);
  expect(calls).toEqual([{ args: ['rm', agent.id], folder: undefined }]);
  answers.rm = { ok: false, err: "No session matching '28220f2a'" };
  await agents.stopAgent(agent);
  answers.rm = { ok: false, err: 'Something else' };
  await expect(agents.stopAgent(agent)).rejects.toThrow(HostError);
});

test('an agent gets nothing from the terminal or the chat that lgtm was started from', () => {
  const env = { PATH: 'C:/bin', CLAUDE_CODE_GIT_BASH_PATH: 'C:/bash.exe', ORCA_PANE_KEY: 'p', Orca_Tab_Id: 't', CLAUDECODE: '1', CLAUDE_PID: '7', CLAUDE_CODE_SESSION_ID: 's', CLAUDE_CODE_MESSAGING_TOKEN: 'x' };
  expect(agentEnvironment({ ...env, CLAUDE_CONFIG_DIR: 'C:\\Users\\me\\AppData\\Roaming\\orca\\claude-profiles\\1\\home' })).toEqual({ PATH: 'C:/bin', CLAUDE_CODE_GIT_BASH_PATH: 'C:/bash.exe' });
  expect(agentEnvironment({ CLAUDE_CONFIG_DIR: 'D:/claude' })).toEqual({ CLAUDE_CONFIG_DIR: 'D:/claude' });
});
