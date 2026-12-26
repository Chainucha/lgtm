import { Bot, CircleCheck, CircleDot, CircleQuestionMark, CircleSlash, Clock, ListChecks, type LucideIcon, MessageSquare, SquareTerminal, TriangleAlert } from 'lucide-react';
import { count } from '../words.ts';
import { type PartCard, partsWords } from './graph.ts';
import type { State, Worker } from './workers.ts';

export const STATES: Record<State, { Icon: LucideIcon; text: string; means: string }> = {
  done: { Icon: CircleCheck, text: 'Done', means: 'The work is finished.' },
  working: { Icon: CircleDot, text: 'Working', means: 'Someone is on it now.' },
  waiting: { Icon: Clock, text: 'Waiting', means: 'Nobody is on it now.' },
  needs: { Icon: MessageSquare, text: 'Needs you', means: 'It waits for you.' },
  left: { Icon: CircleSlash, text: 'Not done', means: 'The worker left it out.' },
  unknown: { Icon: CircleQuestionMark, text: 'Not known', means: 'The worker did not say.' },
};
export const WHO: Record<Worker['kind'], LucideIcon> = { helper: Bot, agent: Bot, terminal: SquareTerminal };

export function StateWords({ state }: { state: State }) {
  const { Icon, text } = STATES[state];
  return <span className="p-state"><Icon aria-hidden />{text}</span>;
}

export function WorkerCard({ worker: { kind, name, about, says } }: { worker: Worker }) {
  const Icon = WHO[kind];
  return (
    <div className="p-card p-small">
      <span className={`p-tile for-${kind}`}><Icon aria-hidden /></span>
      <div>
        <p className="p-says"><span className="p-who">{name}<span className="sr-only">, </span></span><span className="p-state">{says}</span></p>
        <p className="p-about" title={about}>{about}</p>
      </div>
    </div>
  );
}

const SHOWN = 4;
/** The first few, and the rest behind a button. Those who work now come first. */
export function splitWorkers(workers: Worker[]): { first: Worker[]; rest: Worker[] } {
  // One more card takes no more room than the button.
  return workers.length > SHOWN + 1 ? { first: workers.slice(0, SHOWN), rest: workers.slice(SHOWN) } : { first: workers, rest: [] };
}
export const RestWorkers = ({ rest }: { rest: Worker[] }) => (
  <details>
    <summary>{count(rest.length, 'more')}{rest.every(({ state }) => state === 'done') && ', all done'}</summary>
    <ul className="p-rest">{rest.map((worker) => <li key={worker.key} className={`is-${worker.state}`}><WorkerCard worker={worker} /></li>)}</ul>
  </details>
);

export function PartView({ part: { number, name, state, after, notes, high, changesDatabase, workers } }: { part: PartCard }) {
  const { first, rest } = splitWorkers(workers);
  return (
    <>
      <div className="p-card">
        <span className="p-tile for-part"><ListChecks aria-hidden /></span>
        <div>
          <p className="p-says"><StateWords state={state} /><span>Part {number}</span></p>
          <h3 className="p-name">{name}</h3>
          {notes.map((note) => <p key={note} className="mt-0.5">{note}</p>)}
          {after.length > 0 && <p className="sr-only">Comes after {partsWords(after)}.</p>}
          {high && <p className="p-risk"><TriangleAlert aria-hidden />High risk.{changesDatabase && ' Changes the database.'}</p>}
        </div>
      </div>
      {workers.length > 0 && (
        <ul aria-label={`Who works or worked on part ${number}`} className="p-crew">
          {first.map((worker) => <li key={worker.key} className={`is-${worker.state}`}><WorkerCard worker={worker} /></li>)}
          {rest.length > 0 && <li><RestWorkers rest={rest} /></li>}
        </ul>
      )}
    </>
  );
}
