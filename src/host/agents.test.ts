import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { AGENT_SCHEMA, createAgentStore } from '../store/agents.ts';
import { agentEnvironment, answerIn, claudeAgents, claudeProgram, modelIn } from './agents.ts';
import { type Agent, HostError, NotTrusted } from './host.ts';

// Recorded from Claude Code 2.1.358 on 30 December 2026, with ids changed.
const agent = { id: '28220f2a', chat: '28220f2a-0eac' };
const NAME = 'lgtm 5 Review 0a1b2c';
const row = (more = {}) => ({ pid: 1, id: agent.id, cwd: 'C:/shop', kind: 'background', startedAt: 7, sessionId: agent.chat, name: NAME, state: 'working', ...more });
const yours = { pid: 2, cwd: 'C:/shop', kind: 'interactive', startedAt: 8, sessionId: 'yours', status: 'busy' };
const started = (id = agent.id) => `backgrounded · ${id} · lgtm 5 Review\n  claude agents             list sessions\n`;

type Answer = { ok?: boolean; out?: string; err?: string };
type Answers = Record<string, Answer | string | unknown[] | Promise<Answer>>;
/** `answers` goes by the first word of the command. lgtm knows the agent from an earlier start, unless `known` says otherwise. */
function claude(answers: Answers, known: Agent[] = [agent], more: { compactAt?: () => number | undefined } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(AGENT_SCHEMA);
  const started = createAgentStore(db);
  for (const one of known) started.add({ name: one.id === agent.id ? NAME : one.id, at: 0, ...one });
  let used = known;
  const projects = mkdtempSync(join(tmpdir(), 'lgtm-agents-'));
  mkdirSync(join(projects, 'C--shop'));
  const calls: { args: string[]; folder: string | undefined }[] = [];
  let now = 0;
  const agents = claudeAgents({
    ...more,
    started,
    inUse: () => used,
    projects,
    now: () => now,
    pause: async () => {},
    async run(args, folder) {
      calls.push({ args, folder });
      const found = (await answers[args[0]!]) ?? (args[0] === 'agents' ? [] : {});
      const answer = Array.isArray(found) ? { out: JSON.stringify(found) } : typeof found === 'string' ? { out: found } : (found as Answer);
      return { ok: true, out: '', err: '', ...answer };
    },
  });
  return {
    agents, calls, answers, started,
    uses: (...now: Agent[]) => void (used = now),
    /** The ids that Claude was told to remove. */
    removed: () => calls.filter(({ args }) => args[0] === 'rm').map(({ args }) => args[1]),
    commands: () => calls.map(({ args }) => args[0]),
    starts: () => calls.filter(({ args }) => args[0] === '--agent'),
    wait: (ms: number) => (now += ms),
    says: (...rows: unknown[]) => appendFileSync(join(projects, 'C--shop', `${agent.chat}.jsonl`), rows.map((one) => `${JSON.stringify(one)}\n`).join('')),
  };
}
const START = { role: 'code-reviewer', folder: 'C:/shop', title: 'lgtm 5 Review', text: '--Look at "this"\nand that' };
const said = (text: string, id = 'm1', more = {}) => ({ type: 'assistant', message: { id, content: [{ type: 'text', text }] }, ...more });
const asked = (content: unknown, more = {}) => ({ type: 'user', message: { content }, ...more });

/** What lgtm gave Claude as the name of its last start. */
const nameIn = ({ starts }: ReturnType<typeof claude>) => {
  const { args } = starts().at(-1)!;
  return args[args.indexOf('--name') + 1]!;
};

test('a new agent leaves every agent alone that lgtm did not start, whatever its name is', async () => {
  const { agents, removed } = claude({ '--agent': started(), agents: [row(), row({ id: 'yours' }), row({ id: 'of-another-lgtm', name: 'lgtm 5 Review' }), { ...yours, name: 'lgtm 5 Review' }] }, []);
  expect(await agents.startAgent(START)).toEqual(agent);
  await agents.removeLeftovers();
  await agents.stopAgent({ id: 'yours', chat: 'x' });
  expect(removed()).toEqual([]);
});

