import { useCallback, useEffect, useRef, useState } from 'react';
import type { Team, TeamLine, TeamsAnswer } from '../../server/teams.ts';
import { ask, messageOf, Offline, OutOfDate, send, useKept, useOffline } from '../api.ts';
import { idFor, sameTeam } from './edit.ts';

/** `from` is the saved team it started from, or null for a new team. */
type Draft = { team: Team; from: Team | null; version: string | null };
type Drafts = Record<string, Draft>;
type Change = { id: string; before: Draft | null; typing: string | null; step: string | null; said: string };
const UNDO_STEPS = 50;
/** A team that has no file yet. Its real id comes from its name, at the first save. */
export const isNew = (id: string) => id.startsWith('new-');

export type Edit = { said: string; typing?: string; step?: string | null };

/** Teams as saved, and your changes on top. Changes live in this browser until you save, so nothing asks "leave without saving?". */
export function useTeams() {
  const offline = useOffline();
  const [answer, setAnswer] = useState<TeamsAnswer | null>(null);
  const [problem, setProblem] = useState<Error | null>(null);
  const [drafts, keepDrafts] = useKept<Drafts>('teams.drafts', {});
  const latest = useRef(drafts);
  latest.current = drafts;
  const changes = useRef<Change[]>([]);
  const [undoable, setUndoable] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      setAnswer((await (await ask('/api/teams')).json()) as TeamsAnswer);
      setProblem(null);
    } catch (error) {
      setProblem(error as Error);
    }
  }, []);
  useEffect(() => void (offline || load()), [load, offline]);
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && void load();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [load]);

  const put = (id: string, draft: Draft | null) => {
    const { [id]: _, ...others } = latest.current;
    latest.current = draft && !(draft.from && sameTeam(draft.team, draft.from)) ? { ...others, [id]: draft } : others;
    keepDrafts(latest.current);
  };
  const setChanges = (next: Change[]) => {
    changes.current = next.slice(-UNDO_STEPS);
    setUndoable([...new Set(changes.current.map(({ id }) => id))]);
  };
  const lineOf = (id: string): TeamLine | undefined => answer?.teams.find((team) => team.id === id);

  return {
    answer, problem, load, lineOf, drafts,
    draftOf: (id: string) => drafts[id] ?? null,
    canUndo: (id: string) => undoable.includes(id) || !!drafts[id],
    /** The file changed after this draft was started. */
    isOutOfDate: (id: string) => !!drafts[id]?.from && !!lineOf(id) && lineOf(id)!.version !== drafts[id]!.version,

    edit(id: string, team: Team, { said, typing, step = null }: Edit) {
      const line = lineOf(id);
      const before = latest.current[id] ?? null;
      const last = changes.current.at(-1);
      // All typing in one field is one change, until you leave the field.
      if (!typing || last?.typing !== `${id} ${typing}`) setChanges([...changes.current, { id, before, typing: typing ? `${id} ${typing}` : null, step, said }]);
      put(id, { team, from: before ? before.from : (line?.team ?? null), version: before ? before.version : (line?.version ?? null) });
    },
    endTyping() {
      const last = changes.current.at(-1);
      if (last) last.typing = null;
    },
    /** Takes one change back, and says which step it was about. After a reload it goes back to the saved team. */
    undo(id: string): { step: string | null; said: string } | null {
      const last = changes.current.findLast((change) => change.id === id);
      if (!last && !isNew(id)) put(id, null);
      if (!last) return null;
      setChanges(changes.current.filter((one) => one !== last));
      put(id, last.before);
      return { step: last.step, said: last.said };
    },
    drop(id: string) {
      setChanges(changes.current.filter((one) => one.id !== id));
      put(id, null);
    },
    create(team: Team): string {
      let n = 1;
      while (latest.current[`new-${n}`]) n++;
      put(`new-${n}`, { team, from: null, version: null });
      return `new-${n}`;
    },
    /** Gives the id of the saved team, or what went wrong. */
    async save(id: string): Promise<{ id: string } | { problem: string }> {
      const draft = latest.current[id];
      if (!draft || !answer) return { id };
      const to = isNew(id) ? idFor(draft.team.name, answer.teams.map((team) => team.id)) : id;
      try {
        await send('PUT', `/api/teams/${to}`, { version: lineOf(to)?.version ?? null, team: draft.team });
      } catch (error) {
        if (error instanceof OutOfDate) await load();
        if (error instanceof Offline) return { problem: 'lgtm is not running. Your changes are kept here.' };
        return { problem: readProblems(messageOf(error)) };
      }
      await load();
      this.drop(id);
      return { id: to };
    },
    async reset(id: string): Promise<string | null> {
      try {
        await send('POST', `/api/teams/${id}/reset`, { version: lineOf(id)?.version ?? null });
        await load();
        this.drop(id);
        return null;
      } catch (error) {
        return messageOf(error);
      }
    },
    async remove(id: string): Promise<string | null> {
      try {
        await send('DELETE', `/api/teams/${id}`);
        this.drop(id);
        await load();
        return null;
      } catch (error) {
        return messageOf(error);
      }
    },
  };
}
export type TeamsState = ReturnType<typeof useTeams>;

/** Broken rules come as a list. The page checks the same rules before, so this is only for a rule it doesn't know. */
function readProblems(text: string): string {
  try {
    const { problems } = JSON.parse(text) as { problems: { message: string }[] };
    return problems.map(({ message }) => message).join('. ');
  } catch {
    return text;
  }
}
