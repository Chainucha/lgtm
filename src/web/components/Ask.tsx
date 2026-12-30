import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Sheet } from '../shell/Sheet.tsx';
import { ActButton } from './ActButton.tsx';

type Props = { title: string; text: string; yes: string; onYes: () => Promise<string | null>; onNo: () => void };

/** Only for what can't be undone. `onYes` says what went wrong, or null. */
export function Ask({ title, text, yes, onYes, onNo }: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  return (
    <Sheet title={title} onClose={onNo}>
      <p className="text-soft">{text}</p>
      {problem && <p role="alert" className="mt-2 text-red">{problem}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <Button data-first variant="outline" onClick={onNo}>Cancel</Button>
        <ActButton busy={busy} onClick={async () => {
          setBusy(true);
          setProblem((await onYes()) ?? '');
          setBusy(false);
        }}>{yes}</ActButton>
      </div>
    </Sheet>
  );
}
