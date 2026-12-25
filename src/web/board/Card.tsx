import { type Node, type NodeProps, useViewportStore } from '@xyflow/react';
import { memo } from 'react';
import type { StepLine } from '../../server/review.ts';
import { ShowSessionTerminal, ShowTaskTerminal } from '../ShowTerminal.tsx';
import { Time } from '../SessionRow.tsx';
import { ALERT_TEXT } from '../words.ts';
import { type Card, type Level, levelAt } from './cards.ts';

export type CardNode = Node<{ card: Card; now: number; found: boolean; where: string }, 'card'>;

export const useLevel = (): Level => useViewportStore((state) => levelAt(state.transform[2]));

function StepTrack({ steps, close }: { steps: StepLine[]; close: boolean }) {
  const at = steps.findIndex(({ state }) => state === 'now');
  const step = steps[at];
  return (
    <div role="img" aria-label={step ? `Step ${at + 1} of ${steps.length}: ${step.name}` : 'All steps are done'}>
      <ol aria-hidden className="flex gap-1">
        {steps.map(({ name, state }) => (
          <li key={name} className="min-w-0 flex-1">
            <span className={`block h-1 rounded-full ${state === 'past' ? 'bg-input' : state === 'now' ? 'bg-text' : 'bg-faint'}`} />
            {close && <span className={`mt-1 block truncate text-[10px] ${state === 'now' ? 'text-text' : 'text-soft'}`}>{name}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export const CardView = memo(function CardView({ data: { card, now, found, where }, selected, dragging }: NodeProps<CardNode>) {
  const level = useLevel();
  const { item, alert, status, title, about, group } = card;
  const loud = alert !== 'grey';
  const task = item.kind === 'task' ? item.task : null;
  const open = item.kind === 'session' ? item.session.open : task!.open && !!item.session?.open;
  return (
    <article
      className={`flex size-full flex-col gap-2 rounded-xl border p-4 transition-shadow ${loud ? (alert === 'red' ? 'border-2 border-red bg-card-loud' : 'border-2 border-amber bg-card-loud') : group === 'older' ? 'border-faint bg-panel text-soft' : 'border-line bg-card'} ${selected || found ? 'outline-3 outline-offset-2 outline-ring' : ''} ${dragging ? 'shadow-lifted' : loud ? 'shadow-card' : ''}`}
    >
      <p className={`flex items-center gap-2 font-medium ${ALERT_TEXT[alert]} ${level === 'far' ? 'text-[22px]' : 'text-[13px]'}`}>
        <span className="truncate">{status}</span>
        {level !== 'far' && <span className="ml-auto"><Time at={item.at} now={now} /></span>}
      </p>
      <h3 className={`font-medium break-words ${group === 'older' ? 'text-soft' : 'text-text'} ${level === 'far' ? 'line-clamp-3 text-[27px] leading-[1.2]' : level === 'middle' ? 'line-clamp-2 text-[17px] leading-snug' : 'line-clamp-2 text-[14px] leading-snug'}`}>
        {task ? <a href={`#/task/${task.id}`} draggable={false} className="focus-visible:outline-2 focus-visible:outline-ring">{title}</a> : title}
      </h3>
      {level !== 'far' && (
        <>
          <p className={`text-soft ${level === 'close' ? 'line-clamp-3 text-[11px]' : 'line-clamp-1 text-[13px]'}`}>{about}</p>
          <div className="mt-auto space-y-2">
            {task && <StepTrack steps={task.steps} close={level === 'close'} />}
            <div className="flex items-center gap-2 text-[13px] text-soft">
              <span className="truncate">{where}</span>
              {open && <span className="nodrag ml-auto">{task ? <ShowTaskTerminal task={task.id} /> : <ShowSessionTerminal id={item.key} />}</span>}
            </div>
          </div>
        </>
      )}
    </article>
  );
});
