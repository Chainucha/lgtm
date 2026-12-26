import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Choice } from '@/components/Choice.tsx';
import { Button } from '@/components/ui/button.tsx';
import { type Picture, useKept } from '../api.ts';
import { useLetterKeys } from '../shell/letterKeys.ts';
import { useMedia } from '../shell/useMedia.ts';
import { type Comparison, type Look, pickFor, pickText, pictureOf, step, UNDO } from './look.ts';

type Way = 'side' | 'flip';
type Size = Picture['size'];

export type Start = { at: number; way?: Way };
type Props = {
  comparison: Comparison;
  title: string;
  start: Start;
  outOfDate: boolean;
  mayPick: boolean;
  picked: string | null;
  busy: boolean;
  onPick: (text: string, goOn: string) => void;
  onClose: () => void;
};

const nameOf = ({ key, name }: Look) => (name ? `${key}, ${name}` : key);

function Shot({ look, size, fill = false }: { look: Look; size: Size; fill?: boolean }) {
  // A picture at another width says more than none.
  const picture = pictureOf(look, size) ?? look.pictures[0];
  if (!picture) return <p className="p-6 text-soft">No picture of {look.key}. {look.note}</p>;
  return <img src={picture.src} width={picture.width} height={picture.height} alt={`${nameOf(look)}, at ${picture.size} width`} className={`h-auto bg-panel ${fill ? 'w-full' : 'max-w-full'}`} />;
}

