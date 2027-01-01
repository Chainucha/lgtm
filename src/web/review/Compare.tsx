import { ArrowDown } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Choice } from '@/components/Choice.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { Box } from '../../core/proof.ts';
import { type Picture, useKept } from '../api.ts';
import { useLetterKeys } from '../shell/letterKeys.ts';
import { useMedia } from '../shell/useMedia.ts';
import { BEFORE, boxesIn, type Comparison, deletedText, differenceFrom, type Look, NOW, pickFor, pickText, pictureAt, pictureOf, step, UNDO } from './look.ts';
import { Marks, MarksButton, useMarks } from './Marks.tsx';
import { useFlip } from './useFlip.ts';

type Way = 'side' | 'flip';
type Size = Picture['size'];

/** `against` is the older look that the marks are compared with. */
export type Start = { at: number; way?: Way; against?: string };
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

/** What one of them is called. */
const ONE = { versions: 'version', steps: 'step', page: 'picture' };
/** What stays free above an area that you go to. The name of a column lies over the top. */
const ABOVE_AREA = 88;

type ShotProps = { look: Look; size: Size; fill?: boolean; boxes?: Box[]; current?: number | undefined };
function Shot({ look, size, fill = false, boxes = [], current }: ShotProps) {
  const picture = pictureAt(look, size);
  if (!picture) return <p className="p-6 text-soft">{look.deletedAt === undefined ? `No picture of ${look.key}. ${look.note}` : deletedText(look.deletedAt)}</p>;
  return (
    <span className="relative mx-auto block bg-panel" style={fill ? undefined : { maxWidth: picture.width }}>
      <img src={picture.src} width={picture.width} height={picture.height} alt={`${nameOf(look)}, at ${picture.size} width`} className="h-auto w-full" />
      <Marks boxes={boxes} picture={picture} current={current} />
    </span>
  );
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
  const { at, against, go: flipTo } = useFlip(looks, start);
  const [pair, setPair] = useState({ left: 0, right: kind === 'page' ? looks.length - 1 : Math.min(1, looks.length - 1) });
  const all = way === 'side' && size === 'phone' && looks.length > 2 && veryWide;

  const [letters] = useLetterKeys();
  const [marksOn] = useMarks();

  // Beside each other, "Now" is compared with the look in the other column. Two older looks have no marks.
  const beside = [looks[pair.left]!.key, looks[pair.right]!.key];
  const older = way === 'flip' || all ? against : beside.includes(NOW) ? beside.find((key) => key !== NOW) : undefined;
  const boxes = kind === 'page' && older ? boxesIn(differenceFrom(comparison.shown, older, size)) : [];
  const about = `${older} ${size}`;
  const [visited, setVisited] = useState({ about, at: 0 });
  const current = visited.about === about ? visited.at : 0;
  const marksOf = ({ key }: Look) => (marksOn && key === NOW ? { boxes, current: boxes.length > 1 ? current : undefined } : {});

  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const place = useRef(0);
  const showArea = (index: number) => {
    const [view, mark] = [area.current!, area.current!.querySelectorAll('[data-mark]')[index]];
    if (!mark) return;
    view.scrollTop += mark.getBoundingClientRect().top - view.getBoundingClientRect().top - ABOVE_AREA;
    place.current = view.scrollTop / view.scrollHeight;
  };
  // Closing it as a dialog, before it leaves the page, gives the focus back to what opened it.
  useLayoutEffect(() => {
    const window = dialog.current!;
    window.showModal();
    area.current!.focus();
    showArea(0);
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
  const go = (to: number) => (way === 'flip' ? flipTo(to) : setPair(pickFor('right', to, pair)));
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
    return look.key === BEFORE ? <ActButton size="sm" busy={busy} variant="outline" onClick={() => onPick(UNDO, '')}>Keep the old one</ActButton> : null;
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
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-2">
          {looks.length > 1 && versions(at, kind === 'steps' ? 'Step' : kind === 'page' ? 'Before and now' : 'Version', flipTo)}
          {(shown.name || looks.length === 1) && <p className="text-soft">{shown.name || shown.key}</p>}
          {wide && pick(shown, true)}
        </div>
      )}
      {boxes.length > 0 && (
        <div className="flex items-center justify-center gap-2 px-4 pb-2">
          <MarksButton />
          {marksOn && boxes.length > 1 && (
            <Button
              variant="outline"
              onClick={() => {
                const next = step(current, 1, boxes.length);
                setVisited({ about, at: next });
                showArea(next);
              }}
            >
              Next area<span className="text-soft tabular-nums">{current + 1} of {boxes.length}</span><ArrowDown aria-hidden />
            </Button>
          )}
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
          <div className="grid grid-cols-1">
            {looks.map((look, i) => {
              const height = pictureOf(look, size)?.height ?? 0;
              return (
                <div key={look.key} className={`[grid-area:1/1] ${i === at ? '' : 'invisible'}`}>
                  <Shot look={look} size={size} {...marksOf(look)} />
                  {looks.length > 1 && height > 0 && height < tallest && <p className="py-4 text-center text-soft">This {ONE[kind]} ends here.</p>}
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
                      flipTo(index);
                      setAsked('flip');
                      area.current!.focus({ preventScroll: true });
                    }}
                    className={`block w-full cursor-zoom-in rounded-md border border-line focus-visible:outline-2 focus-visible:outline-ring ${size === 'phone' ? 'mx-auto max-w-[390px]' : ''}`}
                  >
                    <Shot look={look} size={size} fill {...marksOf(look)} />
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
          {[looks.length > 1 && `← → other ${ONE[kind]}`, letters && looks.length > 1 && `1 to ${looks.length} pick one`, letters && 'W width', 'Esc close'].filter(Boolean).join(', ')}
        </p>
      )}
    </dialog>
  );
}
