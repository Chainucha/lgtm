import { Info } from 'lucide-react';
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover.tsx';

const LEAVE_MS = 150;
const isMouse = ({ pointerType }: PointerEvent) => pointerType === 'mouse';

/** What something means, behind an i. A mouse opens it by resting on it, and a press opens it everywhere. The field or part must also say it to a screen reader, see FieldRow and Part. */
export function InfoTip({ about, className = '', children }: { about: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  /** Opened by a press, so it stays when the mouse goes. */
  const [stays, setStays] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);
  const enter = (event: PointerEvent) => {
    if (!isMouse(event)) return;
    clearTimeout(leaving.current);
    setOpen(true);
  };
  const leave = (event: PointerEvent) => {
    if (isMouse(event) && !stays) leaving.current = setTimeout(() => setOpen(false), LEAVE_MS);
  };
  const press = (next: boolean) => {
    // The mouse has opened it already, so the first press keeps it open.
    const keeps = next || (open && !stays);
    setOpen(keeps);
    setStays(keeps);
  };
  return (
    <Popover open={open} onOpenChange={(next) => next || (setOpen(false), setStays(false))}>
      <PopoverTrigger
        type="button" aria-label={`About ${about}`} onPointerEnter={enter} onPointerLeave={leave}
        onClick={(event) => (event.preventDefault(), press(!open))}
        className={`relative inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md align-middle text-soft hover:text-text focus-visible:outline-2 focus-visible:outline-ring data-[state=open]:text-text pointer-coarse:-mx-2 pointer-coarse:-my-2.5 pointer-coarse:size-11 ${className}`}
      >
        <Info aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        aria-label={about} side="top" collisionPadding={12} onPointerEnter={enter} onPointerLeave={leave}
        onOpenAutoFocus={(event) => event.preventDefault()} onCloseAutoFocus={(event) => event.preventDefault()}
        className="w-auto max-w-[min(20rem,calc(100vw-1.5rem))] border-line px-3 py-2 text-label font-normal shadow-float"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
