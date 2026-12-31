import type { HistoryLine, Task } from './task.ts';
import { cut, historyText, type Known, knownText } from './brief.ts';
import { FAILS_BEFORE_ADVICE, stepOf } from './task.ts';

const LONGEST_PROOF = 6_000;

/** Whether the adviser gave its advice, in the format that the request asks for. */
export const isAdvice = (text: string) => /^[\s*_`>#-]*Advice:/i.test(text);

/** What the adviser gets when a task is stuck, or when you ask about one that waits for you. */
export function adviceRequest(task: Task, history: HistoryLine[], known: Known): string {
  const step = stepOf(task);
  const failed = history.filter((line) => line.step === step.id && line.went === 'badly').slice(-FAILS_BEFORE_ADVICE);
  const stopped = task.state.kind === 'needs-you';
  return `Mode: Advise. lgtm asks for the user. ${stopped ? `Task ${task.id} stopped at the step "${step.name}": ${task.state.kind === 'needs-you' ? task.state.why : ''}` : `Task ${task.id} waits for the user's check, and the user wants a second look first.`}
Don't change any file, the wiki included. Don't do the step yourself.

Task: ${task.title}
Folder: ${task.place.folder}

Decided by the user:
${task.decisions.map(({ text }, i) => `${i + 1}. ${text}`).join('\n') || '- none'}

What happened so far:
${historyText(history)}
${failed.map((line, i) => `\nFailed try ${i + 1}. ${line.why}\n${cut(line.proof.join('\n'), LONGEST_PROOF)}\n`).join('')}${knownText(known)}
${stopped ? 'What do the failed tries have in common, and what should be different in the next one?' : 'What was asked, what has evidence, and what is missing?'}
The user reads your last message beside the task and decides. Use your advice format, stay under 200 words, and start with "**Advice:**".`;
}
