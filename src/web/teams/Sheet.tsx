import { type ReactNode, useLayoutEffect, useRef } from 'react';

type Props = { label: string; full?: boolean; onClose: () => void; children: ReactNode };

/** A native dialog. The browser keeps the focus inside and gives it back at the end. */
export function Sheet({ label, full = false, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const own = dialog.current!;
    own.showModal();
    return () => own.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => (event.preventDefault(), onClose())}
      className={`bg-panel text-text ${full ? 'm-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto' : 'm-auto w-md max-w-[calc(100vw-2rem)] rounded-xl border border-line p-6 shadow-float backdrop:bg-black/50'}`}
    >
      {children}
    </dialog>
  );
}
