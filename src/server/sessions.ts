import { homedir } from 'node:os';
import { relative, resolve } from 'node:path';
import { NotAllowed, type Task } from '../core/task.ts';
import { samePath } from '../folders/copy.ts';
import { blankOut } from '../store/secrets.ts';
import type { Host, Session, SessionState } from '../host/host.ts';

export type SessionLine = {
  id: string;
  project: string;
  workspace: string;
  title: string;
  branch: string;
  asked: string;
  said: string;
  state: SessionState;
  since: number;
  /** Its terminal is open, so the page can bring it to the front. */
  open: boolean;
  /** The lgtm task it works on. */
  task: number | null;
};

const KEPT_MS = 4_000;
const LONGEST = 2_000;
// The question to you is mostly at the end of a long message, so both ends stay.
const shorten = (text: string) => (text.length > LONGEST ? `${text.slice(0, LONGEST / 2)}\n…\n${text.slice(-LONGEST / 2)}` : text);

type Options = { host: Host; openTasks: () => Task[]; projects: () => Record<string, { folder: string }>; secretsIn: (folder: string) => string[]; home?: string; now?: () => number };

const worksOn = (session: Session, task: Task) =>
  (session.terminal !== null && session.terminal === task.terminal) || (task.state.kind === 'running' && task.state.agent?.pane === session.id);

export type Sessions = ReturnType<typeof createSessions>;

export function createSessions({ host, openTasks, projects, secretsIn, home = homedir(), now = Date.now }: Options) {
  let kept: { at: number; sessions: Promise<Session[]> } | null = null;
  // Asking Orca takes a second or more, so pages that ask at the same time share one answer.
  const read = () => {
    if (!kept || now() - kept.at > KEPT_MS) {
      const sessions = host.sessions();
      kept = { at: now(), sessions };
      sessions.catch(() => {
        kept = null;
      });
    }
    return kept.sessions;
  };
  // A chat in your home folder, or above it, belongs to no project and can be about anything. Its words stay on the server.
  const isPrivate = ({ folder }: Session) => !/^\.\.|:/.test(relative(resolve(folder), resolve(home)));

  return {
    async list(): Promise<SessionLine[]> {
      const tasks = openTasks();
      const sessions = await read();
      // Orca and lgtm can have different names for one project. The name lgtm uses for its tasks wins.
      const names = new Map<string, string>();
      for (const [name, { folder }] of Object.entries(projects())) {
        const same = sessions.find((session) => samePath(session.folder, folder));
        if (same) names.set(same.project, name);
      }
      return sessions.map((session) => {
        const task = tasks.find((one) => worksOn(session, one))?.id ?? null;
        const quiet = isPrivate(session);
        const clean = (text: string) => (quiet ? '' : blankOut(shorten(text), secretsIn(session.folder)));
        return {
          id: session.id,
          project: quiet ? 'No project' : (names.get(session.project) ?? session.project),
          workspace: session.workspace === session.project ? '' : session.workspace,
          branch: session.branch,
          title: clean(session.title),
          asked: clean(session.asked),
          said: clean(session.said),
          state: session.state,
          since: session.since,
          open: session.terminal !== null,
          task,
        };
      });
    },

    /** The terminal where this task needs you: the agent's own while it asks for something, and otherwise yours. */
    async showTask({ state, terminal }: Task): Promise<void> {
      const at = state.kind === 'running' && state.agent ? state.agent.terminal : terminal;
      try {
        await host.show(at);
      } catch {
        throw new NotAllowed('Orca could not show this terminal. It may be closed');
      }
    },

    async show(id: string): Promise<void> {
      const terminal = (await read()).find((session) => session.id === id)?.terminal;
      if (!terminal) throw new NotAllowed('The terminal of this chat is closed. Open its workspace in Orca to go on with it');
      await host.show(terminal);
    },
  };
}
