import { X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';

type Toast = { id: number; text: string; undo?: () => void };
const SHOWN_MS = 8_000;
const Context = createContext<(text: string, undo?: () => void) => void>(() => {});

/** Says one thing at the bottom of the page, with a way back when there is one. */
export const useToast = () => useContext(Context);

export function Toasts({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [held, setHeld] = useState(false);
  const say = useCallback((text: string, undo?: () => void) => {
    setHeld(false);
    setToast((last) => ({ id: (last?.id ?? 0) + 1, text, ...(undo && { undo }) }));
  }, []);
  useEffect(() => {
    if (!toast || held) return;
    const timer = setTimeout(() => setToast(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [toast, held]);
  return (
    <Context value={say}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 max-sm:bottom-[calc(var(--bar)+0.75rem)] [body:has([data-save-bar])_&]:bottom-19 max-sm:[body:has([data-save-bar])_&]:bottom-[calc(var(--bar)+4.5rem)] flex justify-center px-4">
        {toast && (
          <div
            key={toast.id}
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            className="card-in pointer-events-auto flex h-12 items-center gap-3 rounded-lg border border-line bg-header pr-2 pl-4 shadow-float"
          >
            {toast.text}
            {toast.undo && <Button variant="ghost" size="sm" className="text-primary" onClick={() => (toast.undo!(), setToast(null))}>Undo</Button>}
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setToast(null)}><X aria-hidden /></Button>
          </div>
        )}
      </div>
    </Context>
  );
}
