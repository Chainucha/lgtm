import { type ComponentProps, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';

const SAID_FOR_MS = 2_000;

/** Copies a text, and says for a moment how that went. */
export function CopyButton({ text, ...rest }: Omit<ComponentProps<typeof Button>, 'onClick'> & { text: string }) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(''), SAID_FOR_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid('Copied'), () => setSaid('Could not copy. Select the text instead.'));
  return (
    <>
      <Button variant="outline" size="sm" {...rest} onClick={copy} />
      <span role="status" className="text-[13px] empty:hidden">{said}</span>
    </>
  );
}
