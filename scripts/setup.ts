import { execFileSync, execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { withLgtm } from '../src/cli/claude-settings.ts';
import { claudeProgram } from '../src/host/agents.ts';
import { configFolders } from '../src/host/claude.ts';

/** The first Claude that goes on with a chat in the background under the same id. */
const OLDEST = '2.1.257';

const root = join(import.meta.dirname, '..');
const skill = join(root, 'skill/lgtm/SKILL.md');

function stop(why: string): never {
  console.error(`${why} Nothing was changed.`);
  process.exit(1);
}

/** Null when no Claude is there to ask. */
function claudeVersion(): string | null {
  // The tests have no Claude of their own.
  if (process.env.LGTM_CLAUDE_VERSION) return process.env.LGTM_CLAUDE_VERSION;
  try {
    return /\d+\.\d+\.\d+/.exec(execFileSync(claudeProgram(), ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 30_000 }))?.[0] ?? null;
  } catch {
    return null;
  }
}
const version = claudeVersion();
if (version && version.localeCompare(OLDEST, 'en', { numeric: true }) < 0) stop(`Claude Code is ${version}, and lgtm needs ${OLDEST} or newer. Run "claude update" and then this again.`);

mkdirSync(join(homedir(), '.claude'), { recursive: true });
const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').replace(/^\uFEFF/, '') : '');
// All of them are read first, so a broken file stops the setup before it changes anything.
const folders = configFolders().map((folder) => {
  const settings = join(folder, 'settings.json');
  try {
    return { folder, settings, ...withLgtm(read(settings).trim() || '{}') };
  } catch (error) {
    return stop(`lgtm can't read ${settings}: ${(error as Error).message}.`);
  }
});

console.log('Claude keeps its settings in each of these folders:');
for (const { folder, settings, text, changes } of folders) {
  const own = join(folder, 'skills/lgtm/SKILL.md');
  // Compared at this moment, because several folders can share their skills.
  const isNew = read(own) !== read(skill);
  if (isNew) {
    mkdirSync(join(folder, 'skills/lgtm'), { recursive: true });
    copyFileSync(skill, own);
  }
  if (changes.length) writeFileSync(settings, text);
  const all = [...(isNew ? ['added the newest /lgtm'] : []), ...changes];
  console.log(`  ${folder}: ${all.join(', ') || 'nothing to change'}`);
  if (JSON.parse(text).disableAllHooks === true) console.log('    Its setting disableAllHooks is on, so lgtm can\'t wake a chat there.');
}

if (!process.argv.includes('--no-link')) {
  execSync('npm link --no-audit --no-fund', { cwd: root, stdio: 'ignore' });
  console.log('Added the lgtm command to new terminals.');
}
console.log('Open your chats again, so that they get the hooks.');
console.log('To undo: remove the rules Bash(lgtm:*) and PowerShell(lgtm:*) and each hook "lgtm listen" from those settings, delete skills/lgtm there, and run "npm unlink -g lgtm".');
