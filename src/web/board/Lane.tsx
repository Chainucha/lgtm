import type { Node, NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { ALERT_TEXT } from '../words.ts';
import { AtLevel, useLevel } from './AtLevel.tsx';
import { HEAD, type Lane, type LaneBox, OLDER_HEAD, ZOOM } from './cards.ts';

export type LaneNode = Node<{ lane: Lane; box: LaneBox; toggle: (name: string) => void }, 'lane'>;

/** A lane is a fact about the cards in it. You can't move it. */
export const LaneView = memo(function LaneView({ data: { lane, box, toggle } }: NodeProps<LaneNode>) {
  const level = useLevel();
  const zoom = ZOOM[level];
  const far = level === 'far';
  const needsYou = lane.alert !== 'grey';
  const fold = lane.canFold && (
    <Button variant="ghost" size={far ? 'xs' : 'sm'} aria-expanded={!lane.hidden} onClick={() => toggle(lane.key)} className={`nopan pointer-events-auto ml-auto text-dim ${far ? 'text-[13px]' : ''}`}>
      {lane.hidden ? `Show ${lane.hidden} more` : 'Show fewer'}
    </Button>
  );
  return (
    <AtLevel width={box.width} height={box.height}>
      <section aria-label={lane.name} className="lane-in relative size-full rounded-xl bg-well">
        <header style={{ height: HEAD * zoom }} className={`flex items-center gap-2 ${far ? 'px-2' : 'px-4'}`}>
          <h2 className={`truncate font-bold ${far ? 'text-[15px] leading-[21px]' : 'text-[17px] leading-[23px]'}`}>{lane.name}</h2>
          {(!far || needsYou) && <span className={`shrink-0 text-[13px] ${needsYou ? ALERT_TEXT[lane.alert] : 'text-dim'}`}>{lane.note}</span>}
          {box.olderAt === null && fold}
        </header>
        {box.olderAt !== null && (
          <div style={{ top: box.olderAt * zoom, height: OLDER_HEAD * zoom }} className={`absolute inset-x-0 flex items-center text-[13px] text-dim ${far ? 'px-2' : 'px-4'}`}>
            {lane.older} older{fold}
          </div>
        )}
        {/* The empty place of a card that you moved somewhere else. */}
        {box.slots.map(({ x, y, width, height }, i) => (
          <div key={lane.cards[i]!.key} aria-hidden className="slot absolute rounded-lg border border-dashed border-line" style={{ left: x * zoom, top: y * zoom, width: width * zoom, height: height * zoom }} />
        ))}
      </section>
    </AtLevel>
  );
});
