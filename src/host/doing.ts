import { isInside } from '../folders/copy.ts';

/** Orca cuts what a tool gets, so half a secret can stand in it. Only words that can't hold one leave this file. */
const FILE_TOOLS: Record<string, string> = { Edit: 'Edits', MultiEdit: 'Edits', NotebookEdit: 'Edits', Write: 'Writes', Read: 'Reads' };
const OTHER_TOOLS: Record<string, string> = {
  Grep: 'Searches the code', Glob: 'Looks for files', LSP: 'Searches the code',
  WebSearch: 'Searches the web', WebFetch: 'Reads a web page',
  Task: 'Starts a helper', Agent: 'Starts a helper', SendMessage: 'Talks to a helper', TodoWrite: 'Writes its list', Skill: 'Reads a skill',
};
const SHELLS = ['Bash', 'PowerShell'];
/** Commands whose second word says what they do. Of all others you see only the name. */
const WITH_SECOND = new Set(['npm', 'npx', 'pnpm', 'yarn', 'bun', 'git', 'gh', 'node', 'docker', 'cargo', 'go', 'dotnet', 'lgtm', 'orca']);
const KNOWN = new Set([...WITH_SECOND, 'vitest', 'tsc', 'python', 'pytest', 'pip', 'uv', 'ls', 'cat', 'grep', 'rg', 'find', 'sed', 'awk', 'head', 'tail', 'curl', 'mkdir', 'cp', 'mv', 'rm', 'bash', 'sh', 'make', 'psql', 'sleep']);
const LONGEST_NAME = 40;

/** Parts that surely end where they seem to end. After any other one the next part may not be a command, but more of a value. */
const FOLDER = /^(cd|Set-Location)\s+("[^"$`]*[^"$`\\]"|'[^']*'|[^\s"'$`()<#]*[^\s"'$`()<#\\])$/;
const PLAIN = /^[\w\s=.:/,@%+-]*$/;

/** The first command that does something, without folders and settings before it. */
function commandOf(input: string): string[] {
  const parts = input.split(/&&|\|\||[;|\n]/).map((part) => part.trim()).filter(Boolean);
  const at = parts.findIndex((part) => !/^(cd|export|set|Set-Location|source|echo)\b/.test(part));
  if (at < 0 || !parts.slice(0, at).every((part) => FOLDER.test(part) || PLAIN.test(part))) return [];
  const first = parts[at]!;
  const words = first.split(/\s+/);
  while (/^\w+=/.test(words[0] ?? '')) {
    // With a quote or a backslash the value goes on in the next words, and nobody knows how far.
    if (/["'$`(\\]/.test(words[0]!)) return [];
    words.shift();
  }
  return words;
}

function runs(input: string): string {
  const [name = '', second = '', third = ''] = commandOf(input);
  if (!KNOWN.has(name)) return 'Runs a command';
  if (!WITH_SECOND.has(name) || !/^[a-z]{2,12}$/.test(second)) return `Runs ${name}`;
  const script = name === 'npm' && second === 'run' && /^[a-z]{2,12}$/.test(third) ? ` ${third}` : '';
  return `Runs ${name} ${second}${script}`;
}

/** Its own project, or the copies that lgtm makes beside it. The name of any other file can be private. */
const isOwn = (folder: string, path: string) => isInside(folder, path) || isInside(`${folder}.worktrees`, path);

/** What an agent in this folder does right now, in a few words. Empty when nothing safe can be said. */
export function doingOf(tool: string | null | undefined, input: string | null | undefined, folder: string): string {
  if (!tool) return '';
  if (SHELLS.includes(tool)) return runs(input ?? '');
  const verb = FILE_TOOLS[tool];
  if (!verb) return OTHER_TOOLS[tool] ?? '';
  // A path that was cut has no ending, or half of one, so the name must look whole.
  const path = (input ?? '').trim();
  const name = isOwn(folder, path) ? (/[\\/]([\w.-]+\.[a-z]{1,5})$/i.exec(path)?.[1] ?? '') : '';
  return name && name.length <= LONGEST_NAME && !name.startsWith('.env') ? `${verb} ${name}` : `${verb} a file`;
}