/** Fills the window. Side by side is for choosing between versions, and flipping in place is for seeing what changed. */
export function Compare({ comparison, title, start, outOfDate, mayPick, picked, busy, onPick, onClose }: Props) {
  const { kind, looks } = comparison;
  const wide = useMedia('(min-width: 768px)');
  const veryWide = useMedia('(min-width: 1280px)');
  const [keptWay, setKeptWay] = useKept<Way>(`compare.look.${kind}`, kind === 'versions' ? 'side' : 'flip');
  const [asked, setAsked] = useState(start.way);
  const way: Way = !wide || looks.length < 2 ? 'flip' : (asked ?? keptWay);
  const [keptSize, setSize] = useKept<Size>('compare.width', 'desktop');
  const size: Size = wide ? keptSize : 'phone';
  const [at, setAt] = useState(start.at);
  const [pair, setPair] = useState({ left: 0, right: Math.min(1, looks.length - 1) });
  const all = way === 'side' && size === 'phone' && looks.length > 2 && veryWide;

  const [letters] = useLetterKeys();

  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const place = useRef(0);
  // Closing it as a dialog, before it leaves the page, gives the focus back to what opened it.
  useLayoutEffect(() => {
    const window = dialog.current!;
    window.showModal();
    area.current!.focus();
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = '';
      window.close();
    };
  }, []);
  // Another width or way lays the pictures out differently, so the place is kept as a share of the height.
  useLayoutEffect(() => {
    area.current!.scrollTop = place.current * area.current!.scrollHeight;
  }, [way, size]);

  const setWay = (next: Way) => {
    setAsked(undefined);
    setKeptWay(next);
  };
  const go = (to: number) => (way === 'flip' ? setAt(to) : setPair(pickFor('right', to, pair)));
  const keys = (event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length === 1 && !letters) return;
    const now = way === 'flip' ? at : pair.right;
    if (event.key === 'ArrowRight') go(step(now, 1, looks.length));
    else if (event.key === 'ArrowLeft') go(step(now, -1, looks.length));
    else if (/^[1-9]$/.test(event.key) && Number(event.key) <= looks.length) go(Number(event.key) - 1);
    else if (event.key.toLowerCase() === 'w' && wide) setSize(size === 'desktop' ? 'phone' : 'desktop');
    else return;
    event.preventDefault();
  };

  const versions = (value: number, label: string, onChange: (to: number) => void) => (
    <Choice label={label} value={value} onChange={onChange} options={looks.map((look, i) => ({ value: i, text: look.key, name: nameOf(look) }))} />
  );
  const pick = (look: Look, main: boolean): ReactNode => {
    if (picked === look.key) return <span className="text-soft">Your pick</span>;
    if (!mayPick) return null;
    if (kind === 'versions') {
      return <ActButton size="sm" busy={busy} variant={main ? 'default' : 'outline'} onClick={() => onPick(pickText(look), `Anything to change in ${look.key}?`)}>Use {look.key}</ActButton>;
    }
    return look === looks[0] ? <ActButton size="sm" busy={busy} variant="outline" onClick={() => onPick(UNDO, '')}>Keep the old one</ActButton> : null;
  };

  const shown = looks[at]!;
  const tallest = Math.max(...looks.map((look) => pictureOf(look, size)?.height ?? 0));
  const columns = all ? looks.map((_, i) => i) : [pair.left, pair.right];
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-0 flex h-dvh pt-[env(safe-area-inset-top)] max-h-none w-screen max-w-none flex-col bg-page text-text"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-header px-4 py-2">
        <p className="min-w-0 flex-1 basis-40 truncate">{title}</p>
        {wide && looks.length > 1 && <Choice<Way> label="Way to compare" value={way} onChange={setWay} options={[{ value: 'side', text: 'Side by side' }, { value: 'flip', text: 'Flip' }]} />}
        {wide && <Choice<Size> label="Width" value={size} onChange={setSize} options={[{ value: 'desktop', text: 'Desktop' }, { value: 'phone', text: 'Phone' }]} />}
        <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
      </div>
      {outOfDate && <p className="px-4 py-2 text-amber">The code changed after these pictures were taken.</p>}
      {way === 'flip' && (
        <div className="flex flex-wrap items-center justify-center gap-4 px-4 py-2">
          {looks.length > 1 && versions(at, 'Version', setAt)}
          <p className="text-soft">{shown.name || (looks.length > 1 ? '' : shown.key)}</p>
          {wide && pick(shown, true)}
        </div>
      )}
      <p aria-live="polite" className="sr-only">{way === 'flip' ? nameOf(shown) : `${nameOf(looks[pair.left]!)} beside ${nameOf(looks[pair.right]!)}`}</p>
      <div
        ref={area}
        tabIndex={0}
        role="region"
        aria-label="Pictures"
        onKeyDown={keys}
        onScroll={({ currentTarget }) => {
          place.current = currentTarget.scrollTop / currentTarget.scrollHeight;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {way === 'flip' ? (
          <div className="grid justify-center">
            {looks.map((look, i) => {
              const height = pictureOf(look, size)?.height ?? 0;
              return (
                <div key={look.key} className={`[grid-area:1/1] ${i === at ? '' : 'invisible'}`}>
                  <Shot look={look} size={size} />
                  {looks.length > 1 && height > 0 && height < tallest && <p className="py-4 text-center text-soft">This version ends here.</p>}
                </div>
              );
            })}
          </div>
        ) : (
          <div className={`grid items-start gap-4 ${all ? 'auto-cols-fr grid-flow-col' : 'grid-cols-2'}`}>
            {columns.map((index, column) => {
              const look = looks[index]!;
              const side = column === 0 ? 'left' : 'right';
              return (
                <section key={all ? look.key : side} aria-label={nameOf(look)}>
                  <div className="sticky top-0 z-10 flex min-h-14 flex-wrap items-center gap-3 bg-page py-2">
                    {all || looks.length < 3 ? <span className="font-medium">{look.key}</span> : versions(index, `Version on the ${side}`, (to) => setPair(pickFor(side, to, pair)))}
                    <span className="min-w-0 flex-1 truncate text-soft">{look.name}</span>
                    {pick(look, false)}
                  </div>
                  <button
                    type="button"
                    aria-label={`Show ${nameOf(look)} at full size`}
                    onClick={() => {
                      setAt(index);
                      setAsked('flip');
                      area.current!.focus({ preventScroll: true });
                    }}
                    className={`block w-full cursor-zoom-in rounded-md border border-line focus-visible:outline-2 focus-visible:outline-ring ${size === 'phone' ? 'mx-auto max-w-[390px]' : ''}`}
                  >
                    <Shot look={look} size={size} fill />
                  </button>
                </section>
              );
            })}
          </div>
        )}
      </div>
      {/* On a phone the choice stands at the thumb. */}
      {!wide && (mayPick || picked === shown.key) && <div className="border-t border-line bg-header px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-center empty:hidden [&>button]:h-12 [&>button]:w-full">{pick(shown, true)}</div>}
      {wide && (
        <p className="px-4 py-2 text-small text-soft">
          {[looks.length > 1 && '← → other version', letters && looks.length > 1 && `1 to ${looks.length} pick one`, letters && 'W width', 'Esc close'].filter(Boolean).join(', ')}
        </p>
      )}
    </dialog>
  );
}
