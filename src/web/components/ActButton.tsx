import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { useOffline } from '../api.ts';

type Props = Omit<ComponentProps<typeof Button>, 'disabled'> & { busy?: boolean };

/** A button that sends something. While it can't, it keeps its focus and ignores clicks. */
export function ActButton({ busy = false, onClick, className = '', ...rest }: Props) {
  const off = useOffline() || busy;
  return (
    <Button
      {...rest}
      aria-disabled={off || undefined}
      onClick={(event) => (off ? event.preventDefault() : onClick?.(event))}
      className={`aria-disabled:cursor-default aria-disabled:opacity-50 ${className}`}
    />
  );
}
