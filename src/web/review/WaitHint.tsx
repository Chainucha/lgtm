import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';

const SAID_FOR_MS = 2_000;

/** How to put one task after another. Only the terminal can do it, so this gives the command. */
export function WaitHint({ command }: { command: string }) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(''), SAID_FOR_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = () => navigator.clipboard.writeText(command).then(() => setSaid('Copied'), () => setSaid('Could not copy. Select the text instead.'));
  return (
    <div className="space-y-2 pt-4 pb-1 text-[13px] leading-[18px] text-soft">
      <p>To let this task wait for another, tell Claude in its terminal, or type:</p>
      <p className="flex flex-wrap items-center gap-3">
        <code className="rounded-md bg-well px-3 py-2 font-mono text-text">{command}</code>
        <Button variant="outline" size="sm" onClick={copy}>Copy</Button>
        <span role="status">{said}</span>
      </p>
    </div>
  );
}
