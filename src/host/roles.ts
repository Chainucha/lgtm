import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseDocument } from 'yaml';
import { isAgent } from '../core/loop.ts';

/** An agent that a step can name in `who`. */
export type Role = {
  name: string;
  description: string;
  canRunCommands: boolean;
  /** The one that its file names. Left out when the file names none, or when two projects have it with different ones. */
  model?: string;
  where: 'user' | 'project' | 'built-in';
  /** The ids of the only projects that have this agent. Left out when it starts in every project. */
  projects?: string[];
};

/** A word that stays one word in the command that starts an agent. */
export const fitsCommand = (word: string) => /^[\w.-]*$/.test(word);
const canStart = (name: string) => fitsCommand(name) && /^\w/.test(name) && isAgent({ who: name });

const BUILT_IN: Role[] = [
  { name: 'general-purpose', description: 'Does any task. It has every tool.', canRunCommands: true, where: 'built-in' },
  { name: 'Explore', description: 'Searches a project and answers questions about it. It has no tools to edit files.', canRunCommands: true, where: 'built-in' },
  { name: 'Plan', description: 'Makes a plan for a change. It has no tools to edit files.', canRunCommands: true, where: 'built-in' },
];

/** The config folder you chose yourself. Orca gives its terminals one of its own, and an agent there would be on a list that you don't see. */
export const ownConfigFolder = (env: NodeJS.ProcessEnv = process.env) => (/[\\/]orca[\\/]claude-profiles[\\/]/i.test(env.CLAUDE_CONFIG_DIR ?? '') ? undefined : env.CLAUDE_CONFIG_DIR || undefined);
/** Where Claude keeps the files of the agents that lgtm starts, and looks up their roles. */
export const claudeFolder = (env: NodeJS.ProcessEnv = process.env, home = homedir()) => ownConfigFolder(env) ?? join(home, '.claude');

function readFront(text: string): Record<string, unknown> {
  const front = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
  if (front === undefined) return {};
  const doc = parseDocument(front);
  if (!doc.errors.length) return doc.toJS() ?? {};
  // Claude also accepts broken YAML, such as "description: Use this: it works", and then reads line by line.
  return Object.fromEntries([...front.matchAll(/^([\w-]+):[ \t]*(.*?)\r?$/gm)].map(([, key, value]) => [key, value!.replace(/^(["'])(.*)\1$/, '$2')]));
}

const names = (tools: unknown, wanted: RegExp) => [tools].flat().some((tool) => typeof tool === 'string' && wanted.test(tool));

function readAgent(file: string): Pick<Role, 'name' | 'description' | 'canRunCommands' | 'model'> | null {
  try {
    const front = readFront(readFileSync(file, 'utf8'));
    const { name, description, model } = front;
    if (typeof name !== 'string' || typeof description !== 'string' || !description || !canStart(name)) return null;
    const allowed = !('tools' in front) || names(front.tools, /(^|[\s,])Bash\b|^\*$/);
    // "inherit" is the word for no model of its own.
    const own = typeof model === 'string' && model.trim() && model.trim() !== 'inherit' ? { model: model.trim() } : {};
    return { name, description: description.trim(), canRunCommands: allowed && !names(front.disallowedTools, /(^|[\s,])Bash($|[\s,])/), ...own };
  } catch {
    return null;
  }
}

function readAgents(claude: string) {
  let files: string[];
  try {
    files = readdirSync(join(claude, 'agents'), { recursive: true, encoding: 'utf8' });
  } catch {
    return [];
  }
  const found = files.filter((file) => file.endsWith('.md')).sort().flatMap((file) => readAgent(join(claude, 'agents', file)) ?? []);
  // Claude takes the last file when two have the same name.
  return [...new Map(found.map((agent) => [agent.name, agent])).values()];
}

/** The model in the file that Claude takes for this agent when it starts in this folder, or null when that names none. */
export const modelInFile = (name: string, { user, folder }: { user: string; folder: string }): string | null =>
  [join(folder, '.claude'), user].flatMap(readAgents).find((agent) => agent.name === name)?.model ?? null;

/** Whether you or the project have a file for this agent. Claude would not start without one. */
export const hasFile = (name: string, { user, folder }: { user: string; folder: string }): boolean =>
  [join(folder, '.claude'), user].flatMap(readAgents).some((agent) => agent.name === name);

/** Claude looks for an agent in the project first, then in your folder, then in its own list. */
export function readRoles({ user, projects }: { user: string; projects: Record<string, string> }): Role[] {
  const everywhere = new Map(BUILT_IN.map((role) => [role.name, role]));
  for (const agent of readAgents(user)) everywhere.set(agent.name, { ...agent, where: 'user' });

  const inProjects = new Map<string, Role>();
  for (const [id, folder] of Object.entries(projects)) {
    for (const agent of readAgents(join(folder, '.claude'))) {
      const known = inProjects.get(agent.name);
      const { model, ...first } = known ?? agent;
      inProjects.set(agent.name, {
        ...first,
        ...(model !== undefined && model === agent.model && { model }),
        canRunCommands: agent.canRunCommands && (known?.canRunCommands ?? true),
        where: 'project',
        ...(!everywhere.has(agent.name) && { projects: [...(known?.projects ?? []), id] }),
      });
    }
  }
  const rest = [...everywhere.values()].filter(({ name }) => !inProjects.has(name));
  return [...rest.filter(({ where }) => where === 'user'), ...inProjects.values(), ...rest.filter(({ where }) => where === 'built-in')];
}
