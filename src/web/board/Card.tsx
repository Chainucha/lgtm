import type { Node, NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { StatusMark } from '../shell/StatusMark.tsx';
import { Steps } from '../shell/StepRow.tsx';
import { steppedOf, WorkPicture } from '../shell/WorkPicture.tsx';
import { Time } from '../SessionRow.tsx';
import { ALERT_TEXT } from '../words.ts';
import { attemptsLine, contestIn, lines } from '../work.ts';
import { Attempts } from './Attempts.tsx';
import { Actions } from './Actions.tsx';
import { AtLevel, useLevel } from './AtLevel.tsx';
import { besideStatus, CARD, type Card, doingOf, intoOf, type Level, shortOf, sizeOf, whereOf, ZOOM } from './cards.ts';
import { TitleWords, Words } from './Words.tsx';

export type CardData = { card: Card; now: number; opened: boolean; stop: boolean; inProject: boolean; onOpen: (key: string) => void };
export type CardNode = Node<CardData, 'card'>;

/** All of the card opens its details. */
function Open({ data: { card, stop, opened, onOpen }, cut }: { data: CardData; cut: string }) {
  return (
    <button
      type="button"
      data-title
      tabIndex={stop ? 0 : -1}
      aria-haspopup="dialog"
      aria-expanded={opened}
      aria-label={`${card.title}. ${card.status}. ${whereOf(card.item)}.`}
      onClick={() => onOpen(card.key)}
      // Nothing on the board has an area of its own for what only waits, so its title stands back.
      className={`block w-full cursor-pointer text-left outline-none after:absolute after:inset-0 ${card.mark === 'waiting' ? 'text-soft' : ''}`}
    >
      <TitleWords card={card} cut={cut} />
    </button>
  );
}

/** Other cards say "Waiting for task 39", so a task's number stands beside its time. Both are always there, and the names before them get shorter. */
const Place = ({ card: { item }, now, project }: { card: Card; now: number; project: string }) => (
  <p className="flex min-w-0 text-small text-soft">
    {project && <><span className={`truncate ${intoOf(item) ? 'max-w-2/5 shrink-0' : ''}`} title={project}>{project}</span><span className="shrink-0 whitespace-pre">, </span></>}
    {intoOf(item) && <><span className="truncate" title={intoOf(item)}>{intoOf(item)}</span><span className="shrink-0 whitespace-pre">, </span></>}
    <span className="shrink-0">{item.kind === 'task' && `task ${item.task.id}, `}<Time at={item.at} now={now} /></span>
  </p>
);

/** What is left for the row of steps at Close, beside the picture. */
const ROW_ROOM = CARD.width * ZOOM.close - 128 - 32 - 4;

function Live({ data, level }: { data: CardData; level: Level }) {
  const { card, now, inProject } = data;
  const { item } = card;
  const steps = steppedOf(card);
  // A picture marks what waits for you. Work that goes on without you shows its steps.
  const needs = card.group === 'needsYou';
  if (level === 'far') {
    return (
      <>
        {needs && <WorkPicture card={card} size="strip" />}
        <div className={`min-w-0 flex-1 ${needs ? 'px-2 py-1' : 'px-2.5 py-1.5'}`}>
          {/* The picture stands where the icon would. */}
          {needs ? <p className={`truncate text-label ${ALERT_TEXT[card.alert]}`}>{shortOf(card)}</p> : <StatusMark mark={card.mark} alert={card.alert} text={shortOf(card)} />}
          <h3 className="text-label leading-[17px]"><Open data={data} cut="line-clamp-3" /></h3>
        </div>
      </>
    );
  }
  const close = level === 'close';
  const contest = item.kind === 'task' && item.task.open && !item.task.queue ? contestIn(item.task) : undefined;
  const told = close && item.kind === 'session' && item.session.asked && item.session.said ? item.session : null;
  const doing = needs || contest ? '' : doingOf(card);
  // At Middle three attempts leave no room for more, and the steps of work that goes on already say what it is at.
  const room = close || (contest ? contest.attempts.length < 3 : needs || !steps);
  const about = told || (contest && card.about === attemptsLine(contest)) ? '' : room ? besideStatus(card) : ((!contest && card.why) || '');
  return (
    <>
      {(steps || needs) && <div className={`shrink-0 ${close ? 'w-32' : 'w-20'}`}><WorkPicture card={card} size={close || contest ? 'side' : 'steps'} flow={!needs} /></div>}
      <Words
        card={card}
        title={<Open data={data} cut={contest && !close ? 'line-clamp-1' : 'line-clamp-2'} />}
        // The lane already says the project, so the card does not say it again.
        place={<Place card={card} now={now} project={inProject ? '' : item.project} />}
        text={about}
        cut={doing || contest ? 'line-clamp-1' : 'line-clamp-2'}
      >
        {contest && <Attempts contest={contest} />}
        {told && <Said asked={told.asked} said={told.said} />}
        {!close && doing && <Doing text={doing} />}
        {close && (
          <div className="mt-auto">
            {steps && !contest && <Steps task={steps} room={ROW_ROOM} />}
            {doing && <div className="mt-1"><Doing text={doing} /></div>}
            <div className="nodrag relative z-10 mt-2 flex w-fit items-center gap-2"><Actions card={card} loud={needs} brief /></div>
          </div>
        )}
      </Words>
    </>
  );
}

/** What it does right now. */
const Doing = ({ text }: { text: string }) => <p className="truncate text-label font-normal text-soft">{text}</p>;

const Said = ({ asked, said }: { asked: string; said: string }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-label font-normal text-soft">
    <dt>You asked</dt><dd className="line-clamp-1 break-words">{lines(asked).join(' ')}</dd>
    <dt>It said</dt><dd className="line-clamp-2 break-words">{lines(said).slice(-2).join(' ')}</dd>
  </dl>
);

function Older({ data, level }: { data: CardData; level: Level }) {
  const { card, now, inProject } = data;
  const status = card.status === 'Looked at' ? '' : shortOf(card);
  if (level === 'far') {
    return (
      <div className="flex w-full items-center justify-between gap-2 px-2.5">
        <h3 className="min-w-0 text-label text-soft"><Open data={data} cut="block truncate" /></h3>
        <Time at={card.item.at} now={now} />
      </div>
    );
  }
  return (
    <div className="w-full px-4 py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 text-lead text-soft"><Open data={data} cut="block truncate" /></h3>
        <div className="max-w-3/5 shrink-0"><Place card={card} now={now} project="" /></div>
      </div>
      <p className={`text-label font-normal break-words text-soft ${level === 'close' ? 'line-clamp-2' : 'line-clamp-1'}`}>{!inProject && `${card.item.project}. `}{status && `${status}. `}{besideStatus(card)}</p>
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
        className={`card-in card-type relative flex size-full overflow-hidden [container-type:size] rounded-lg transition-[background-color,box-shadow,scale] duration-120 hover:bg-lift has-[[data-title]:focus-visible]:outline-2 has-[[data-title]:focus-visible]:outline-offset-2 has-[[data-title]:focus-visible]:outline-ring ${frameOf(card)} ${opened ? 'bg-lift' : ''} ${dragging ? 'scale-102 bg-lift shadow-float' : ''}`}
      >
        <Inside data={data} level={level} />
      </article>
    </AtLevel>
  );
});
