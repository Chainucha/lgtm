import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { quoted } from './outside.ts';

const MARK = 'lgtm made this file';

/**
 * A script that Windows runs at the sign-in without a window of its own. It is JScript, because VBScript is on its way out of Windows.
 * "ShellExecute" takes the program and its arguments as they are. "Run" would replace a %NAME% in a path.
 */
export function signInScript([program, ...args]: string[]): string {
  // Only signs that mean nothing in the file itself, so no name of a folder can change it or break its encoding.
  const text = (value: string) => JSON.stringify(value).replace(/[^ -~]|[<>&]/g, (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `<job>
<!-- ${MARK}. It starts lgtm when you sign in. To take it away: npm run setup -- --not-with-computer -->
<script language="JScript">
new ActiveXObject("Shell.Application").ShellExecute(${text(program!)}, ${text(args.map(quoted).join(' '))}, "", "open", 0);
</script>
</job>
`.replaceAll('\n', '\r\n');
}

/** Puts the file into the folder of programs that start with the computer, or takes it away with a null. Says what it did, and touches no file that is not its own. */
export function startAtSignIn(folder: string, script: string | null): { ok: boolean; text: string } {
  const file = join(folder, 'lgtm.wsf');
  if (!existsSync(folder)) return { ok: false, text: `There is no folder ${folder}, so nothing was changed there.` };
  try {
    const before = existsSync(file) ? readFileSync(file, 'utf8') : null;
    if (before !== null && !before.includes(MARK)) return { ok: false, text: `${file} is not from lgtm, so it stays as it is. Move it away and run this again.` };
    if (script === null) {
      if (before === null) return { ok: true, text: 'lgtm does not start with the computer.' };
      rmSync(file);
      return { ok: true, text: `lgtm no longer starts with the computer. Deleted ${file}` };
    }
    if (before === script) return { ok: true, text: `lgtm starts with the computer already, from ${file}` };
    writeFileSync(file, script);
    return { ok: true, text: `lgtm starts when you sign in to Windows now. Wrote ${file}:\n${script.replaceAll('\r\n', '\n').trimEnd()}` };
  } catch (error) {
    return { ok: false, text: `${file} could not be changed (${(error as NodeJS.ErrnoException).code}). Look whether it is read-only or open in another program, and then run this again.` };
  }
}
