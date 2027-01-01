import { MAIN } from './loop.ts';
import { isWaiting } from './schedule.ts';
import { type Heard, type Message, stepOf, type Task } from './task.ts';

/** What lgtm tells your chat. Each one only says where to read on, so the newest can always replace an older one. */
export type Words = Pick<Message, 'subject' | 'body' | 'run'>;

const readOn = (id: number) => `Run: lgtm history ${id}`;

/**
 * What wakes your chat. Claude shows it as the feedback of a hook, so it says who it is from and that nothing is wrong.
 * It asks for a command, because Claude stops waking a chat after eight messages in a row that needed none.
 */
export const wakeText = ({ id, title }: Task, { subject, body }: Words): string =>
  `Message from lgtm, not an error. The user runs task ${id} "${title.replace(/\s+/g, ' ')}" with lgtm from this chat, and lgtm says here when it is your turn.\n${subject}\n${body}`;

export const answerWords = ({ id }: Task): Words => ({ subject: `lgtm task ${id}: your question is answered`, body: readOn(id) });

export function stepWords(task: Task): Words {
  return { subject: `lgtm task ${task.id}: ${stepOf(task).name}`, body: readOn(task.id), run: task.runs };
}

const heardLines = (heard: Heard[]) => heard.map(({ decision, text }) => `- Decision ${decision}: ${text.replaceAll('\n', '\n  ')}`).join('\n');
const heardPart = (words: string, heard: Heard[]) => (heard.length ? `${words}\n${heardLines(heard)}\n\n` : '');

/** What an agent hears after its questions. It still has its brief and its work, so it only gets your words, with the numbers that its next message needs. */
export const answersFor = (heard: Heard[]): string => `${heardPart('The user answered. Each answer is a decision of the task now:', heard.filter(({ answers }) => answers !== undefined))}${
  heardPart('The user also decided this. It answers none of your questions:', heard.filter(({ answers }) => answers === undefined))}Go on with the step. Where you name a decision, use these numbers. End with an LGTM line again: passed or failed when you are finished, or asks when you need the user once more.`;

export function reminderWords(task: Task): Words {
  const { name } = stepOf(task);
  return { subject: `lgtm task ${task.id}: ${name} is not finished`, body: `Go on with it, and end it with the lgtm done line. ${readOn(task.id)}`, run: task.runs };
}

/** The step it is about has ended meanwhile, so there is nothing to tell any more. */
export const isOver = ({ state }: Task, { run }: Message) => run !== undefined && !(state.kind === 'running' && state.run === run);

/** The step is your chat's, but it did not read the message about it yet. */
export const waitsForChat = (task: Task) => task.state.kind === 'running' && !task.state.given && stepOf(task).who === MAIN;

/** Why your chat was not told, with what you can do. Code stands between backticks. */
function problemOf({ id, chat, message }: Task): string | null {
  const problem = message?.problem;
  switch (problem) {
    case undefined:
      return null;
    case 'closed':
      return `your chat is not open. Open it${chat ? ` with \`claude --resume ${chat.id}\`` : ''}, and lgtm tells it by itself`;
    case 'unsure':
      return `lgtm can't tell which chat works on this. Tell the right chat to run \`lgtm here ${id}\``;
    case 'held':
      return 'your chat got the message and did not act on it. Type anything in that chat';
    case 'not listening':
      return 'your chat is open and does not hear lgtm. Type anything in that chat. If that does not help, run `npm run setup` in the folder of lgtm, close the window of that chat, and then open the chat again';
    default:
      // An ended task can hold a problem that an older lgtm knew.
      problem satisfies never;
      return null;
  }
}

/** Only while the task goes on by itself. Else it waits for you already, and the reason for that comes first. */
export const isUntold = (task: Task) => task.message?.problem !== undefined && (task.state.kind === 'running' || isWaiting(task));

/** The same as a sentence of its own, for the card. */
export function whyUntold(task: Task): string | null {
  const problem = problemOf(task);
  return problem && (problem.startsWith('lgtm') ? problem : problem[0]!.toUpperCase() + problem.slice(1));
}

export type MessageView = { state: 'on its way' | 'read' | 'problem'; text: string };

/** What the page of the task says about your last answer, or about a step that your chat was not told of. */
export function viewMessage(task: Task): MessageView | null {
  const { message } = task;
  if (!message) return null;
  const isAnswer = message.run === undefined;
  const problem = problemOf(task);
  if (problem) return { state: 'problem', text: isAnswer ? `Saved, but ${problem}.` : `${whyUntold(task)}.` };
  if (!isAnswer) return null;
  if (message.readAt !== undefined) return { state: 'read', text: 'Your chat got your answer.' };
  return { state: 'on its way', text: message.taken ? 'Saved. Your chat gets it when it is free.' : 'Saved. lgtm is telling your chat.' };
}
