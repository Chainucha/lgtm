import { useState } from 'react';
import { messageOf } from '../api.ts';

export type Sending = {
  busy: boolean;
  problem: string;
  /** True when all of it went. The page shows the new state before this ends. */
  run: (work: () => Promise<unknown>) => Promise<boolean>;
};

export function useSending(reload: () => Promise<void>): Sending {
  // Your choices of a model are saved also while something else is on its way.
  const [running, setRunning] = useState(0);
  const [problem, setProblem] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    setRunning((n) => n + 1);
    let went = true;
    try {
      await work();
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
      went = false;
    }
    await reload();
    setRunning((n) => n - 1);
    return went;
  };
  return { busy: running > 0, problem, run };
}
