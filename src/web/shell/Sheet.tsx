import { X } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { IconButton } from './IconButton.tsx';

type Props = { title: string; onClose: () => void; wide?: boolean; children: ReactNode };

/** From the bottom on a phone, and in the middle where there is room. The browser keeps the focus inside and gives it back at the end. Mark a field with `data-first` to start in it. */
export function Sheet({ title, onClose, wide = false, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const own = dialog.current!;
    own.showModal();
    (own.querySelector<HTMLElement>('[data-first]') ?? heading.current!).focus();
    return () => own.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => (event.preventDefault(), onClose())}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className={`sheet m-auto max-h-[85dvh] w-full overflow-hidden rounded-xl bg-panel text-text shadow-float backdrop:bg-black/50 max-sm:mb-0 max-sm:max-w-none max-sm:rounded-b-none sm:max-w-[calc(100vw-3rem)] ${wide ? 'sm:w-6xl' : 'sm:w-lg'}`}
    >
      {/* The dialog itself has no padding, so a press on it is a press beside what it holds. */}
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex shrink-0 items-center gap-2 pt-1 pr-1 pl-4">
          <h2 ref={heading} tabIndex={-1} className="line-clamp-2 min-w-0 flex-1 py-2 text-label font-bold break-words outline-none">{title}</h2>
          <IconButton name="Close" size="icon" className="self-start" onClick={onClose}><X aria-hidden /></IconButton>
        </header>
        <div className="min-h-0 overflow-y-auto px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </dialog>
  );
}
