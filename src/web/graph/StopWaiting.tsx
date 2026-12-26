import { useState } from 'react';
import { messageOf, send } from '../api.ts';
import { ActButton } from '../components/ActButton.tsx';
import { useToast } from '../shell/Toasts.tsx';

/** The only change the page makes to links. You have to decide here anyway, because the task never starts by itself. */
export function StopWaiting({ task, other }: { task: number; other: number }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const toast = useToast();
  const stop = async () => {
    setBusy(true);
    setProblem('');
    try {
      await send('DELETE', `/api/tasks/${task}/after/${other}`);
      toast(`Task ${task} no longer waits for task ${other}.`);
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <ActButton variant="outline" size="sm" busy={busy} onClick={stop}>Stop waiting for task {other}</ActButton>
      {problem && <p role="alert" className="text-small text-red">{problem}</p>}
    </div>
  );
}
