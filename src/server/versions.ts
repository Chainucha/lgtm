import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MOST = 10;
const REGISTRY = 'https://registry.npmjs.org/';
const PLAIN_VERSION = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;

type Locked = { version?: unknown; resolved?: unknown; link?: unknown };

function read(file: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

const nameIn = (place: string) => place.slice(place.lastIndexOf('node_modules/') + 'node_modules/'.length);
const isScoped = (name: string) => name.startsWith('@');
/** An alias has the name of another package in its address, so it does not count. */
const isFromRegistry = (name: string, { version, resolved }: Locked) =>
  typeof version === 'string' && PLAIN_VERSION.test(version) && typeof resolved === 'string' && resolved.startsWith(`${REGISTRY}${name}/-/`);
const isElsewhere = ({ resolved }: Locked) => typeof resolved === 'string' && /^https?:/i.test(resolved) && !resolved.startsWith(REGISTRY);

/** What the researcher may hear about the packages of a project. `named` gives those that a text names, such as "zod 4.6.7". */
export type PublicPackages = { isPublic: (name: string) => boolean; named: (text: string) => string[]; project?: string };

/** The packages that the lock file of npm takes from the public registry. Nobody can say that of any other, so it stays unknown. */
export function publicPackages(folder: string): PublicPackages {
  const { name: project, dependencies, devDependencies } = read(join(folder, 'package.json'));
  const locked = Object.entries((read(join(folder, 'package-lock.json')).packages ?? {}) as Record<string, Locked>).filter(([place]) => place.includes('node_modules/'));
  const scope = typeof project === 'string' && isScoped(project) ? `${project.split('/')[0]}/` : null;
  const hasOther = locked.some(([, one]) => isElsewhere(one));
  const versions = new Map<string, string>();
  for (const [place, one] of locked) if (place === `node_modules/${nameIn(place)}`) versions.set(nameIn(place), String(one.version));
  const unknown = new Set(locked.filter(([place, one]) => !isFromRegistry(nameIn(place), one)).map(([place]) => nameIn(place)));
  const isPublic = (name: string) => versions.has(name) && !unknown.has(name) && !(isScoped(name) && hasOther) && !(scope && name.startsWith(scope));

  const declared = new Set(Object.keys({ ...(devDependencies as object), ...(dependencies as object) }));
  return {
    isPublic,
    named(text) {
      // "react" is not named by "react-dom" or "my.react". A package that the project does not ask for itself can have the name of any word, so only its folder names it.
      const isNamed = (name: string) => new RegExp(`${declared.has(name) ? '(?<![\\w@.-])' : 'node_modules/'}${RegExp.escape(name)}(?![\\w-])`).test(text);
      return [...versions].filter(([name]) => isPublic(name) && isNamed(name)).slice(0, MOST).map(([name, version]) => `${name} ${version}`);
    },
    ...(typeof project === 'string' && { project }),
  };
}
