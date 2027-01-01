import { Columns2 } from 'lucide-react';
import { useLayoutEffect, useState } from 'react';
import { Choice } from '@/components/Choice.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { Box } from '../../core/proof.ts';
import type { Picture } from '../api.ts';
import { useArrows } from '../shell/letterKeys.ts';
import { Arrow } from '../shell/StepRow.tsx';
import { useMedia } from '../shell/useMedia.ts';
import { useWidth } from '../shell/useWidth.ts';
import type { Start } from './Compare.tsx';
import { boxesIn, type Comparison, deletedText, differenceFrom, type Look, pictureAt, pictureOf, startOf, step } from './look.ts';
import { Marks, MarksButton, useMarks } from './Marks.tsx';
import { Saw, Says } from './Says.tsx';
import { useFlip } from './useFlip.ts';

type Size = Picture['size'];
type Props<Kind> = {
  comparison: Extract<Comparison, { kind: Kind }>;
  picked: string | null;
  calm: boolean;
  /** More stands beside it, so it needs a name. */
  titled: boolean;
  /** It stands in a frame that says whose it is, the claims have their own, and the arrow keys go through the looks. */
  onBoard: boolean;
  onOpen: (start: Start) => void;
};

/** "2, Type the code". What lgtm saw itself has no name, because the worker chose it, and then it is "Step 2". */
const nameOf = ({ key, name }: Look, kind: 'Step' | 'Version') => (name ? `${key}, ${name}` : `${kind} ${key}`);
const Title = ({ text }: { text: string }) => <h3 className="text-label font-bold break-words">{text}</h3>;

const SIZES: { value: Size; text: string }[] = [{ value: 'desktop', text: 'Computer' }, { value: 'phone', text: 'Phone' }];

/** A phone shows what a phone would see. Elsewhere you choose. */
function useSize(looks: Look[]) {
  const wide = useMedia('(min-width: 640px)');
  const [size, setSize] = useState<Size>('desktop');
  const both = looks.some((look) => pictureOf(look, 'phone') && pictureOf(look, 'desktop'));
  return { size: wide ? size : 'phone', switcher: wide && both && <Choice label="Width" value={size} onChange={setSize} options={SIZES} /> } as const;
}

type ShotProps = {
  looks: Look[];
  at: number;
  size: Size;
  name: string;
  /** What changed on the last look. */
  boxes?: Box[];
  /** How far down the page it begins. */
  start?: number;
  /** It is the first thing to look at. */
  first?: boolean;
  onOpen: () => void;
};

function Shot(props: ShotProps) {
  const { looks, at, size, first = false } = props;
  const look = looks[at]!;
  if (pictureAt(look, size)) return <Preview {...props} />;
  return <p {...(first && { 'data-proof': '' })} className={`flex h-[calc(var(--room,40dvh)-var(--above,0rem))] min-h-60 items-center justify-center rounded-lg border border-line p-6 text-center ${look.deletedAt === undefined ? 'text-amber' : 'text-soft'}`}>{look.deletedAt === undefined ? `No picture. ${look.note}` : deletedText(look.deletedAt)}</p>;
}

/** The part of a picture that fits. All looks are on the page, so a change does not blink. */
function Preview({ looks, at, size, name, boxes = [], start = 0, first = false, onOpen }: ShotProps) {
  const { ref, width } = useWidth<HTMLSpanElement>();
  const picture = pictureAt(looks[at]!, size)!;
  useLayoutEffect(() => {
    ref.current!.parentElement!.scrollTop = (start * ref.current!.clientWidth) / picture.width;
  }, [start, width, picture.width]);
  return (
    <button {...(first && { 'data-proof': '' })} type="button" aria-label={`See all of ${name}`} onClick={onOpen} className="block w-full cursor-zoom-in overflow-hidden rounded-lg border border-line bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <span data-crop className="block max-h-[max(15rem,var(--room,40dvh)-var(--above,0rem))] overflow-hidden max-sm:[@media(height<45rem)]:max-h-60">
        <span ref={ref} className={`mx-auto grid ${picture.size === 'phone' ? 'max-w-[390px]' : ''}`}>
          {looks.map((look, i) => {
            const one = pictureAt(look, size);
            return one && (
              <span key={look.key} className={`relative self-start [grid-area:1/1] ${i === at ? '' : 'invisible'}`}>
                <img src={one.src} width={one.width} height={one.height} alt="" className="h-auto w-full" />
                {i === looks.length - 1 && <Marks boxes={boxes} picture={one} />}
              </span>
            );
          })}
        </span>
      </span>
    </button>
  );
}

/** A page as it is now. You flip to how it was in the same place. */
export function Page({ comparison: { looks, shown, title }, picked, calm, titled, onBoard, onOpen }: Props<'page'>) {
  const { size, switcher } = useSize(looks);
  const { at, against, go } = useFlip(looks);
  const [marksOn] = useMarks();
  const turns = looks.length > 1;
  useArrows(onBoard && turns ? (by) => go(step(at, by, looks.length)) : null);
  const difference = differenceFrom(shown, against, size);
  const boxes = boxesIn(difference);
  return (
    <div className="space-y-3">
      {titled && <Title text={`Page ${title}`} />}
      <Says looks={looks.slice(-1)} at={0} calm={calm} onBoard={onBoard}><Saw shown={shown} difference={difference} against={against} calm={calm} /></Says>
      <Shot looks={looks} at={at} size={size} name={`${title}, ${looks[at]!.key}`} boxes={marksOn ? boxes : []} start={startOf(shown, against, size)} first onOpen={() => onOpen({ at, against })} />
      {/* Under the picture, so the picture starts high and the switch is near the thumb. */}
      {(turns || switcher) && (
        <div className="flex flex-wrap gap-3">
          {turns && <Choice label="Before and now" className="max-sm:w-full" value={at} onChange={go} options={looks.map(({ key }, i) => ({ value: i, text: key }))} />}
          {switcher}
        </div>
      )}
      <div className="flex items-center gap-3">
        <p className="min-w-0 text-small break-words text-soft max-sm:flex-1">{!titled && `Page ${title}. `}{picked ? 'You keep the old one.' : shown.deletedAt === undefined && 'Press to see all of it.'}</p>
        {boxes.length > 0 && <MarksButton />}
      </div>
    </div>
  );
}

