import { homedir } from 'node:os';
import { basename } from 'node:path';
import { HELP } from '../core/help.ts';
import { MAIN } from '../core/loop.ts';
import { helpersAtWork, matesAtWork, NotAllowed, stepOf, type Task, waitsForAnswer } from '../core/task.ts';
import { gitPlaceOf, isInside, samePath } from '../folders/copy.ts';
import { blankOut } from '../store/secrets.ts';
import type { Store } from '../store/store.ts';
import { type Agent, type Chat, type Helper, type Host, HostError, type Session, type SessionState } from '../host/host.ts';
import { onceEach, sameChats } from './same-chat.ts';

export type SessionLine = {
  id: string;
  project: string;
  workspace: string;
  title: string;
  branch: string;
  asked: string;
  said: string;
  /** What it does right now, in a few safe words. Empty when lgtm doesn't know. */
  doing: string;
  state: SessionState;
  since: number;
  /** Its terminal is open, or lgtm can open one for it, so the page can bring it to the front. */
  open: boolean;
  /** The lgtm task it works on. */
  task: number | null;
  /** The name of the step, or what an agent does that helps, such as "Advice", when lgtm started this chat for a task. */
  step: string | null;
  where: Chat['where'];
  /** Empty for a private chat. */
  folder: string;
  /** It runs in your home folder or above it. Its words stay on the server. */
  private: boolean;
  /** It is private and works on no lgtm task, so of its helpers only `helperCount` leaves the server. */
  helpersPrivate: boolean;
  /** The helpers of the last 24 hours, while the chat runs. Empty when they are private. */
  helpers: Helper[];
  /** A silent helper is in neither number. */
  helperCount: { working: number; done: number };
  /** The chat has helpers that are not in `helpers`, because lgtm could not read them or not tell which chat in Orca they belong to. */
  helpersUnreadable: boolean;
};

export type SessionList = {
  sessions: SessionLine[];
  /** False when Claude's own files could not be read. Then chats outside Orca and most helpers are missing. */
  outsideRead: boolean;
  /** Null while Orca answers. Otherwise the lines from Orca are as old as `seenAt`, or missing when that is null. */
  orcaProblem: { why: string; seenAt: number | null } | null;
};

/** What the page gets when it asks for a terminal. `command` is there when lgtm could not show it, and you can run it yourself. `says` tells when. */
export type ShowAnswer = { command: null } | { command: string; says: string };
const SHOWN: ShowAnswer = { command: null };

const KEPT_MS = 4_000;
const PLACE_KEPT_MS = 60_000;
const LONGEST = 2_000;
// The question to you is mostly at the end of a long message, so both ends stay.
const shorten = (text: string) => (text.length > LONGEST ? `${text.slice(0, LONGEST / 2)}\n…\n${text.slice(-LONGEST / 2)}` : text);

type Options = {
  host: Host;
  /** The Claude chats that run on this computer, also those in Orca. */
  chats: () => Promise<Chat[]>;
  openTasks: () => Task[];
  projects: () => Record<string, { folder: string }>;
  secretsIn: (folder: string) => string[];
  placeOf?: typeof gitPlaceOf;
  home?: string;
  now?: () => number;
};
type Found = { sessions: Session[]; chats: Chat[] | null } & Pick<SessionList, 'orcaProblem'>;

/** The agents that work for a task now, and what each does. */
function agentsOf(task: Task): (Agent & { does: string })[] {
  const { state } = task;
  return [
    ...(state.kind === 'running' && state.agent ? [{ ...state.agent, does: stepOf(task).name }] : []),
    ...matesAtWork(task).map(({ agent, mate }) => ({ ...agent, does: `${stepOf(task).name} ${mate}` })),
    ...helpersAtWork(task).map(({ agent, rung }) => ({ ...agent, does: HELP[rung].does })),
  ];
}
/** The same for all tasks, with the agent that reads ended ones. */
export function agentsInUse({ openTasks, lessons }: Pick<Store, 'openTasks' | 'lessons'>): Agent[] {
  const reading = lessons.learning();
  return [...openTasks().flatMap(agentsOf), ...(reading?.kind === 'running' && reading.agent ? [reading.agent] : [])];
}
const startedFor = (session: Session, task: Task) => agentsOf(task).find(({ chat }) => chat === session.id);
/** `chat` is Claude's own id of it. Orca doesn't tell that, so lgtm can miss it for a chat in Orca, and then the terminal says it. */
const isYours = ({ terminal }: Session, chat: string | null, task: Task) => (chat !== null && chat === task.chat?.id) || (terminal !== null && terminal === task.chat?.terminal);
const isYourTerminalsTurn = (task: Task) => task.state.kind === 'running' && stepOf(task).who === MAIN;
/** One chat can have several tasks. The one it has a step of right now counts, and otherwise the newest. */
function taskOf(session: Session, chat: string | null, tasks: Task[]): Task | null {
  const own = tasks.filter((task) => isYours(session, chat, task) || startedFor(session, task)).sort((a, b) => b.id - a.id);
  return own.find((task) => startedFor(session, task) || isYourTerminalsTurn(task)) ?? own[0] ?? null;
}
const count = (helpers: Helper[], state: Helper['state']) => helpers.filter((helper) => helper.state === state).length;

