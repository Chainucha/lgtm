import { Copy, SquareTerminal } from 'lucide-react';
import { type ComponentProps, useEffect, useState } from 'react';
import { ActButton } from './components/ActButton.tsx';
import type { ShowAnswer } from '../server/sessions.ts';
import { ask, messageOf, post } from './api.ts';
import { CopyButton } from './components/CopyButton.tsx';

const SAID_FOR_MS = 3_000;

/** Asks Orca to bring a terminal to the front, and says how that went. When it can't, you get the command that shows it. */
export function useShow(path: string, body?: unknown) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState('');
  const [answer, setAnswer] = useState<ShowAnswer | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(''), SAID_FOR_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const show = async () => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      const answer: ShowAnswer = await (await ask(path, post(body))).json();
      setAnswer(answer);
      if (!answer.command) setSaid('Orca shows it now.');
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  };
  return { busy, show, note: <ShowNote said={said} problem={problem} answer={answer} /> };
}

function ShowNote({ said, problem, answer }: { said: string; problem: string; answer: ShowAnswer | null }) {
  return (
    <>
      <span role="status" className="text-small text-soft">{said}</span>
      {problem && <span role="alert" className="text-small text-red">{problem}</span>}
      {answer?.command && (
        <span role="alert" className="inline-flex flex-wrap items-center gap-2 text-small">
          <span className="min-w-0 break-words">{answer.says} <code className="wrap-anywhere">{answer.command}</code></span>
          <CopyButton text={answer.command}><Copy aria-hidden />Copy command</CopyButton>
        </span>
      )}
    </>
  );
}

type Look = Pick<ComponentProps<typeof ActButton>, 'variant' | 'size' | 'className'>;
export const ShowTaskTerminal = ({ task, ...look }: { task: number } & Look) => <ShowButton path={`/api/tasks/${task}/show`} {...look} />;
/** For the agent that reads the ended tasks. It belongs to no task. */
export const ShowReaderTerminal = (look: Look) => <ShowButton path="/api/lessons/show" {...look} />;
export const ShowSessionTerminal = ({ id, ...look }: { id: string } & Look) => <ShowButton path="/api/sessions/show" body={{ id }} {...look} />;

function ShowButton({ path, body, ...look }: { path: string; body?: unknown } & Look) {
  const { busy, show, note } = useShow(path, body);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <ActButton variant="outline" size="sm" {...look} busy={busy} aria-busy={busy} onClick={show}><SquareTerminal aria-hidden />Show terminal</ActButton>
      {note}
    </span>
  );
}