/** A small picture with its letter or number in the corner. */
function Small({ look, size, chosen }: { look: Look; size: Size; chosen: boolean }) {
  const picture = pictureAt(look, size);
  return (
    <span className={`relative block h-[74px] overflow-hidden rounded-md bg-well group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-ring sm:h-30 ${chosen ? 'outline-2 outline-text' : 'opacity-70 group-hover:opacity-100'}`}>
      {picture && <img src={picture.src} alt="" className="size-full object-cover object-left-top" />}
      <span className="absolute bottom-1 left-1 flex size-6 items-center justify-center rounded-sm bg-header text-small text-text">{look.key}</span>
    </span>
  );
}

const SMALL = 'group min-w-0 cursor-pointer rounded-md text-left outline-none';
const STRIP = '-mx-1 -mt-1 overflow-x-auto p-1';

/** The moments of a flow in their order. There is nothing to choose, so it only shows them. */
export function Steps({ comparison: { looks, title }, calm, titled, onBoard, onOpen }: Props<'steps'>) {
  const [at, setAt] = useState(0);
  const { size, switcher } = useSize(looks);
  const many = looks.length > 1;
  useArrows(onBoard && many ? (by) => setAt(step(at, by, looks.length)) : null);
  const shown = looks[at]!;
  const name = many || !shown.name ? nameOf(shown, 'Step') : shown.name;
  return (
    <div className={`space-y-3 ${many ? 'lg:[--above:10rem]' : ''}`}>
      {titled && <Title text={title} />}
      {many && (
        <ol data-proof aria-label="Steps" className={`flex ${STRIP}`}>
          {looks.map((look, i) => (
            // Each picture gets the same room, and the arrow stands before it.
            <li key={look.key} className={`relative flex items-start grow ${i ? 'min-w-24 basis-6 pl-6' : 'min-w-18 basis-0'}`}>
              {i > 0 && <span className="absolute top-0 left-1 flex h-[74px] items-center sm:h-30"><Arrow width={16} /></span>}
              <button type="button" aria-pressed={i === at} aria-label={look.name ? `Step ${nameOf(look, 'Step')}` : nameOf(look, 'Step')} onClick={() => setAt(i)} className={`${SMALL} w-full`}>
                <Small look={look} size={size} chosen={i === at} />
                {look.name && <span className={`mt-1 line-clamp-2 text-small break-words ${i === at ? '' : 'text-soft'}`}>{look.name}</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
      <Says looks={looks} at={at} calm={calm} onBoard={onBoard} />
      <Shot looks={looks} at={at} size={size} name={many && shown.name ? `step ${name}` : name} first={!many} onOpen={() => onOpen({ at })} />
      <div className="flex min-h-11 items-center gap-3">
        <p aria-live="polite" className="min-w-0 flex-1 break-words">{name}</p>
        {switcher}
      </div>
    </div>
  );
}

type VersionsProps = Props<'versions'> & { at: number; onLook: (at: number) => void };

/** The small pictures are the switch, so you see all versions at once and one of them large. */
export function Versions({ comparison: { looks, title }, at, onLook, picked, calm, titled, onBoard, onOpen }: VersionsProps) {
  const { size, switcher } = useSize(looks);
  const wide = useMedia('(min-width: 1024px)');
  useArrows(onBoard ? (by) => onLook(step(at, by, looks.length)) : null);
  const shown = looks[at]!;
  return (
    <div className="space-y-3 lg:[--above:8rem]">
      {titled && <Title text={title} />}
      <div data-proof role="group" aria-label="Versions" className={`grid auto-cols-[minmax(4rem,1fr)] grid-flow-col gap-2 ${STRIP}`}>
        {looks.map((look, i) => <button key={look.key} type="button" aria-pressed={i === at} aria-label={nameOf(look, 'Version')} onClick={() => onLook(i)} className={SMALL}><Small look={look} size={size} chosen={i === at} /></button>)}
      </div>
      <Says looks={looks} at={at} calm={calm} onBoard={onBoard} />
      <Shot looks={looks} at={at} size={size} name={nameOf(shown, 'Version')} onOpen={() => onOpen({ at })} />
      <div className="flex min-h-11 flex-wrap items-center gap-x-3">
        <p aria-live="polite" className="min-w-32 flex-1 break-words">{nameOf(shown, 'Version')}{picked === shown.key && <span className="text-soft">. Your pick</span>}</p>
        {switcher}
        {wide && looks.some(({ pictures }) => pictures.length > 0) && <Button variant="outline" onClick={() => onOpen({ at, way: 'side' })}><Columns2 aria-hidden />Compare side by side</Button>}
      </div>
    </div>
  );
}
