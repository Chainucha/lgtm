import { useState } from 'react';
import { messageOf } from '../api.ts';

export type Sending = {
  busy: boolean;
  problem: string;
  /** True when all of it went. The page shows the new state before this ends. */
  run: (work: () => Promise<unknown>) => Promise<boolean>;
};

export function useSending(reload: () => Promise<void>): Sending {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    let went = true;
    try {
      await work();
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
      went = false;
    }
    await reload();
    setBusy(false);
    return went;
  };
  return { busy, problem, run };
}
