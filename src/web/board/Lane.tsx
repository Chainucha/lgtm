import type { Node, NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { AtLevel, useLevel } from './AtLevel.tsx';
import { FOLD_HEAD, HEAD, type Lane, type LaneBox, ZOOM } from './cards.ts';

export type LaneNode = Node<{ lane: Lane; box: LaneBox; toggle: (name: string) => void }, 'lane'>;

/** A lane is a fact about the cards in it. You can't move it. */
export const LaneView = memo(function LaneView({ data: { lane, box, toggle } }: NodeProps<LaneNode>) {
  const level = useLevel();
  const zoom = ZOOM[level];
  const far = level === 'far';
  const fold = lane.canFold && (
    <Button variant="ghost" size={far ? 'xs' : 'sm'} aria-expanded={!lane.hidden} onClick={() => toggle(lane.key)} className={`nopan pointer-events-auto text-dim ${far ? 'text-[13px]' : ''} ${box.foldAt === null ? 'ml-auto' : ''}`}>
      {lane.hidden ? `Show ${lane.hidden} older` : 'Show fewer'}
    </Button>
  );
  return (
    <AtLevel width={box.width} height={box.height}>
      <section aria-label={`${lane.name}, ${lane.note}`} className="lane-in relative size-full rounded-xl bg-well">
        <header style={{ height: HEAD * zoom }} className={`flex items-center gap-2 ${far ? 'px-2' : 'px-4'}`}>
          <h2 className={`truncate font-bold ${far ? 'text-[15px] leading-[21px]' : 'text-[17px] leading-[23px]'}`}>{lane.name}</h2>
          {box.foldAt === null && fold}
        </header>
        {box.foldAt !== null && <div style={{ top: box.foldAt * zoom, height: FOLD_HEAD * zoom }} className={`absolute inset-x-0 flex items-center ${far ? 'px-0.5' : 'px-1'}`}>{fold}</div>}
        {/* The empty place of a card that you moved somewhere else. */}
        {box.slots.map(({ x, y, width, height }, i) => (
          <div key={lane.cards[i]!.key} aria-hidden className="slot absolute rounded-lg outline-1 -outline-offset-2 outline-line outline-dashed" style={{ left: x * zoom, top: y * zoom, width: width * zoom, height: height * zoom }} />
        ))}
      </section>
    </AtLevel>
  );
});
