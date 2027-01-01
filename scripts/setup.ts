import { execFileSync, execSync } from 'node:child_process';
import { accessSync, chmodSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { withLgtm } from '../src/cli/claude-settings.ts';
import { hiddenStart } from '../src/cli/restart.ts';
import { signInScript, startAtSignIn } from '../src/cli/sign-in.ts';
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

const wantsStart = process.argv.includes('--with-computer');
const wantsNoStart = process.argv.includes('--not-with-computer');
if (wantsStart && wantsNoStart) stop('Choose one of --with-computer and --not-with-computer.');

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
const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

/** `before` is the file as it is, or null when there is none. */
function settingsIn(file: string): { before: Buffer | null; text: string } {
  // A link to a file that is gone is an error, and not a computer without settings.
  if (!lstatSync(file, { throwIfNoEntry: false })) return { before: null, text: '{}' };
  const before = readFileSync(file);
  const text = before.toString('utf8').replace(/^\uFEFF/, '');
  if (!text.trim()) throw new Error('it is empty, so your settings may be lost. Put them back from a copy, or delete the file if you had none. Then run this again');
  return { before, text };
}

/** Puts the new text in the place of the old one in one move, because an open Claude can read the file at any moment. Each try begins with reading, because you can save a setting meanwhile. `notes` is what you should know about it. */
function changeSettings(file: string): { text: string; changes: string[]; notes: string[] } {
  const { before, text: old } = settingsIn(file);
  const { text, changes } = withLgtm(old);
  if (!changes.length) return { text, changes, notes: [] };
  // The file that a link stands for, so the link stays.
  const target = before ? realpathSync(file) : file;
  const { mode, nlink } = before ? statSync(target) : { mode: 0o666, nlink: 1 };
  const backup = `${target}.before-lgtm`;
  // Another setup can run at the same moment.
  const next = `${target}.lgtm-new-${process.pid}`;
  if (before) {
    accessSync(target, constants.W_OK);
    // What was read, because the file can be a newer one by now.
    writeFileSync(backup, before, { mode });
    chmodSync(backup, mode);
  }
  try {
    writeFileSync(next, text, { mode, flush: true });
    // Writing takes a moment, and you can save a setting in it. Then the next try begins with that one.
    if (before ? !readFileSync(target).equals(before) : existsSync(target)) throw new Error('something else kept changing it. Close your chats and run this again');
    renameSync(next, target);
  } finally {
    rmSync(next, { force: true });
  }
  return {
    text,
    changes,
    notes: [
      ...(before ? [`The settings from before are in ${backup}`] : []),
      ...(nlink > 1 ? ['The file had another name too (a hard link). That one still has the settings from before.'] : []),
    ],
  };
}

/** Windows refuses to change a file while another program has it open. */
async function patiently<T>(change: () => T): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return change();
    } catch (error) {
      if (tries === 20) throw error;
      await sleep(100);
    }
  }
}

const folders = configFolders();
// All of them are read first, so a broken file stops the setup before it changes anything.
for (const folder of folders) {
  const settings = join(folder, 'settings.json');
  try {
    withLgtm(settingsIn(settings).text);
  } catch (error) {
    stop(`lgtm can't read ${settings}: ${(error as Error).message}.`);
  }
}

// First, because a chat that hears a message runs this command.
if (!process.argv.includes('--no-link')) {
  try {
    execSync('npm link --no-audit --no-fund', { cwd: root, stdio: 'ignore' });
  } catch {
    stop(`The lgtm command could not be added. Run "npm link" in ${root} to see why, and then this again.`);
  }
  console.log('Added the lgtm command to new terminals.');
}

console.log('Claude keeps its settings in each of these folders:');
const failed: string[] = [];
for (const folder of folders) {
  const settings = join(folder, 'settings.json');
  const own = join(folder, 'skills/lgtm/SKILL.md');
  try {
    // Compared at this moment, because several folders can share their skills.
    const isNew = read(own) !== read(skill);
    if (isNew) {
      mkdirSync(join(folder, 'skills/lgtm'), { recursive: true });
      await patiently(() => copyFileSync(skill, own));
    }
    const { text, changes, notes } = await patiently(() => changeSettings(settings));
    const all = [...(isNew ? ['added the newest /lgtm'] : []), ...changes];
    console.log(`  ${folder}: ${all.join(', ') || 'nothing to change'}`);
    for (const note of notes) console.log(`    ${note}`);
    if (JSON.parse(text).disableAllHooks === true) console.log('    Its setting disableAllHooks is on, so lgtm can\'t wake a chat there.');
  } catch (error) {
    failed.push(folder);
    console.log(`  ${folder}: not done. ${(error as Error).message}`);
  }
}
console.log('Close your chats and open them again, so that they get the hooks.');
console.log('To undo: remove the rules Bash(lgtm:*) and PowerShell(lgtm:*) and each hook with "lgtm listen" in it from those settings, delete skills/lgtm there, and run "npm unlink -g lgtm". If lgtm starts with the computer, run this with --not-with-computer first.');
if (wantsStart || wantsNoStart) {
  const { LGTM_HOME, LGTM_PORT, APPDATA } = process.env;
  const { ok, text } = process.platform === 'win32' && APPDATA
    ? startAtSignIn(join(APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup'), wantsStart ? signInScript(hiddenStart({ LGTM_HOME, LGTM_PORT })) : null)
    : { ok: false, text: 'Starting lgtm with the computer works on Windows only for now, so nothing was changed for it.' };
  console.log(text);
  if (!ok) process.exitCode = 1;
}
if (failed.length) {
  console.error(`lgtm could not set up ${failed.join(' and ')}. The reason stands above. Run this again when it is solved.`);
  process.exitCode = 1;
}