test('each start has a name of its own, and is on the list before Claude hears of it', async () => {
  const made = claude({ agents: [row()] }, []);
  let before: unknown;
  Object.defineProperty(made.answers, '--agent', { get: () => (before ??= made.started.all(), started()) });
  await made.agents.startAgent(START);
  const first = nameIn(made);
  expect(first).toMatch(/^lgtm 5 Review [0-9a-f]{6}$/);
  expect(before).toEqual([{ name: first, at: 0, id: null, chat: null }]);
  expect(made.started.all()).toEqual([{ name: first, at: 0, ...agent }]);
  await made.agents.startAgent(START);
  expect(nameIn(made)).not.toBe(first);
  // Claude keeps 200 characters, and one space in place of several.
  await made.agents.startAgent({ ...START, title: `lgtm 5 ${'Look  \n🙂 '.repeat(50)}` });
  expect(nameIn(made)).toMatch(/^lgtm 5 (Look 🙂 )+(Lo?o?k? )?[0-9a-f]{6}$/);
  expect(nameIn(made).length).toBeLessThan(200);
});

test('an agent that nothing uses any more goes away, and one that is used stays', async () => {
  const other = { id: 'other', chat: 'other-chat' };
  const { agents, removed, started, uses } = claude({ agents: [row({ status: 'busy' }), row({ id: 'other', status: 'busy' })] }, [agent, other]);
  await agents.removeLeftovers();
  expect(removed()).toEqual([]);
  uses(agent);
  await agents.removeLeftovers();
  expect(removed()).toEqual(['other']);
  expect(started.all().map(({ id }) => id)).toEqual([agent.id]);
});

test.each([
  ['Claude gave no answer in time', new HostError('Claude gave no answer within a minute')],
  ['Claude answered in another way', { ok: false, err: 'Something else' }],
])('an agent whose start was cut off is found by its name: %s', async (_name, answer) => {
  const made = claude({ agents: [] }, []);
  Object.defineProperty(made.answers, '--agent', { get: () => { if (answer instanceof Error) throw answer; return answer; } });
  await expect(made.agents.startAgent(START)).rejects.toThrow();
  // Claude lists it a little later.
  await made.agents.removeLeftovers();
  expect(made.removed()).toEqual([]);
  made.wait(5_000);
  made.answers.agents = [row({ id: 'yours', name: 'lgtm 5 Review' }), row({ id: 'late', name: nameIn(made), status: 'busy' })];
  await made.agents.removeLeftovers();
  expect(made.removed()).toEqual(['late']);
  expect(made.started.all()).toEqual([]);
});

test('a start that never became an agent is forgotten after a while', async () => {
  const { agents, started, wait } = claude({ '--agent': { ok: false, err: 'Something else' }, agents: [] }, []);
  await expect(agents.startAgent(START)).rejects.toThrow('Something else');
  wait(60_000);
  await agents.removeLeftovers();
  expect(started.all()).toHaveLength(1);
  wait(5 * 60_000);
  await agents.removeLeftovers();
  expect(started.all()).toEqual([]);
});

test('an agent that starts now is no leftover, and not until its step is saved', async () => {
  const made = claude({ agents: [row({ status: 'busy' })] }, []);
  let sweep: Promise<void> | undefined;
  // The list of Claude has it already while lgtm still waits for the answer to its start.
  Object.defineProperty(made.answers, '--agent', { get: () => {
    made.answers.agents = [row({ status: 'busy', name: nameIn(made) })];
    sweep = made.agents.removeLeftovers();
    return started();
  } });
  await made.agents.startAgent(START);
  await sweep;
  await made.agents.removeLeftovers();
  expect(made.removed()).toEqual([]);
  // Nobody saved it.
  made.wait(10_000);
  await made.agents.removeLeftovers();
  expect(made.removed()).toEqual([agent.id]);
});

test('an agent that gets its work while a leftover takes long to go away stays', async () => {
  const made = claude({ agents: [row({ status: 'busy' }), row({ id: 'left', status: 'busy' })] }, []);
  let slow: Promise<void> | undefined;
  Object.defineProperty(made.answers, '--agent', { get: () => {
    made.answers.agents = [row({ status: 'busy', name: nameIn(made) }), row({ id: 'left', status: 'busy' })];
    made.started.add({ name: 'left', at: -1, id: 'left', chat: 'x' });
    slow = made.agents.removeLeftovers();
    return started();
  } });
  Object.defineProperty(made.answers, 'rm', { get: () => start.then(() => {
    made.uses(agent);
    made.wait(60_000);
    return {};
  }) });
  const start = made.agents.startAgent(START);
  await start;
  await slow;
  expect(made.removed()).toEqual(['left']);
});