export type Sessions = ReturnType<typeof createSessions>;

export function createSessions({ host, chats, openTasks, projects, secretsIn, placeOf = gitPlaceOf, home = homedir(), now = Date.now }: Options) {
  let kept: { at: number; found: Promise<Found> } | null = null;
  let lastOrca: { at: number; sessions: Session[] } | null = null;
  const places = new Map<string, { at: number; place: ReturnType<typeof gitPlaceOf> }>();
  // Asking Orca takes a second or more, so pages that ask at the same time share one answer.
  const read = () => {
    if (!kept || now() - kept.at > KEPT_MS) {
      kept = { at: now(), found: Promise.all([readOrca(), chats().then(onceEach, () => null)]).then(([orca, chats]) => ({ ...orca, chats })) };
    }
    return kept.found;
  };
  /** Chats outside Orca must show also while Orca is closed. */
  async function readOrca(): Promise<Omit<Found, 'chats'>> {
    try {
      const sessions = await host.sessions();
      lastOrca = { at: now(), sessions };
      return { sessions, orcaProblem: null };
    } catch (error) {
      if (!(error instanceof HostError)) throw error;
      kept = null;
      return { sessions: lastOrca?.sessions ?? [], orcaProblem: { why: error.message, seenAt: lastOrca?.at ?? null } };
    }
  }
  const placeAt = (folder: string) => {
    const known = places.get(folder);
    if (known && now() - known.at < PLACE_KEPT_MS) return known.place;
    const place = placeOf(folder);
    places.set(folder, { at: now(), place });
    return place;
  };
  // A chat in your home folder, or above it, belongs to no project and can be about anything. Its words stay on the server.
  const isPrivate = (folder: string) => isInside(folder, home);

  /** `folders` are all the folders this chat has to do with. One private folder makes the chat private. */
  function lineOf(session: Session, chat: Chat | null, folders: string[], tasks: Task[], noProject = false): SessionLine {
    const task = taskOf(session, chat?.id ?? null, tasks);
    const quiet = noProject || folders.some(isPrivate);
    const helpersPrivate = quiet && !task;
    // The helpers of a chat in your home folder work in the folder of its task.
    const at = helpersPrivate ? [] : [...folders, ...(quiet && task ? [task.place.folder] : [])];
    const secrets = [...new Set([...new Set(at)].flatMap(secretsIn))].sort((a, b) => b.length - a.length);
    // A secret that is cut in half would no longer be found, so this cuts last.
    const visible = (text: string) => shorten(blankOut(text, secrets));
    const clean = (text: string) => (quiet ? '' : visible(text));
    const helpers = chat?.helpers ?? [];
    return {
      id: session.id,
      project: quiet ? 'No project' : session.project,
      workspace: quiet || session.workspace === session.project ? '' : session.workspace,
      branch: quiet ? '' : session.branch,
      title: clean(session.title),
      asked: clean(session.asked),
      said: clean(session.said),
      doing: clean(session.doing),
      state: session.state,
      since: session.since,
      open: session.terminal !== null || chat?.where === 'agent',
      task: task?.id ?? null,
      step: (!quiet && task && startedFor(session, task)?.does) || null,
      where: chat?.where ?? 'orca',
      folder: clean(session.folder),
      private: quiet,
      helpersPrivate,
      helpers: helpersPrivate ? [] : helpers.map((helper) => ({ ...helper, type: visible(helper.type), about: visible(helper.about), model: helper.model && visible(helper.model) })),
      helperCount: { working: count(helpers, 'working'), done: count(helpers, 'finished') },
      helpersUnreadable: !helpersPrivate && (chat ? chat.helpersUnreadable : session.helperIds.length > 0),
    };
  }

  async function showAgent(agent: Agent, beside?: string): Promise<ShowAnswer> {
    try {
      await host.showAgent(agent, beside);
      return SHOWN;
    } catch (error) {
      if (!(error instanceof HostError)) throw error;
      return { command: `claude attach ${agent.id}`, says: "Orca doesn't answer. Run this in a terminal outside Orca:" };
    }
  }

  const inFront = (terminal: string | null | undefined) => (terminal ? host.show(terminal).then(() => true, () => false) : false);
  /** The terminal that Orca lists for a chat. It can be another one than the chat knows, because Orca gives new names. */
  async function listedFor(chat: string): Promise<string | null> {
    const { sessions, chats } = await read();
    const same = sameChats(sessions, chats ?? []);
    return sessions.find(({ id }) => same.get(id)?.id === chat)?.terminal ?? null;
  }

  return {
    async list(): Promise<SessionList> {
      // No step of a task in the queue has started, so nobody works on it.
      const tasks = openTasks().filter(({ state }) => state.kind !== 'queued');
      const { sessions, chats, orcaProblem } = await read();
      const known = Object.entries(projects());
      const nameAt = (folder: string) => known.find(([, project]) => samePath(project.folder, folder))?.[0];
      // Orca and lgtm can have different names for one project. The name lgtm uses for its tasks wins.
      const names = new Map(sessions.flatMap(({ project, folder }) => {
        const name = nameAt(folder);
        return name === undefined ? [] : [[project, name] as const];
      }));
      const nameOf = ({ project }: Session) => names.get(project) ?? project;

      const same = sameChats(sessions, chats ?? []);
      const inOrca = sessions.map((session) => {
        const chat = same.get(session.id) ?? null;
        const line = lineOf(session, chat, [session.folder, ...(chat ? [chat.folder] : [])], tasks);
        return line.private ? line : { ...line, project: nameOf(session) };
      });

      // An agent of lgtm stands only under its task. While it starts or stops, nobody has to see it.
      const isShown = ({ id, where }: Chat) => where !== 'orca' && (where !== 'agent' || tasks.some((task) => agentsOf(task).some(({ chat }) => chat === id)));
      const outside = (chats ?? []).filter(isShown).map(async (chat) => {
        const place = isPrivate(chat.folder) ? null : await placeAt(chat.folder);
        const top = place?.top ?? chat.folder;
        const main = place?.project ?? chat.folder;
        const neighbour = sessions.find(({ folder }) => samePath(folder, main));
        const session: Session = {
          ...chat,
          terminal: null,
          helperIds: [],
          project: nameAt(main) ?? (neighbour ? nameOf(neighbour) : basename(main)),
          workspace: samePath(top, main) ? '' : basename(top),
          branch: place?.branch ?? '',
        };
        // Without a project it can be about anything, like a chat in your home folder.
        return lineOf(session, chat, [chat.folder, top], tasks, !place && !neighbour && nameAt(main) === undefined);
      });
      return { sessions: [...inOrca, ...(await Promise.all(outside))], outsideRead: chats !== null, orcaProblem };
    },

    /**
     * Shows the terminal where this task needs you: the agent's own while it does a step or asks for something, and otherwise yours.
     * An agent that waits for your answer hears it from lgtm, so then it is yours too.
     * When Orca can't show it, it answers with the command that does.
     */
    async showTask(task: Task): Promise<ShowAnswer> {
      const { state, chat } = task;
      const mates = matesAtWork(task);
      const agent = mates.find(({ waiting }) => waiting)?.agent
        ?? (state.kind === 'running' && state.agent && !waitsForAnswer(task) ? state.agent : helpersAtWork(task).find(({ waiting }) => waiting)?.agent ?? (state.kind === 'ready' ? mates[0]?.agent : undefined));
      if (agent?.id) return showAgent(agent, chat?.terminal);
      if (!chat) throw new NotAllowed(`lgtm does not know the chat of this task. Tell the right chat to run "lgtm here ${task.id}"`);
      if ((await inFront(chat.terminal)) || (await inFront(await listedFor(chat.id)))) return SHOWN;
      return { command: `claude --resume ${chat.id}`, says: "lgtm can't show this chat. Look for its window. If it is closed, run this in the folder of the project:" };
    },

    showAgent,

    /** The same for one chat in the list. */
    async show(id: string): Promise<ShowAnswer> {
      for (const task of openTasks()) {
        const agent = agentsOf(task).find(({ chat }) => chat === id);
        if (agent) return showAgent(agent, task.chat?.terminal);
      }
      const terminal = (await read()).sessions.find((session) => session.id === id)?.terminal;
      if (!terminal) throw new NotAllowed('The terminal of this chat is closed. Open its workspace in Orca to go on with it');
      await host.show(terminal);
      return SHOWN;
    },
  };
}
