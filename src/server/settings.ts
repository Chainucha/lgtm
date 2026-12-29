import type { Problem } from '../core/loop.ts';
import type { Project, Settings } from '../store/files.ts';

export type { Problem, Project, Settings };

/** `version` names what the file says now, and a save must give it back. It is null while there is no settings.yaml yet. */
export type GeneralLine = { version: string | null } & ({ settings: Settings; problem: null } | { settings: null; problem: string });
export type ProjectLine = { id: string; version: string } & ({ project: Project; problem: null } | { project: null; problem: string });

/** The fields that the device asking can only look at. Both lists are empty on the computer that lgtm runs on. */
export type Locked = { general: (keyof Settings)[]; project: (keyof Project)[] };

/** What GET /api/settings gives. */
export type SettingsAnswer = { general: GeneralLine; projects: ProjectLine[]; teams: { id: string; name: string }[]; locked: Locked };
/** What PUT /api/settings/general takes. It answers a GeneralLine. */
export type GeneralToSave = { version: string | null; settings: Settings };
/** What PUT /api/settings/projects/:id takes. It answers a ProjectLine. The folder must stay as it is. */
export type ProjectToSave = { version: string; project: Project };
/** What a save with wrong values answers, with status 400. Any other refusal is plain text: 409 when the file changed meanwhile. */
export type SettingsProblems = { problems: Problem[] };