test('a leftover goes away before the next agent works in its folder', async () => {
  const made = claude({ '--agent': started('new'), agents: [row({ status: 'busy' }), row({ id: 'new', sessionId: 'new-chat' })] });
  made.uses();
  await made.agents.startAgent(START);
  expect(made.commands().filter((command) => command !== 'agents')).toEqual(['rm', '--agent']);
});

test('what Claude can not remove now is tried again, and holds up nothing else', async () => {
  const off = { ok: false, err: "couldn't remove 28220f2a — the background service may be restarting. Try again in a moment." };
  const { agents, answers, started, uses } = claude({ rm: off, agents: [row({ state: 'failed' })] }, [agent, { id: 'other', chat: 'x' }]);
  uses();
  await agents.removeLeftovers();
  // Claude doesn't list the other one, so that one is gone for sure.
  expect(started.all().map(({ id }) => id)).toEqual([agent.id]);
  answers.agents = [row({ status: 'busy' })];
  await expect(agents.removeLeftovers()).rejects.toThrow('did not stop the agent');
  answers.rm = 'removed 28220f2a';
  await agents.removeLeftovers();
  expect(started.all()).toEqual([]);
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
    args: ['--agent', 'code-reviewer', '--model', 'haiku', '--name', expect.stringMatching(/^lgtm 5 Review \w+$/), '--settings', '{"worktree":{"bgIsolation":"none"}}', '--bg', '--', START.text],
  });
  const other = claude({ '--agent': started(), agents: [row()] });
  await other.agents.startAgent(START);
  expect(other.starts()[0]!.args).not.toContain('--model');
});

test('an agent compacts at the size that counts when it starts, and otherwise Claude decides', async () => {
  let compactAt: number | undefined;
  const { agents, starts } = claude({ '--agent': started(), agents: [row()] }, [], { compactAt: () => compactAt });
  await agents.startAgent(START);
  expect(starts()[0]!.args).not.toContain('--autocompact');
  compactAt = 200_000;
  await agents.startAgent(START);
  const { args } = starts()[1]!;
  expect(args[args.indexOf('--autocompact') + 1]).toBe('200000');
  expect(args.indexOf('--autocompact')).toBeLessThan(args.indexOf('--'));
});

test.each(['--dangerously-skip-permissions', 'opus --bg', '', 'opus\n'])('a model with the name "%s" never reaches the command', async (model) => {
  const { agents, starts } = claude({ '--agent': started(), agents: [row()] });
  await expect(agents.startAgent({ ...START, model })).rejects.toThrow('no name of a model');
  expect(starts()).toEqual([]);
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
  ['busy', 'done', 'resting'],
  // Its last message says that it needs you, and a command of its own still runs.
  ['busy', 'blocked', 'resting'],
  ['waiting', 'blocked', 'waiting'],
  ['waiting', 'working', 'waiting'],
  ['waiting', 'done', 'waiting'],
  // Claude can go on by itself a moment later, for example when a helper reports.
  ['idle', 'done', 'resting'],
  ['idle', 'working', 'resting'],
  ['idle', 'blocked', 'resting'],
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
  const looks = async (seconds: number) => {
    for (let i = 0; i < seconds; i += 5) {
      wait(5_000);
      await agents.look(agent);
    }
    return agents.look(agent);
  };
  expect(await looks(55)).toBe('working');
  answers.agents = [row({ status: 'busy' })];
  wait(5_000);
  expect(await agents.look(agent)).toBe('working');
  answers.agents = [row()];
  expect(await looks(60)).toBe('working');
  expect(await looks(5)).toBe('gone');
});

test('an agent is idle when it stays so for some seconds', async () => {
  const { agents, answers, wait } = claude({ agents: [row({ status: 'idle' })] });
  expect(await agents.look(agent)).toBe('resting');
  wait(6_000);
  expect(await agents.look(agent)).toBe('resting');
  answers.agents = [row({ status: 'busy' })];
  wait(3_000);
  expect(await agents.look(agent)).toBe('working');
  answers.agents = [row({ status: 'idle' })];
  wait(3_000);
  expect(await agents.look(agent)).toBe('resting');
  wait(10_000);
  expect(await agents.look(agent)).toBe('idle');
});

