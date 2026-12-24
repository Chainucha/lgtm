import { quick } from '../src/core/loop.ts';
import { READY_MADE } from '../src/core/ready-made.ts';
import type { TaskEvent } from '../src/core/task.ts';
import { label, walk } from '../src/core/walk.ts';
import { readTeam } from '../src/store/files.ts';

// Give a data folder and a team name to see the paths of your own loop.
const [home, name] = process.argv.slice(2);
const build = READY_MADE.build!;
const loops = home && name
  ? { [`Custom, team ${name}`]: readTeam(home, name) }
  : { 'Quick, team build': quick(build), 'Standard, team build': build };

const words: Record<TaskEvent['kind'], string> = {
  started: 'starts',
  passed: 'passes',
  failed: 'fails',
  'limit-hit': 'hits the usage limit',
  'parts-set': 'gets its parts',
  approved: 'you approve',
  'changes-requested': 'you ask for changes',
  retried: 'you ask for another try',
  abandoned: 'you abandon it',
};

for (const [title, loop] of Object.entries(loops)) {
  const moves = walk(loop);
  console.log(`\n${title}: ${moves.length} moves\n`);
  for (const { from, event, to } of moves) {
    console.log(`  ${label(from).padEnd(42)} ${words[event.kind].padEnd(24)} ${label(to)}`);
  }
}
