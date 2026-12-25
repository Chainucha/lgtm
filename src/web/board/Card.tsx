import type { Node, NodeProps } from '@xyflow/react';
import { Lock } from 'lucide-react';
import { memo } from 'react';
import { StatusMark } from '../shell/StatusMark.tsx';
import { StepTrack } from '../shell/StepTrack.tsx';
import { Time } from '../SessionRow.tsx';
import { heardFrom } from '../words.ts';
import { lines } from '../work.ts';
import { Actions } from './Actions.tsx';
import { AtLevel, useLevel } from './AtLevel.tsx';
import { type Card, isPrivate, type Level, shortOf, sizeOf } from './cards.ts';

export type CardData = { card: Card; now: number; found: boolean; opened: boolean; stop: boolean; inProject: boolean; onOpen: (key: string) => void };
export type CardNode = Node<CardData, 'card'>;

/** The lane already says the project, so the card does not say it again. */
export function placeOf({ item }: Card, inProject: boolean): string {
  const own = item.kind === 'task' ? `task ${item.task.id}` : item.session.branch || item.session.workspace;
  return [inProject ? '' : item.project, own].filter(Boolean).join(', ');
}

/** The space above the letters is for Thai vowels, which the cut-off would remove. */
function Title({ data, size, cut }: { data: CardData; size: string; cut: string }) {
  const { card, stop, onOpen } = data;
  return (
    <h3 className={size}>
      <button
        type="button"
        data-title
        tabIndex={stop ? 0 : -1}
        aria-haspopup="dialog"
        aria-expanded={data.opened}
        aria-label={`${card.title}. ${card.status}. ${card.item.project}.`}
        onClick={() => onOpen(card.key)}
        className="block w-full cursor-pointer text-left outline-none after:absolute after:inset-0"
      >
        <span className={`-mt-1 pt-1 break-words ${cut}`}>
          {isPrivate(card.item) && <Lock aria-hidden className="mr-1.5 inline size-3.5 align-[-2px]" />}
          {card.title}
        </span>
      </button>
    </h3>
  );
}

export const newsOf = (card: Card) => (card.alert !== 'grey' || card.mark === 'finished' ? 'font-bold' : card.mark === 'waiting' ? 'font-medium text-soft' : 'font-medium');

function Live({ data, level }: { data: CardData; level: Level }) {
  const { card, now, inProject } = data;
  const task = card.item.kind === 'task' ? card.item.task : null;
  const session = card.item.kind === 'session' ? card.item.session : null;
  if (level === 'far') {
    return (
      <div className="flex h-full flex-col px-2.5 py-1.5">
        <StatusMark mark={card.mark} alert={card.alert} text={shortOf(card)} />
        <Title data={data} size={`text-[13px] leading-[17px] ${newsOf(card)}`} cut="line-clamp-3" />
        {task && <div className="mt-auto pb-0.5"><StepTrack steps={task.steps} /></div>}
      </div>
    );
  }
  const close = level === 'close';
  return (
    <div className={`flex h-full flex-col gap-1.5 ${close ? 'p-5' : 'p-4'}`}>
      <div className="flex items-center justify-between gap-3">
        <StatusMark mark={card.mark} alert={card.alert} text={card.status} />
        <Time at={card.item.at} now={now} className="text-dim" />
      </div>
      <Title data={data} size={`${close ? 'text-[20px] leading-[26px]' : 'text-[17px] leading-[23px]'} ${newsOf(card)}`} cut="line-clamp-2" />
      {close && session?.asked && session.said
        ? <Said asked={session.asked} said={session.said} />
        : <p className={`text-[15px] leading-[21px] break-words text-soft ${task && !close ? 'line-clamp-1' : 'line-clamp-3'}`}>{card.about}</p>}
      <div className="mt-auto space-y-2">
        {task && <StepTrack steps={task.steps} named={close} />}
        {close && <div className="nodrag relative z-10 flex w-fit items-center gap-2"><Actions card={card} loud={card.alert !== 'grey'} /></div>}
        {!close && (
          <p className="flex justify-between gap-3 text-[13px] leading-[18px] text-dim">
            <span className="truncate">{placeOf(card, inProject)}</span>
            {task?.heardAt && task.open && <span className="shrink-0 first-letter:uppercase">{heardFrom(task.heardAt, now)}</span>}
          </p>
        )}
      </div>
    </div>
  );
}

const Said = ({ asked, said }: { asked: string; said: string }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[15px] leading-[21px] text-soft">
    <dt className="text-dim">You asked</dt><dd className="line-clamp-2 break-words">{lines(asked).join(' ')}</dd>
    <dt className="text-dim">It said</dt><dd className="line-clamp-2 break-words">{lines(said).slice(-2).join(' ')}</dd>
  </dl>
);

function Older({ data, level }: { data: CardData; level: Level }) {
  const { card, now, inProject } = data;
  // The lane says "older" once, so only a status with news shows here.
  const status = card.status === 'Looked at' ? '' : shortOf(card);
  if (level === 'far') {
    return (
      <div className="px-2.5 py-1">
        <Title data={data} size="text-[13px] leading-[17px] text-soft" cut="block truncate" />
        <p className="flex justify-between gap-2 text-[13px] leading-[17px] text-dim"><span className="truncate">{status}</span><Time at={card.item.at} now={now} className="text-dim" /></p>
      </div>
    );
  }
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <Title data={data} size="min-w-0 text-[15px] leading-[21px] font-medium text-soft" cut={card.about ? 'block truncate' : 'line-clamp-2'} />
        <Time at={card.item.at} now={now} className="text-dim" />
      </div>
      <p className="line-clamp-2 text-[13px] leading-[18px] break-words text-dim">{status && <span className="text-soft">{status}. </span>}{card.about}</p>
      {level === 'close' && <p className="mt-2 truncate text-[13px] leading-[18px] text-dim">{placeOf(card, inProject)}</p>}
    </div>
  );
}

export const frameOf = ({ alert, small }: Card) => (alert === 'red' ? 'border-2 border-red bg-raised shadow-card' : alert === 'amber' ? 'border-2 border-amber bg-raised shadow-card' : small ? 'border border-transparent bg-quiet' : 'border border-faint bg-raised shadow-card');

export const CardView = memo(function CardView({ data, dragging }: NodeProps<CardNode>) {
  const level = useLevel();
  const { card, found, opened } = data;
  const Inside = card.small ? Older : Live;
  return (
    <AtLevel {...sizeOf(card)}>
      <article
        className={`card-in relative size-full overflow-hidden rounded-lg transition-[background-color,box-shadow,scale] duration-120 hover:bg-lift has-[[data-title]:focus-visible]:outline-2 has-[[data-title]:focus-visible]:outline-offset-2 has-[[data-title]:focus-visible]:outline-ring ${frameOf(card)} ${opened ? 'bg-lift' : ''} ${found ? 'found outline-4 outline-ring' : ''} ${dragging ? 'scale-102 bg-lift shadow-float' : ''}`}
      >
        <Inside data={data} level={level} />
      </article>
    </AtLevel>
  );
});
