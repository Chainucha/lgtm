import type { Node, NodeProps } from '@xyflow/react';
import { Lock } from 'lucide-react';
import { memo } from 'react';
import { StatusMark } from '../shell/StatusMark.tsx';
import { Steps } from '../shell/StepRow.tsx';
import { steppedOf, WorkPicture } from '../shell/WorkPicture.tsx';
import { Time } from '../SessionRow.tsx';
import { ALERT_TEXT } from '../words.ts';
import { attemptsLine, contestIn, lines } from '../work.ts';
import { Attempts } from '../contest/Attempts.tsx';
import { Actions } from './Actions.tsx';
import { AtLevel, useLevel } from './AtLevel.tsx';
import { besideStatus, CARD, type Card, doingOf, intoOf, isPrivate, type Level, shortOf, sizeOf, whereOf, ZOOM } from './cards.ts';

export type CardData = { card: Card; now: number; opened: boolean; stop: boolean; inProject: boolean; onOpen: (key: string) => void };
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
        aria-label={`${card.title}. ${card.status}. ${whereOf(card.item)}.`}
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
    {project && `${project}, `}{intoOf(item) && <><span className="inline-block max-w-28 truncate align-bottom" title={intoOf(item)}>{intoOf(item)}</span>, </>}{item.kind === 'task' && `task ${item.task.id}, `}<Time at={item.at} now={now} className="text-soft" />
  </span>
);

function Live({ data, level }: { data: CardData; level: Level }) {
  const { card, now, inProject } = data;
  const steps = steppedOf(card);
  const session = card.item.kind === 'session' ? card.item.session : null;
  // A picture marks what waits for you. Work that goes on without you shows its steps.
  const needs = card.group === 'needsYou';
  if (level === 'far') {
    return (
      <div className="flex h-full">
        {needs && <WorkPicture card={card} size="strip" />}
        <div className={`min-w-0 flex-1 ${needs ? 'px-2 py-1' : 'px-2.5 py-1.5'}`}>
          {/* The picture stands where the icon would. */}
          {needs ? <p className={`truncate text-[13px] leading-[18px] ${ALERT_TEXT[card.alert]}`}>{shortOf(card)}</p> : <StatusMark mark={card.mark} alert={card.alert} text={shortOf(card)} />}
          <Title data={data} size={`text-[13px] leading-[17px] ${newsOf(card)}`} cut="line-clamp-3" />
        </div>
      </div>
    );
  }
  const close = level === 'close';
  // The lane already says the project, so the card does not say it again.
  const project = inProject ? '' : card.item.project;
  const told = close && session?.asked && session.said;
  const drawn = steps && !needs;
  const room = CARD.width * ZOOM[level] - (close ? 40 : 32);
  const doing = needs ? '' : doingOf(card);
  const contest = card.item.kind === 'task' && card.item.task.open && !card.item.task.queue ? contestIn(card.item.task) : undefined;
  // Two lines of title, the reason and the steps only just fit.
  const tight = !close && ((!!drawn && card.why !== undefined) || !!contest);
  return (
    <div className={`flex h-full flex-col ${tight ? 'gap-1 px-4 py-3.5' : `gap-1.5 ${close ? 'p-5' : 'p-4'}`}`}>
      <div className="flex items-center justify-between gap-3">
        <StatusMark mark={card.mark} alert={card.alert} text={card.status} />
        <When card={card} now={now} project={told || drawn ? project : ''} />
      </div>
      <div className="flex items-start gap-3">
        {needs && <WorkPicture card={card} size="small" />}
        <div className="min-w-0 flex-1"><Title data={data} size={`${close ? 'text-[20px] leading-[26px]' : 'text-[17px] leading-[23px]'} ${newsOf(card)}`} cut={contest && !close ? 'line-clamp-1' : 'line-clamp-2'} /></div>
      </div>
      {contest && <Attempts contest={contest} />}
      {told
        ? <Said asked={session.asked} said={session.said} />
        : !(contest && card.about === attemptsLine(contest)) && (close || !drawn || tight) && <p data-about className={`break-words text-soft ${tight ? 'text-[13px] leading-[18px]' : 'text-[15px] leading-[21px]'} ${(needs && !close) || tight ? 'line-clamp-1' : 'line-clamp-2'}`}>{project && !drawn && `${project}. `}{besideStatus(card)}</p>}
      <div className="mt-auto space-y-2">
        {!contest && (doing || (steps && (close || drawn))) && (
          <div className={close ? 'space-y-2' : 'flex items-center gap-2.5'}>
            {steps && (close || drawn) && <Steps task={steps} room={room} near={!close} />}
            {doing && <p className="min-w-0 flex-1 truncate text-[13px] leading-[18px] text-soft">{doing}</p>}
          </div>
        )}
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
      <p className={`text-[13px] leading-[18px] break-words text-soft ${level === 'close' ? 'line-clamp-2' : 'line-clamp-1'}`}>{!inProject && `${card.item.project}. `}{status && <span className="text-soft">{status}. </span>}{besideStatus(card)}</p>
    </div>
  );
}

/** Only what needs you has a frame. */
export const frameOf = ({ alert, small }: Card) => (alert === 'red' ? 'border-2 border-red bg-raised' : alert === 'amber' ? 'border-2 border-amber bg-raised' : small ? 'bg-quiet' : 'bg-raised');

export const CardView = memo(function CardView({ data, dragging }: NodeProps<CardNode>) {
  const level = useLevel();
  const { card, opened } = data;
  const Inside = card.small ? Older : Live;
  return (
    <AtLevel {...sizeOf(card)}>
      <article
        className={`card-in relative size-full overflow-hidden rounded-lg transition-[background-color,box-shadow,scale] duration-120 hover:bg-lift has-[[data-title]:focus-visible]:outline-2 has-[[data-title]:focus-visible]:outline-offset-2 has-[[data-title]:focus-visible]:outline-ring ${frameOf(card)} ${opened ? 'bg-lift' : ''} ${dragging ? 'scale-102 bg-lift shadow-float' : ''}`}
      >
        <Inside data={data} level={level} />
      </article>
    </AtLevel>
  );
});