test('a slow answer of Claude is no sleep of the computer', async () => {
  const made = claude({}, [agent]);
  Object.defineProperty(made.answers, 'agents', { get: () => (made.wait(35_000), [row({ status: 'busy', state: 'done' })]) });
  for (let i = 0; i < 23; i++) {
    made.wait(3_000);
    await made.agents.look(agent);
  }
  made.wait(3_000);
  expect(await made.agents.look(agent)).toBe('resting');
  for (let i = 0; i < 5; i++) {
    made.wait(3_000);
    await made.agents.look(agent);
  }
  expect(await made.agents.look(agent)).toBe('idle');
});

test.each([
  ['busy', 'done', 'resting'],
  [undefined, 'working', 'working'],
])('a sleep of the computer in the middle of a look does not count, with status %s and state %s', async (status, state, expected) => {
  const made = claude({ agents: [row({ status, state })] });
  await made.agents.look(agent);
  made.wait(3_000);
  Object.defineProperty(made.answers, 'agents', { get: () => (made.wait(8 * 3_600_000), [row({ status, state })]) });
  expect(await made.agents.look(agent)).toBe(expected);
});

test('leftovers go at the same time, so a slow one does not hold up the others', async () => {
  const others = ['a1', 'a2', 'a3'].map((id) => ({ id, chat: id }));
  let release = (_: Answer) => {};
  const { agents, removed, uses } = claude({ rm: new Promise<Answer>((resolve) => (release = resolve)) }, others);
  uses();
  const done = agents.removeLeftovers();
  await vi.waitFor(() => expect(removed()).toEqual(['a1', 'a2', 'a3']));
  release({});
  await done;
});

test('an agent that waits too long for a command of its own is idle, until it goes on', async () => {
  const { agents, answers, wait } = claude({ '--resume': started(), agents: [row({ status: 'busy', state: 'done' })] });
  const rest = async (minutes: number) => {
    for (let i = 0; i < minutes * 6; i++) {
      wait(10_000);
      await agents.look(agent);
    }
    return agents.look(agent);
  };
  expect(await rest(14)).toBe('resting');
  expect(await rest(2)).toBe('idle');
  await agents.tellAgent(agent, 'Send the result');
  expect(await agents.look(agent)).toBe('resting');
  expect(await rest(14)).toBe('resting');
  answers.agents = [row({ status: 'busy' })];
  wait(10_000);
  expect(await agents.look(agent)).toBe('working');
  answers.agents = [row({ status: 'busy', state: 'done' })];
  expect(await rest(14)).toBe('resting');
});

