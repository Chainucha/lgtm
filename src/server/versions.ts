import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MOST = 10;

function read(file: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

/** The versions of the packages of this folder that a text names, such as "zod 4.6.7". Only what is easy to read: its package.json and what is installed beside it. */
export function versionsIn(folder: string, text: string): string[] {
  const { dependencies, devDependencies } = read(join(folder, 'package.json'));
  const declared = Object.entries({ ...(devDependencies as object), ...(dependencies as object) });
  // "react" is not named by "react-dom" or "my.react".
  const isNamed = (name: string) => new RegExp(`(?<![\\w@.-])${RegExp.escape(name)}(?![\\w-])`).test(text.replaceAll('\\', '/'));
  return declared.filter(([name]) => isNamed(name)).slice(0, MOST).map(([name, range]) => {
    const { version } = read(join(folder, 'node_modules', name, 'package.json'));
    return typeof version === 'string' ? `${name} ${version}` : `${name}, ${String(range)} in package.json`;
  });
}
