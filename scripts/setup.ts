import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { RULES, withRules } from '../src/cli/claude-settings.ts';

const root = join(import.meta.dirname, '..');
const claude = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
const settings = join(claude, 'settings.json');
const skill = join(claude, 'skills', 'lgtm');

// Read the settings first, so a broken file stops the setup before it changes anything.
const before = existsSync(settings) ? readFileSync(settings, 'utf8') : '{}';
const after = withRules(before);

mkdirSync(claude, { recursive: true });
cpSync(join(root, 'skill/lgtm'), skill, { recursive: true });
console.log(`Added /lgtm to Claude: ${skill}`);

if (after !== before) writeFileSync(settings, after);
console.log(`Claude no longer asks before these commands, set in ${settings}:`);
for (const rule of RULES) console.log(`  ${rule}`);

if (!process.argv.includes('--no-link')) {
  execSync('npm link --no-audit --no-fund', { cwd: root, stdio: 'ignore' });
  console.log('Added the lgtm command to new terminals.');
}
console.log('To undo: delete that folder, remove those rules, and run "npm unlink -g lgtm".');