test('the time that the computer slept does not count', async () => {
  const { agents, answers, wait } = claude({ agents: [row()] });
  await agents.look(agent);
  wait(8 * 3_600_000);
  expect(await agents.look(agent)).toBe('working');
  answers.agents = [row({ status: 'busy', state: 'done' })];
  wait(5_000);
  await agents.look(agent);
  wait(8 * 3_600_000);
  expect(await agents.look(agent)).toBe('resting');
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

test('the notice of a helper after the answer does not take the answer away', () => {
  const read = (...rows: unknown[]) => answerIn(rows.map((one) => JSON.stringify(one)));
  // Recorded on 31 December 2026: it can arrive two seconds after the answer, and Claude says nothing to it.
  const notice = asked('<task-notification>done</task-notification>', { origin: { kind: 'task-notification', producer: 'session-task' } });
  expect(read(asked('go'), said('LGTM: passed - fine'), notice)).toBe('LGTM: passed - fine');
  expect(read(asked('go'), said('I wait for the helper'), notice, said('LGTM: passed - fine', 'm2'))).toBe('LGTM: passed - fine');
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
  const { agents, answers, calls, removed } = claude({ '--resume': `note: session ${agent.id} is already running in the background, so this started a copy as 727535b6.\n${started('727535b6')}`, agents: [row({ status: 'idle' })] });
  await expect(agents.tellAgent(agent, 'again')).rejects.toThrow('a copy');
  expect(calls.at(-1)!.args).toEqual(['rm', '727535b6']);
  answers.rm = { ok: false, err: 'Not now' };
  answers.agents = [row({ status: 'idle' }), row({ id: '727535b6', status: 'busy', name: 'again' })];
  await expect(agents.tellAgent(agent, 'again')).rejects.toThrow('a copy');
  answers.rm = {};
  await agents.removeLeftovers();
  expect(removed().slice(1)).toEqual(['727535b6', '727535b6']);
});

test('when the text does not reach the agent, its old answer still counts', async () => {
  const { agents, says } = claude({ '--resume': { ok: false, err: 'Something else' }, agents: [row({ status: 'idle' })] });
  says(asked('go'), said('No result'));
  await expect(agents.tellAgent(agent, 'again')).rejects.toThrow('Something else');
  expect(await agents.readAnswer(agent)).toBe('No result');
});

test('an agent can be stopped twice', async () => {
  const { agents, calls } = claude({ rm: 'removed 28220f2a', agents: [row({ status: 'busy' })] });
  await agents.stopAgent(agent);
  expect(calls).toEqual([{ args: ['rm', agent.id], folder: undefined }]);
  // You can go on with its conversation in a chat of your own, and then it has the same id.
  await agents.stopAgent(agent);
  expect(calls).toHaveLength(1);

  const { agents: others, started } = claude({ rm: { ok: false, err: "No session matching '28220f2a'" }, agents: [] });
  await others.stopAgent(agent);
  expect(started.all()).toEqual([]);
  await expect(claude({ rm: { ok: false, err: 'Something else' }, agents: [row({ status: 'busy' })] }).agents.stopAgent(agent)).rejects.toThrow(HostError);
});

test('an agent gets nothing from the terminal or the chat that lgtm was started from', () => {
  const env = { PATH: 'C:/bin', CLAUDE_CODE_GIT_BASH_PATH: 'C:/bash.exe', ORCA_PANE_KEY: 'p', Orca_Tab_Id: 't', CLAUDECODE: '1', CLAUDE_PID: '7', CLAUDE_CODE_SESSION_ID: 's', CLAUDE_CODE_MESSAGING_TOKEN: 'x', CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS: '1', CLAUDE_CODE_FORCE_TERMINAL_IMAGES: '1' };
  expect(agentEnvironment({ ...env, CLAUDE_CONFIG_DIR: 'C:\\Users\\me\\AppData\\Roaming\\orca\\claude-profiles\\1\\home' })).toEqual({ PATH: 'C:/bin', CLAUDE_CODE_GIT_BASH_PATH: 'C:/bash.exe' });
  expect(agentEnvironment({ CLAUDE_CONFIG_DIR: 'D:/claude' })).toEqual({ CLAUDE_CONFIG_DIR: 'D:/claude' });
});

const newFolder = () => mkdtempSync(join(tmpdir(), 'lgtm-path-'));
function put(...parts: string[]): string {
  const file = join(...parts);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '');
  return file;
}

test('on Windows lgtm also finds the Claude that npm installed, without its claude.cmd', () => {
  const [empty, npm, native] = [newFolder(), newFolder(), newFolder()];
  put(npm, 'claude.cmd');
  const path = ['', empty, npm, native].join(delimiter);
  expect(claudeProgram(path, 'win32')).toBe('claude');
  const installed = put(native, 'claude.exe');
  expect(claudeProgram(path, 'win32')).toBe(installed);
  const real = put(npm, 'node_modules/@anthropic-ai/claude-code/bin/claude.exe');
  expect(claudeProgram(path, 'win32')).toBe(real);
  expect(claudeProgram(path, 'linux')).toBe('claude');
});

afterEach(() => vi.unstubAllEnvs());

test('without a Claude that lgtm can start it says what to install, and a folder that is gone is another fault', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(AGENT_SCHEMA);
  const agents = claudeAgents({ started: createAgentStore(db), inUse: () => [] });
  vi.stubEnv('PATH', newFolder());
  await expect(agents.look(agent)).rejects.toThrow('lgtm found no Claude Code that it can start');
  await expect(agents.startAgent({ ...START, folder: 'C:/no/such/folder' })).rejects.toThrow('The folder C:/no/such/folder is gone');
});

test('the model is the one behind the last message of the agent itself', async () => {
  const by = (model: string, more = {}) => JSON.stringify({ type: 'assistant', message: { id: 'm', model, content: [{ type: 'text', text: 'x' }] }, ...more });
  expect(modelIn([by('claude-opus-5-6'), by('claude-haiku-5-5', { isSidechain: true }), by('<synthetic>'), 'cut off', JSON.stringify(asked('go on'))])).toBe('claude-opus-5-6');
  expect(modelIn([JSON.stringify(asked('go on'))])).toBeNull();
  const { agents, says } = claude({ '--resume': started(), agents: [row()] });
  expect(await agents.readModel(agent)).toBeNull();
  says(JSON.parse(by('claude-opus-5-6')));
  await agents.tellAgent(agent, 'again');
  expect([await agents.readModel(agent), await agents.readAnswer(agent)]).toEqual(['claude-opus-5-6', null]);
});
