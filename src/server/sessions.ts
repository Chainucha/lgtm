import { homedir } from 'node:os';
import { relative, resolve } from 'node:path';
import { NotAllowed, type Task } from '../core/task.ts';
import type { Host, Session, SessionState } from '../host/host.ts';

export type SessionLine = {
  id: string;
  project: string;
  workspace: string;
  title: string;
  asked: string;
  state: SessionState;
  since: number;
  /** Its terminal is open, so the page can bring it to the front. */
  open: boolean;
  /** The lgtm task it works on. */
  task: number | null;
};

const KEPT_MS = 4_000;
const LONGEST_ASKED = 200;

type Options = { host: Host; openTasks: () => Task[]; home?: string; now?: () => number };

const worksOn = (session: Session, task: Task) =>
  (session.terminal !== null && session.terminal === task.terminal) || (task.state.kind === 'running' && task.state.agent?.pane === session.id);

export type Sessions = ReturnType<typeof createSessions>;

export function createSessions({ host, openTasks, home = homedir(), now = Date.now }: Options) {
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
      return (await read()).map((session) => {
        const task = tasks.find((one) => worksOn(session, one))?.id ?? null;
        const quiet = isPrivate(session);
        return {
          id: session.id,
          project: quiet ? 'No project' : session.project,
          workspace: session.workspace === session.project ? '' : session.workspace,
          title: quiet ? '' : session.title,
          asked: quiet ? '' : session.asked.slice(0, LONGEST_ASKED),
          state: session.state,
          since: session.since,
          open: session.terminal !== null,
          task,
        };
      });
    },

    async show(id: string): Promise<void> {
      const terminal = (await read()).find((session) => session.id === id)?.terminal;
      if (!terminal) throw new NotAllowed('The terminal of this chat is closed. Open its workspace in Orca to go on with it');
      await host.show(terminal);
    },
  };
}
