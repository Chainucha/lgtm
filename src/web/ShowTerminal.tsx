import { SquareTerminal } from 'lucide-react';
import { type ComponentProps, useEffect, useState } from 'react';
import { ActButton } from './components/ActButton.tsx';
import { messageOf, send } from './api.ts';

const SAID_FOR_MS = 3_000;

/** Asks Orca to bring a terminal to the front, and says how that went. */
export function useShow(path: string, body?: unknown) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState('');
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
      await send('POST', path, body);
      setSaid('Orca shows it now.');
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  };
  return { busy, show, note: <ShowNote said={said} problem={problem} /> };
}

function ShowNote({ said, problem }: { said: string; problem: string }) {
  return (
    <>
      <span role="status" className="text-[13px] text-soft">{said}</span>
      {problem && <span role="alert" className="text-[13px] text-red">{problem}</span>}
    </>
  );
}

type Look = Pick<ComponentProps<typeof ActButton>, 'variant' | 'size' | 'className'>;
export const ShowTaskTerminal = ({ task, ...look }: { task: number } & Look) => <ShowButton path={`/api/tasks/${task}/show`} {...look} />;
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
