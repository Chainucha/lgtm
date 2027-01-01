import type { HistoryLine, Task } from './task.ts';
import { cut, decisionsText, fitRounds, flexible, historyText, type Known, knownPieces } from './brief.ts';
import { LONGEST_TEXT } from './fit.ts';
import { judgesRound } from './loop.ts';
import { FAILS_BEFORE_ADVICE, roundsNow, stepOf } from './task.ts';

const LONGEST_PROOF = 6_000;

/** Whether the adviser gave its advice, in the format that the request asks for. */
export const isAdvice = (text: string) => /^[\s*_`>#-]*Advice:/i.test(text);

/** What the adviser gets when a task is stuck, or when you ask about one that waits for you. */
export function adviceRequest(task: Task, history: HistoryLine[], known: Known): string {
  const step = stepOf(task);
  // A loop goes on by itself, so there the next worker reads the advice.
  const isForWorker = task.state.kind === 'ready' && roundsNow(task).length > 0;
  const failed = history.filter((line) => (isForWorker ? judgesRound(task.loop, line.step) : line.step === step.id) && line.went === 'badly').slice(-FAILS_BEFORE_ADVICE);
  const stopped = task.state.kind === 'needs-you';
  return fitRounds(task, (rounds) => [`Mode: Advise. ${isForWorker ? `lgtm asks for the next worker of a loop. Task ${task.id} tries its work ${task.loop.rounds === 'auto' ? 'round after round until its goal is reached' : `in up to ${task.loop.rounds} rounds`}, and the last ones brought it no further.` : `lgtm asks for the user. ${stopped ? `Task ${task.id} stopped at the step "${step.name}": ${task.state.kind === 'needs-you' ? task.state.why : ''}` : `Task ${task.id} waits for the user's check, and the user wants a second look first.`}`}
Don't change any file, the wiki included. Don't do the step yourself.

Task: ${task.title}
Folder: ${task.place.folder}

Decided by the user:
${decisionsText(task).map((text, i) => `${i + 1}. ${text}`).join('\n') || '- none'}

${rounds.length ? `The rounds that failed:\n${rounds.map((line) => `- ${line}`).join('\n')}\n\n` : ''}What happened so far:
`, ...flexible([historyText(history)], 'end'), '\n', ...failed.flatMap((line, i) => [...flexible([`\nFailed try ${i + 1}. ${line.why}\n${cut(line.proof.join('\n'), LONGEST_PROOF)}`]), '\n']), ...flexible(knownPieces(known)), `
${isForWorker ? 'What do the failed rounds have in common, and what is the one thing that the next worker should do differently? When a decision or a test itself is wrong, say so.' : stopped ? 'What do the failed tries have in common, and what should be different in the next one?' : 'What was asked, what has evidence, and what is missing?'}
${isForWorker ? 'The worker of the next round gets your last message, and the user does not decide about it. So write to that worker, with the files that matter.' : 'The user reads your last message beside the task and decides.'} Use your advice format, stay under 200 words, and start with "**Advice:**".`], LONGEST_TEXT);
}
