import { quick, withMerge } from '../src/core/loop.ts';
import { READY_MADE } from '../src/core/ready-made.ts';
import type { TaskEvent } from '../src/core/task.ts';
import { label, walk } from '../src/core/walk.ts';
import { readTeam } from '../src/store/files.ts';

// Give a data folder and a team name to see the paths of your own loop.
const [home, name] = process.argv.slice(2);
const build = READY_MADE.build!;
const loops = home && name
  ? { [`Custom, team ${name}`]: readTeam(home, name) }
  : { 'Quick, team build': withMerge(quick(build)), 'Standard, team build': withMerge(build), 'Quick, with a pull request': withMerge(quick(build), { kind: 'pull-request', then: 'checks', how: 'merge' }) };

const words: Partial<Record<TaskEvent['kind'], string>> = {
  'let-in': 'leaves the queue',
  sorted: 'you change the order',
  started: 'starts',
  passed: 'passes',
  failed: 'fails',
  remarked: 'passes, but would fix something first',
  'went-on': 'you go on without fixing it',
  broke: 'is stopped by a program',
  misnamed: 'misses a named test',
  'limit-hit': 'hits the usage limit',
  'over-limit': 'is over its limit of tokens',
  'limit-set': 'you raise or remove the limit',
  'limit-lifted': 'the limit in Settings changes',
  'one-more-step': 'you let one more step run',
  approved: 'you approve',
  'changes-requested': 'you ask for changes',
  'sent-away': 'goes to origin',
  looked: 'lgtm looks at origin',
  overtaken: 'main at origin moved',
  closed: 'somebody closes the pull request',
  retried: 'you ask for another try',
  abandoned: 'you abandon it',
};

for (const [title, loop] of Object.entries(loops)) {
  // The walk also tries what changes nothing, such as a late answer.
  const moves = walk(loop, { plans: [], commits: [{ commit: 'c', found: [] }] }).filter(({ from, to }) => to !== from);
  console.log(`\n${title}: ${moves.length} moves\n`);
  for (const { from, event, to } of moves) {
    console.log(`  ${label(from).padEnd(64)} ${(words[event.kind] ?? event.kind).padEnd(38)} ${label(to)}`);
  }
}
