import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { HOME } from '../src/config.ts';
import { claudeFolder } from '../src/host/roles.ts';

/**
 * Says what the time inside the steps of ended tasks went to, from the history and the transcripts of the chats that did the work:
 * `node scripts/where-time-goes.ts 11 12 --chats ba138213,cf7445f7`. A chat is named by the start of its id, and its helpers count with it.
 * What several commands did at once counts one time, browser checks before tests.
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
type Work = { task: number; step: string; from: number; to: number };

const BROWSER = /check-ui|scripts\/demo|playwright|openDemo|browser\.mjs|shots\.mjs|npm run demo|\bdemo\b.*\.mjs/;
const TESTS = /vitest|npm (run )?test|npm run typecheck|tsc\b/;
const kindOf = (command: string): Kind => (BROWSER.test(command) ? 'browser' : TESTS.test(command) ? 'tests' : 'other');
/** The steps in which an agent works. lgtm does the others itself, or you do. */
const BY_AGENTS = ['plan', 'do', 'review'];
const TICK_MS = 1_000;

function workIn(db: DatabaseSync, task: number): Work[] {
  const all: Work[] = [];
  let begun: { step: string; at: number } | null = null;
  for (const line of db.prepare('SELECT at, step, what FROM history WHERE task_id = ? ORDER BY at, id').all(task) as { at: number; step: string; what: string }[]) {
    if (line.what.includes(' started, done by')) begun = line;
    else if (begun?.step === line.step && / (passed|failed)/.test(line.what)) {
      all.push({ task, step: line.step, from: begun.at, to: line.at });
      begun = null;
    }
  }
  return all;
}

type Part = { type: string; id?: string; tool_use_id?: string; name?: string; input?: { command?: string } };

/** Every command of a chat, from the moment it was asked for until its answer. */
function commandsIn(transcript: string): Command[] {
  const asked = new Map<string, { from: number; command: string }>();
  const all: Command[] = [];
  for (const line of readFileSync(transcript, 'utf8').split('\n')) {
    let entry: { timestamp?: string; message?: { content?: Part[] | string } };
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const at = Date.parse(entry.timestamp ?? '');
    const parts = Array.isArray(entry.message?.content) ? entry.message.content : [];
    for (const part of parts) {
      if (part.type === 'tool_use' && part.name !== 'Agent' && part.input?.command) asked.set(part.id!, { from: at, command: part.input.command });
      const use = part.type === 'tool_result' ? asked.get(part.tool_use_id!) : undefined;
      if (use) all.push({ from: use.from, to: at, kind: kindOf(use.command) });
    }
  }
  return all;
}

const transcripts = readdirSync(join(claudeFolder(), 'projects'), { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile() && file.name.endsWith('.jsonl'))
  .map((file) => join(file.parentPath, file.name))
  .filter((file) => chats.some((chat) => file.includes(chat)));
const commands = transcripts.flatMap(commandsIn).filter(({ kind }) => kind !== 'other');

const db = new DatabaseSync(join(HOME, 'lgtm.db'), { readOnly: true });
const total = { browser: 0, tests: 0, agents: 0, lgtm: 0 };
const minutes = (ms: number) => (ms / 60_000).toFixed(1).padStart(6);
console.log(`${transcripts.length} transcripts. All times in minutes.\ntask step      all  browser   tests  agents    lgtm`);
for (const { task, step, from, to } of tasks.flatMap((task) => workIn(db, task))) {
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
db.close();
