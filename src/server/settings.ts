import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Problem } from '../core/loop.ts';
import { NotAllowed } from '../core/task.ts';
import { namedOnce, type ProjectFile, type Settings } from '../store/files.ts';
import { readGeneralFile, readProjectFile, readProjectFiles, saveGeneral, saveProject } from '../store/settings.ts';
import { readTeamFiles } from '../store/teams.ts';
import { WrongValues } from '../store/whole-file.ts';

export type { Problem, ProjectFile, Settings };

/** `version` names what the file says now, and a save must give it back. It is null while there is no settings.yaml yet. */
export type GeneralLine = { version: string | null } & ({ settings: Settings; problem: null } | { settings: null; problem: string });
export type ProjectLine = { id: string; version: string } & ({ project: ProjectFile; problem: null } | { project: null; problem: string });

/** The fields that the device asking can only look at. Both lists are empty on the computer that lgtm runs on. */
export type Locked = { general: (keyof Settings)[]; project: (keyof ProjectFile)[] };

/** What GET /api/settings gives. `inUse` is what lgtm works with now: the last good values while settings.yaml has a mistake. */
export type SettingsAnswer = { general: GeneralLine; inUse: Settings; projects: ProjectLine[]; teams: { id: string; name: string }[]; locked: Locked };
/** What PUT /api/settings/general takes. It answers a GeneralLine. */
export type GeneralToSave = { version: string | null; settings: Settings };
/** What PUT /api/settings/projects/:id takes. It answers a ProjectLine. The folder must stay as it is. */
export type ProjectToSave = { version: string; project: ProjectFile };
/** What a save with wrong values answers, with status 400. Any other refusal is plain text: 409 when the file changed meanwhile. */
export type SettingsProblems = { problems: Problem[] };

/** What another device can only look at. Everything else you can change from there too. */
const LOCKED_FAR: Locked = { general: [], project: ['risky'] };
const NOTHING: Locked = { general: [], project: [] };

/** An empty list says the same as no list. */
const said = (value: unknown) => (Array.isArray(value) && !value.length ? undefined : value);
function refuseLocked<T>(fields: (keyof T & string)[], before: T, after: T): void {
  const changed = fields.filter((field) => !isDeepStrictEqual(said(before[field]), said(after[field])));
  if (changed.length) throw new NotAllowed(`From another device you can only look at ${changed.join(' and ')}. Change it on the computer that lgtm runs on`);
}

export type SettingsFiles = ReturnType<typeof createSettings>;

/** `far` means that the request comes from another device. */
export function createSettings(home: string, inUse: () => Settings) {
  const lockedFor = (far: boolean) => (far ? LOCKED_FAR : NOTHING);
  const teams = () => readTeamFiles(home).map(({ id, team }) => ({ id, name: team?.name ?? id }));
  function needsTeam(team: string): void {
    if (!teams().some(({ id }) => id === team)) throw new WrongValues([{ path: ['team'], message: `there is no team "${team}"` }]);
  }

  return {
    read: (far: boolean): SettingsAnswer => ({ general: readGeneralFile(home), inUse: inUse(), projects: readProjectFiles(home), teams: teams(), locked: lockedFor(far) }),

    saveGeneral(version: string | null, settings: unknown, far: boolean): GeneralLine {
      saveGeneral(home, version, settings, (before, after) => {
        refuseLocked(lockedFor(far).general, before, after);
        needsTeam(after.team);
        if (after.wiki !== undefined && after.wiki !== before.wiki && !existsSync(join(after.wiki, 'index.md'))) {
          throw new WrongValues([{ path: ['wiki'], message: 'there is no index.md in this folder, so it is not the folder of a wiki' }]);
        }
      });
      return readGeneralFile(home);
    },

    saveProject(id: string, version: string, project: unknown, far: boolean): ProjectLine {
      saveProject(home, id, version, project, (before, after) => {
        refuseLocked(lockedFor(far).project, before, after);
        if (after.folder !== before.folder) throw new WrongValues([{ path: ['folder'], message: "can't be changed here" }]);
        if (after.team !== undefined) needsTeam(after.team);
        if (!namedOnce(after.checks) && !isDeepStrictEqual(before.checks, after.checks)) throw new WrongValues([{ path: ['checks'], message: 'two of them have the same name' }]);
      });
      return readProjectFile(home, id);
    },
  };
}
