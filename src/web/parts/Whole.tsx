import { TriangleAlert } from 'lucide-react';
import type { PartGraph } from './graph.ts';
import { RestWorkers, splitWorkers, STATES, StateWords, WHO, WorkerCard } from './cards.tsx';
import type { State } from './workers.ts';

/** What belongs to no single part: who works on all of it, and what the task needs from you. */
export function Whole({ whole: { needs, workers, note } }: { whole: PartGraph['whole'] }) {
  const { first, rest } = splitWorkers(workers);
  return (
    <>
      <header>
        <h2 id="parts-whole" className="p-heading">Whole task</h2>
        <p>What belongs to no single part</p>
      </header>
      <div className="p-whole-body">
        {needs !== null && <div className="is-needs"><div className="p-card p-small"><div><StateWords state="needs" /><p className="mt-0.5 text-text">{needs}</p></div></div></div>}
        {workers.length > 0 && (
          <ul aria-label="Who works or worked on the whole task" className="p-rest">
            {first.map((worker) => <li key={worker.key} className={`is-${worker.state}`}><WorkerCard worker={worker} /></li>)}
            {rest.length > 0 && <li><RestWorkers rest={rest} /></li>}
          </ul>
        )}
        {note && <p className="text-soft">{note}</p>}
      </div>
    </>
  );
}

const ALWAYS: State[] = ['done', 'working', 'waiting', 'needs'];
const Sample = ({ lit }: { lit: boolean }) => (
  <svg aria-hidden width="40" height="12" className="overflow-visible">
    <g className={`p-arrow ${lit ? 'is-lit' : ''}`}><path d="M0 6H34" /><path d="M31 1L40 6L31 11z" className="p-head" />{lit && <circle cx="16" cy="6" r="4" fill="var(--p-spark)" stroke="none" />}</g>
  </svg>
);

export function Legend({ graph: { parts, arrows } }: { graph: PartGraph }) {
  const states = (Object.keys(STATES) as State[]).filter((state) => ALWAYS.includes(state) || parts.some((part) => part.state === state));
  return (
    <>
      <h2 id="parts-key" className="p-heading">What the blocks and arrows mean</h2>
      <ul className="p-states">{states.map((state) => <li key={state} className={`is-${state} grid`}><div className="p-card p-small"><div><StateWords state={state} />{STATES[state].means}</div></div></li>)}</ul>
      <ul className="p-lines">
        {arrows.length > 0 && <li><Sample lit />Someone works on the part it leads to</li>}
        {arrows.length > 0 && <li><Sample lit={false} />Nobody works on that part now</li>}
        {!arrows.length && parts.length > 1 && <li>No arrows, because the plan names no part that waits for another</li>}
        <li><WHO.helper aria-hidden className="size-4" color="var(--p-helper)" />A helper or an agent</li>
        <li><WHO.terminal aria-hidden className="size-4" color="var(--p-terminal)" />Your terminal</li>
        {parts.some(({ high }) => high) && <li><TriangleAlert aria-hidden className="size-4" color="var(--p-risk-text)" />High risk, needs its own yes</li>}
      </ul>
    </>
  );
}
