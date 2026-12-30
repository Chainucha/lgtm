import { MAIN } from './loop.ts';
import { isWaiting } from './schedule.ts';
import { type Message, stepOf, type Task } from './task.ts';

/** What lgtm tells your chat. Each one only says where to read on, so the newest can always replace an older one. */
export type Words = Pick<Message, 'subject' | 'body' | 'run'>;

const readOn = (id: number) => `Run: lgtm history ${id}`;

export const answerWords = ({ id }: Task): Words => ({ subject: `lgtm task ${id}: your question is answered`, body: readOn(id) });

export function stepWords(task: Task): Words {
  return { subject: `lgtm task ${task.id}: ${stepOf(task).name}`, body: readOn(task.id), run: task.runs };
}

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
  switch (message?.problem) {
    case undefined:
      return null;
    case 'closed':
      return `your chat is not open. Open it in Orca${chat ? ` with \`claude --resume ${chat.id}\`` : ''}, and lgtm tells it by itself`;
    case 'unsure':
      return `lgtm can't tell which terminal has your chat. Tell the right chat to run \`lgtm here ${id}\``;
    case 'held':
      return 'your chat did not take the message. Look in its terminal for typed text that you did not send';
    case 'no orca':
      return 'Orca did not pass the message on. See if Orca is open, with a project in it. lgtm keeps trying';
  }
}

/** Only while the task goes on by itself. Else it waits for you already, and the reason for that comes first. */
export const isUntold = (task: Task) => task.message?.problem !== undefined && (task.state.kind === 'running' || isWaiting(task));

/** The same as a sentence of its own, for the card. */
export function whyUntold(task: Task): string | null {
  const problem = problemOf(task);
  return problem && problem[0]!.toUpperCase() + problem.slice(1);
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
  return { state: 'on its way', text: message.sent ? 'Saved. Your chat gets it when it is free.' : 'Saved. lgtm is telling your chat.' };
}
