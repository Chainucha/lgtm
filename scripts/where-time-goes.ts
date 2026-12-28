import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { HOME } from '../src/config.ts';
import { claudeFolder } from '../src/host/roles.ts';

/**
 * Says what the time inside the steps of ended tasks went to, from the history and the transcripts of the chats that did the work:
 * `node scripts/where-time-goes.ts 11 12 --chats ba138213,cf7445f7`. A chat is named by the start of its id, and its helpers count with it.
 * What several commands did at once counts one time, browser checks before tests. A command in the background counts until its first answer,
 * and the last line says how much that leaves out. Name every chat, because the time of a missing one counts as the agent's own.
 */
const { positionals, values } = parseArgs({ allowPositionals: true, options: { chats: { type: 'string', default: '' } } });
const tasks = positionals.map(Number);
const chats = values.chats.split(',').filter(Boolean);
if (!tasks.length || !tasks.every(Number.isInteger) || !chats.length) {
  console.error('Say the tasks and the chats: node scripts/where-time-goes.ts 11 12 --chats ba138213,cf7445f7');
  process.exit(1);
}

type Kind = 'browser' | 'tests' | 'other';
type Command = { from: number; to: number; kind: Kind };
/** `given` says when the chat got the text of a step, by the words that name it. */
type Chat = { given: { step: string; at: number }[]; commands: Command[]; background: Command[] };
type Work = { task: number; step: string; name: string; from: number; to: number };

const BROWSER = /check-ui|scripts\/demo|playwright|openDemo|browser\.mjs|shots\.mjs|npm run demo|\bdemo\b.*\.mjs/;
const TESTS = /vitest|npm (run )?test|npm run typecheck|tsc\b/;
const kindOf = (command: string): Kind => (BROWSER.test(command) ? 'browser' : TESTS.test(command) ? 'tests' : 'other');
/** The steps in which an agent works. lgtm does the others itself, or you do. */
const BY_AGENTS = ['plan', 'do', 'review'];
const TICK_MS = 1_000;

function workIn(db: DatabaseSync, task: number): Work[] {
  const all: Work[] = [];
  let begun: { step: string; at: number; what: string } | null = null;
  for (const line of db.prepare('SELECT at, step, what FROM history WHERE task_id = ? ORDER BY at, id').all(task) as { at: number; step: string; what: string }[]) {
    if (line.what.includes(' started, done by')) begun = line;
    else if (begun?.step === line.step && / (passed|failed)/.test(line.what)) {
      all.push({ task, step: line.step, name: begun.what.split(' started, done by')[0]!, from: begun.at, to: line.at });
      begun = null;
    }
  }
  return all;
}

type Part = { type: string; id?: string; tool_use_id?: string; name?: string; input?: { command?: string; run_in_background?: boolean } };

/** Every command of a chat, from the moment it was asked for until its answer. */
function readChat(transcript: string): Chat {
  const asked = new Map<string, { from: number; command: string }>();
  const later = new Map<string, Command>();
  const all: Command[] = [];
  const given: Chat['given'] = [];
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    let entry: { timestamp?: string; message?: { content?: Part[] | string } };
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    // Some lines only repeat an earlier one, and have no time.
    const at = Date.parse(entry.timestamp ?? '');
    if (Number.isNaN(at)) continue;
    // The worker of a step gets a text that begins with the task and the step.
    for (const [, task, step] of line.matchAll(/lgtm task (\d+): (?:(?!\\n).){0,300}\\nStep: ([^.]+)\./g)) given.push({ step: `${task} ${step}`, at });
    // A command in the background ends with a notice of its own.
    const ended = later.get(/<tool-use-id>([^<]+)<\/tool-use-id>/.exec(line)?.[1] ?? '');
    if (ended) ended.to = Math.max(ended.to, at);
    const parts = Array.isArray(entry.message?.content) ? entry.message.content : [];
    for (const part of parts) {
      if (part.type === 'tool_use' && part.name !== 'Agent' && part.input?.command) asked.set(part.id!, { from: at, command: part.input.command });
      if (part.type === 'tool_use' && part.input?.run_in_background && part.input.command) later.set(part.id!, { from: at, to: at, kind: kindOf(part.input.command) });
      const use = part.type === 'tool_result' ? asked.get(part.tool_use_id!) : undefined;
      if (use) all.push({ from: use.from, to: at, kind: kindOf(use.command) });
    }
  }
  return { given, commands: all, background: [...later.values()] };
}

const transcripts = readdirSync(join(claudeFolder(), 'projects'), { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile() && file.name.endsWith('.jsonl'))
  .map((file) => join(file.parentPath, file.name))
  .filter((file) => chats.some((chat) => file.includes(chat)));
const read = transcripts.map(readChat);
const commands = read.flatMap((chat) => chat.commands).filter(({ kind }) => kind !== 'other');
const background = read.flatMap((chat) => chat.background).filter(({ kind }) => kind !== 'other');
const isNamed = ({ task, name, from, to }: Work) => read.some(({ given }) => given.some(({ step, at }) => step === `${task} ${name}` && at >= from && at <= to));

const db = new DatabaseSync(join(HOME, 'lgtm.db'), { readOnly: true });
const total = { browser: 0, tests: 0, agents: 0, lgtm: 0 };
const minutes = (ms: number) => (ms / 60_000).toFixed(1).padStart(6);
console.log(`${transcripts.length} transcripts. All times in minutes.\ntask step      all  browser   tests  agents    lgtm`);
const work = tasks.flatMap((task) => workIn(db, task));
for (const { task, step, from, to } of work) {
  const spent = { browser: 0, tests: 0, agents: 0, lgtm: 0 };
  if (!BY_AGENTS.includes(step)) spent.lgtm = to - from;
  else {
    const near = commands.filter((command) => command.from < to && command.to > from);
    for (let at = from; at < to; at += TICK_MS) {
      const running = near.filter((command) => command.from <= at && at < command.to);
      spent[running.some(({ kind }) => kind === 'browser') ? 'browser' : running.length ? 'tests' : 'agents'] += TICK_MS;
    }
  }
  for (const kind of Object.keys(total) as (keyof typeof total)[]) total[kind] += spent[kind];
  console.log(`${String(task).padEnd(4)} ${step.padEnd(8)}${minutes(to - from)}  ${minutes(spent.browser)}  ${minutes(spent.tests)}  ${minutes(spent.agents)}  ${minutes(spent.lgtm)}`);
}
console.log(`${'all'.padEnd(13)}${minutes(Object.values(total).reduce((sum, one) => sum + one))}  ${minutes(total.browser)}  ${minutes(total.tests)}  ${minutes(total.agents)}  ${minutes(total.lgtm)}`);
const agentSteps = work.filter(({ step }) => BY_AGENTS.includes(step));
const unnamed = [...new Set(agentSteps.filter((one) => !isNamed(one)).map(({ task, name, from }) => `${name} of task ${task}, begun ${new Date(from).toLocaleString('sv').slice(0, 16)}`))];
if (unnamed.length) console.log(`\nNo named chat got this work, so its checks count as the agent's own time here:\n${unnamed.join('\n')}`);
const hidden = background.filter((command) => agentSteps.some(({ from, to }) => command.from >= from && command.from < to));
if (hidden.length) console.log(`\n${hidden.length} checks ran in the background, together ${minutes(hidden.reduce((sum, { from, to }) => sum + to - from, 0)).trim()} minutes, also demos that were left on. The table does not have that time as checks.`);
db.close();
