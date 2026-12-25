import type { Node, NodeProps } from '@xyflow/react';
import { memo, type MouseEvent } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { TaskLine } from '../api.ts';
import { AtLevel, useLevel } from '../board/AtLevel.tsx';
import { frameOf, newsOf } from '../board/Card.tsx';
import { type Card, shortOf, ZOOM } from '../board/cards.ts';
import { StatusMark } from '../shell/StatusMark.tsx';
import { StepTrack } from '../shell/StepTrack.tsx';
import { ALERT_TEXT } from '../words.ts';
import { type GraphLane, HEAD, LABEL, type Line, NODE, SINGLE } from './layout.ts';

export type TaskNode = Node<{ task: TaskLine; card: Card; single: boolean; name: string; look: 'normal' | 'chosen' | 'linked' | 'faded'; stop: boolean; onPick: (id: number, byKey: boolean) => void }, 'card'>;
export type LaneNode = Node<{ lane: GraphLane; needs: number; red: boolean; toggle: (name: string) => void }, 'lane'>;
export type LinesNode = Node<{ lines: Line[]; chosen: number[] }, 'lines'>;

export const TaskView = memo(function TaskView({ data: { task, card, single, name, look, stop, onPick } }: NodeProps<TaskNode>) {
  const level = useLevel();
  const far = level === 'far';
  const faded = look === 'faded';
  const frame = look === 'chosen' ? `${frameOf(card)} border-ring bg-lift ring-2 ring-ring` : look === 'linked' ? `${frameOf(card)} ${card.alert === 'grey' ? 'border-ring' : ''}` : faded ? 'border border-faint bg-quiet' : frameOf(card);
  const title = `${single && !far ? 'text-[15px] leading-[21px]' : far ? 'text-[13px] leading-[17px]' : level === 'close' ? 'text-[20px] leading-[26px]' : 'text-[17px] leading-[23px]'} ${faded ? 'text-soft' : newsOf(card)}`;
  return (
    <AtLevel {...(single ? SINGLE : NODE)}>
      <button
        type="button"
        data-title
        tabIndex={stop ? 0 : -1}
        aria-pressed={look === 'chosen'}
        aria-label={name}
        onClick={(event: MouseEvent) => onPick(task.id, event.detail === 0)}
        className={`flex size-full cursor-pointer flex-col overflow-hidden rounded-lg text-left transition-colors duration-150 hover:bg-lift focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring ${far ? (single ? 'px-2 py-0.5' : 'px-2 py-1') : level === 'close' ? 'p-5' : 'p-3'} ${frame}`}
      >
        <span className="flex w-full items-center justify-between gap-2">
          <StatusMark mark={card.mark} alert={card.alert} text={far ? shortOf(card) : card.status} />
          {!far && <span className="shrink-0 text-[13px] leading-[18px] text-dim">task {task.id}</span>}
        </span>
        <span className={`${far && single ? '-mt-1' : '-mt-0.5'} pt-1 break-words ${far && single ? 'line-clamp-1' : 'line-clamp-2'} ${title}`}>{task.title}</span>
        {!far && !single && <span className="mt-auto block w-full"><StepTrack steps={task.steps} named={level === 'close'} /></span>}
      </button>
    </AtLevel>
  );
});

export const LaneView = memo(function LaneView({ data: { lane, needs, red, toggle } }: NodeProps<LaneNode>) {
  const level = useLevel();
  const zoom = ZOOM[level];
  const far = level === 'far';
  return (
    <AtLevel width={lane.width} height={lane.height}>
      <section aria-label={lane.name} className="relative size-full rounded-xl bg-well">
        <header style={{ height: HEAD * zoom }} className={`flex items-center gap-2 ${far ? 'px-2' : 'px-4'}`}>
          <h2 className={`truncate font-bold ${far ? 'text-[15px] leading-[21px]' : 'text-[17px] leading-[23px]'}`}>{lane.name}</h2>
          {needs > 0 && <span className={`text-[13px] ${ALERT_TEXT[red ? 'red' : 'amber']}`}>{needs === 1 ? '1 needs you' : `${needs} need you`}</span>}
          {lane.canFold && (
            <Button variant="ghost" size={far ? 'xs' : 'sm'} aria-expanded={!lane.hidden} onClick={() => toggle(lane.name)} className="nopan pointer-events-auto ml-auto text-[13px] text-dim">
              {lane.hidden ? `Show ${lane.hidden} more` : 'Show fewer'}
            </Button>
          )}
        </header>
        {lane.singlesAt !== null && <p style={{ top: lane.singlesAt * zoom, height: LABEL * zoom }} className={`absolute flex items-center text-[13px] text-dim ${far ? 'left-2' : 'left-4'}`}>Not linked</p>}
      </section>
    </AtLevel>
  );
});

const Head = ({ x, y, size }: { x: number; y: number; size: number }) => <path d={`M${x - size} ${y - size}L${x} ${y}L${x - size} ${y + size}`} strokeDasharray="none" />;

/** All lines in one picture. How a line looks depends only on the task it starts from. */
export const LinesView = memo(function LinesView({ data: { lines, chosen }, width, height }: NodeProps<LinesNode>) {
  const zoom = ZOOM[useLevel()];
  const chain = new Set(chosen);
  const isLit = ({ from, to }: Line) => chain.has(from) && chain.has(to);
  return (
    <svg aria-hidden width={width} height={height} className="pointer-events-none overflow-visible" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {[...lines].sort((a, b) => Number(isLit(a)) - Number(isLit(b))).map((line) => {
        const lit = isLit(line);
        const [start, end] = [line.points[0]!, line.points.at(-1)!];
        const cross = 5 / zoom;
        return (
          <g key={`${line.from}-${line.to}`} className={`transition-[stroke] duration-150 ${lit ? 'stroke-primary' : 'stroke-input'}`} strokeWidth={(lit ? 2.5 : 2) / zoom} strokeDasharray={line.kind === 'ready' ? undefined : `${6 / zoom} ${6 / zoom}`}>
            <path d={line.path} />
            <Head x={end.x - 1} y={end.y} size={5 / zoom} />
            {line.kind === 'never' && (
              <g transform={`translate(${start.x + 12} ${start.y})`} strokeDasharray="none" className="stroke-amber">
                <circle r={7 / zoom} className="fill-well stroke-none" />
                <path d={`M${-cross} ${-cross}L${cross} ${cross}M${-cross} ${cross}L${cross} ${-cross}`} />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
});
