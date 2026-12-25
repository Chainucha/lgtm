import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';

/** The command that lets one task wait for another, ready to copy. */
export function LinkCommand({ first, second }: { first: number; second: number }) {
  const [said, setSaid] = useState('');
  const command = `lgtm link ${second} --after ${first}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setSaid('Copied');
    } catch {
      setSaid('Could not copy. Select the text instead.');
    }
    setTimeout(() => setSaid(''), 2_000);
  };
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
      <code className="rounded-md bg-raised px-3 py-2 font-mono text-[13px] text-text">{command}</code>
      <Button variant="outline" size="sm" onClick={copy}>Copy</Button>
      <span role="status" className="text-[13px] empty:hidden">{said}</span>
    </div>
  );
}
