import type { Node, NodeProps } from '@xyflow/react';
import { Lock } from 'lucide-react';
import { memo } from 'react';
import { StatusMark } from '../shell/StatusMark.tsx';
import { StepTrack } from '../shell/StepTrack.tsx';
import { Time } from '../SessionRow.tsx';
import { lines } from '../work.ts';
import { Actions } from './Actions.tsx';
import { AtLevel, useLevel } from './AtLevel.tsx';
import { type Card, isPrivate, type Level, shortOf, sizeOf } from './cards.ts';

export type CardData = { card: Card; now: number; found: boolean; opened: boolean; stop: boolean; inProject: boolean; onOpen: (key: string) => void };
export type CardNode = Node<CardData, 'card'>;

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

/** Other cards say "Waiting for task 39", so a task's number stands beside its time. */
const When = ({ card: { item }, now, project = '' }: { card: Card; now: number; project?: string }) => (
  <span className="shrink-0 text-[13px] leading-[18px] text-soft">
    {project && `${project}, `}{item.kind === 'task' && `task ${item.task.id}, `}<Time at={item.at} now={now} className="text-soft" />
  </span>
);

function Live({ data, level }: { data: CardData; level: Level }) {
  const { card, now, inProject } = data;
  const task = card.item.kind === 'task' ? card.item.task : null;
  const session = card.item.kind === 'session' ? card.item.session : null;
  if (level === 'far') {
    return (
      <div className="flex h-full flex-col px-2.5 py-1.5">
        <StatusMark mark={card.mark} alert={card.alert} text={shortOf(card)} />
        <Title data={data} size={`text-[13px] leading-[19px] ${newsOf(card)}`} cut="line-clamp-2" />
        {task && <div className="mt-auto pb-0.5"><StepTrack steps={task.steps} /></div>}
      </div>
    );
  }
  const close = level === 'close';
  // The lane already says the project, so the card does not say it again.
  const project = inProject ? '' : card.item.project;
  const told = close && session?.asked && session.said;
  return (
    <div className={`flex h-full flex-col gap-1.5 ${close ? 'p-5' : 'p-4'}`}>
      <div className="flex items-center justify-between gap-3">
        <StatusMark mark={card.mark} alert={card.alert} text={card.status} />
        <When card={card} now={now} project={told ? project : ''} />
      </div>
      <Title data={data} size={`${close ? 'text-[20px] leading-[26px]' : 'text-[17px] leading-[23px]'} ${newsOf(card)}`} cut="line-clamp-2" />
      {told
        ? <Said asked={session.asked} said={session.said} />
        : <p className={`text-[15px] leading-[21px] break-words text-soft ${task && !close ? 'line-clamp-1' : 'line-clamp-2'}`}>{project && <span className="text-soft">{project}. </span>}{card.about}</p>}
      <div className="mt-auto space-y-2">
        {task && <StepTrack steps={task.steps} named={close} />}
        {close && <div className="nodrag relative z-10 flex w-fit items-center gap-2"><Actions card={card} loud={false} brief /></div>}
      </div>
    </div>
  );
}

const Said = ({ asked, said }: { asked: string; said: string }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[15px] leading-[21px] text-soft">
    <dt className="text-soft">You asked</dt><dd className="line-clamp-1 break-words">{lines(asked).join(' ')}</dd>
    <dt className="text-soft">It said</dt><dd className="line-clamp-2 break-words">{lines(said).slice(-2).join(' ')}</dd>
  </dl>
);

function Older({ data, level }: { data: CardData; level: Level }) {
  const { card, now, inProject } = data;
  const status = card.status === 'Looked at' ? '' : shortOf(card);
  if (level === 'far') {
    return (
      <div className="flex h-full items-center justify-between gap-2 px-2.5">
        <Title data={data} size="min-w-0 text-[13px] leading-[17px] text-soft" cut="block truncate" />
        <Time at={card.item.at} now={now} className="text-soft" />
      </div>
    );
  }
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <Title data={data} size="min-w-0 text-[15px] leading-[21px] font-medium text-soft" cut="block truncate" />
        <When card={card} now={now} />
      </div>
      <p className={`text-[13px] leading-[18px] break-words text-soft ${level === 'close' ? 'line-clamp-2' : 'line-clamp-1'}`}>{!inProject && `${card.item.project}. `}{status && <span className="text-soft">{status}. </span>}{card.about}</p>
    </div>
  );
}

/** Only what needs you has a frame. */
export const frameOf = ({ alert, small }: Card) => (alert === 'red' ? 'border-2 border-red bg-raised' : alert === 'amber' ? 'border-2 border-amber bg-raised' : small ? 'bg-quiet' : 'bg-raised');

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
