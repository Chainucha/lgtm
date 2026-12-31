import { isDeepStrictEqual } from 'node:util';
import type { Problem, Team } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { NotAllowed } from '../core/task.ts';
import { readRoles, type Role } from '../host/roles.ts';
import type { Project, Settings } from '../store/files.ts';
import { isReadyMade, readTeamFiles, removeTeam, resetTeam, saveTeam, type TeamFile } from '../store/teams.ts';

export type { Problem, Role, Team };

export type TeamLine = TeamFile & {
  /** `standard` while a ready-made team is still as lgtm made it. */
  mode: 'standard' | 'custom';
  readyMade: boolean;
  /** The ids of the projects that work with this team. */
  usedBy: string[];
};
/** What GET /api/teams gives. */
export type TeamsAnswer = { teams: TeamLine[]; roles: Role[]; /** The models under General, from the cheapest to the strongest. */ models: string[] };
/** What PUT /api/teams/:id takes. `version` is null for a new team. */
export type TeamToSave = { version: string | null; team: Team };
/** What a save with broken rules answers, with status 400. Any other refusal is plain text. */
export type TeamProblems = { problems: Problem[] };

type Options = { home: string; projects: () => Record<string, Project>; general: () => Settings; claude: string };
export type Teams = ReturnType<typeof createTeams>;

export function createTeams({ home, projects, general, claude }: Options) {
  const isGeneral = (id: string) => general().team === id;
  const usersOf = (id: string, all = projects()) => Object.entries(all).flatMap(([project, { team }]) => (team === id ? [project] : []));

  function lines(): TeamLine[] {
    const all = projects();
    return readTeamFiles(home).map((file) => {
      const readyMade = isReadyMade(file.id);
      const mode = readyMade && isDeepStrictEqual(file.team, READY_MADE[file.id]) ? 'standard' : 'custom';
      return { ...file, mode, readyMade, usedBy: [...(isGeneral(file.id) ? ['General in Settings'] : []), ...usersOf(file.id, all)] };
    });
  }
  const line = (id: string) => lines().find((team) => team.id === id)!;

  return {
    list(): TeamsAnswer {
      const folders = Object.fromEntries(Object.entries(projects()).map(([id, { folder }]) => [id, folder]));
      return { teams: lines(), roles: readRoles({ user: claude, projects: folders }), models: general().models };
    },

    save(id: string, version: string | null, team: unknown): TeamLine {
      saveTeam(home, id, version, team);
      return line(id);
    },

    reset(id: string, version: string | null): TeamLine {
      resetTeam(home, id, version);
      return line(id);
    },

    remove(id: string): void {
      if (isGeneral(id) && !isReadyMade(id)) throw new NotAllowed('Every project without a team of its own gets this one. Choose another one under General in Settings first');
      const users = usersOf(id);
      if (users.length && !isReadyMade(id)) throw new NotAllowed(`This team is used by ${users.join(', ')}. Give each of them another team first`);
      removeTeam(home, id);
    },
  };
}
