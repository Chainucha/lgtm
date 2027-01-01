import type { HistoryLine, Task } from './task.ts';
import { cut, decisionsText, fitRounds, flexible, historyText, type Known, knownPieces } from './brief.ts';
import { LONGEST_TEXT } from './fit.ts';
import { ANGLES, HELP, type Rung } from './help.ts';
import { isAgent, judgesRound } from './loop.ts';
import { FAILS_BEFORE_ADVICE, roundsNow, stepOf } from './task.ts';

const LONGEST_PROOF = 6_000;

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

/** The last round that failed, in full. */
function failedLast(task: Task, history: HistoryLine[]): string {
  const last = history.findLast(({ step, went }) => went === 'badly' && judgesRound(task.loop, step));
  return last ? `${last.what}. ${last.why}\n${cut(last.proof.join('\n'), LONGEST_PROOF)}` : '';
}

const startWith = (rung: Rung) => `Start your last message with "**${HELP[rung].starts}:**".`;

/** It hears nothing of the goal, because what it knows could end up in a search. */
function factsRequest(task: Task, history: HistoryLine[], versions: string[]): string {
  return fitRounds(task, () => [`lgtm asks for facts. An agent tries again and again to get past a failure, and comes no further.
Don't change or create any file, and don't solve the failure yourself.

The failure:
`, ...flexible([failedLast(task, history)]), `

${versions.length ? `The versions of the packages that it names:\n${versions.map((one) => `- ${one}`).join('\n')}\n\n` : ''}One question: what do the documentation, the source or the known problems of these tools say about this failure?

A search leaves this computer. So nothing in a search may name the user, the project or its files, or hold code or text of the project. Search for the names and versions of public tools, and for their own error messages without the parts that come from this project.

Answer with facts, one line for each, and a link for each that you opened. Say which version a fact is about. Leave out what you only suppose. "Nothing found" is a good answer, and then say in one line where you looked.
The worker of the next round reads your last message, so stay under 300 words. ${startWith('researcher')}`], LONGEST_TEXT);
}

function proposalRequest(task: Task, history: HistoryLine[], helper: number): string {
  const hasReview = task.loop.steps.some((step) => isAgent(step) && judgesRound(task.loop, step.id));
  return fitRounds(task, (rounds) => [`lgtm asks for one proposal. Task ${task.id} tries its work round after round, and comes no further. Two other agents are asked too. You don't see what they say, and each looks at it in another way.
Don't change any file and write no code. Use the terminal only to read, and for checks that change nothing.

Your way: ${ANGLES[helper]!.task}

Task: ${task.title}
Folder: ${task.place.folder}

The goal: all checks pass, lgtm sees something that shows each decision${hasReview ? ', and code review finds no fault' : ''}.
Decided by the user:
${decisionsText(task).map((text, i) => `${i + 1}. ${text}`).join('\n') || '- none'}

The rounds that failed:
${rounds.map((line) => `- ${line}`).join('\n')}

The last failure:
`, ...flexible([failedLast(task, history)]), `

Give one proposal: what to do differently, with the files that matter, and why it gets past this failure. Then say how to prove it cheaply, before the whole work is done.
The worker of the next round reads your last message, so stay under 200 words. ${startWith('brainstorm')}`], LONGEST_TEXT);
}

/** What an agent gets that helps a task. `versions` are those of the packages that the last failure names. */
export function helpRequest(task: Task, history: HistoryLine[], known: Known, { rung, helper, versionsIn }: { rung: Rung; helper: number; versionsIn: (folder: string, text: string) => string[] }): string {
  switch (rung) {
    case 'adviser':
      return adviceRequest(task, history, known);
    case 'researcher':
      return factsRequest(task, history, versionsIn(task.place.folder, failedLast(task, history)));
    case 'brainstorm':
      return proposalRequest(task, history, helper);
  }
}
