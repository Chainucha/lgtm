import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { TaskLine } from '../api.ts';
import type { Card } from '../board/cards.ts';
import { StatusMark } from '../shell/StatusMark.tsx';
import { StepTrack } from '../shell/StepTrack.tsx';
import type { Graph } from './links.ts';

/** Most days no task waits for another. Then the page shows what comes before you inside each task. */
export function TaskTracks({ graph, cards }: { graph: Graph; cards: Map<number, Card> }) {
  const projects = [...Map.groupBy(graph.tasks, ({ project }) => project)].sort(([a], [b]) => a.localeCompare(b));
  const open = graph.tasks.filter((task) => task.open);
  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-6 sm:px-8">
      <div>
        <h2 className="text-[20px] leading-[26px] font-bold">No task waits for another</h2>
        <p className="mt-1 text-soft">You see how far each task is, and when it is your turn.</p>
      </div>
      {projects.map(([project, tasks]) => (
        <section key={project}>
          <h3 className="text-[17px] leading-[23px] font-bold">{project}</h3>
          <ul className="mt-2 space-y-3">
            {[...tasks].sort((a, b) => Number(a.alert === 'grey') - Number(b.alert === 'grey') || a.id - b.id).map((task) => <TaskTrack key={task.id} task={task} card={cards.get(task.id)} />)}
          </ul>
        </section>
      ))}
      {open.length > 1 && <HowTo first={open[0]!.id} second={open[1]!.id} />}
    </div>
  );
}

function TaskTrack({ task, card }: { task: TaskLine; card: Card | undefined }) {
  const at = task.steps.findIndex(({ state }) => state === 'now');
  const now = task.alert === 'red' ? 'bg-red' : task.alert === 'amber' ? 'bg-amber' : 'bg-text';
  return (
    <li className="relative rounded-lg border border-faint bg-raised px-4 py-4 shadow-card hover:bg-lift">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a href={`#/task/${task.id}`} className="text-[17px] leading-[23px] font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-ring">{task.title}</a>
        <span className="text-[13px] text-dim">task {task.id}</span>
        {card && <span className="ml-auto"><StatusMark mark={card.mark} alert={card.alert} text={card.status} /></span>}
      </div>
      <ol className="mt-4 hidden sm:flex">
        {task.steps.map(({ name, who, state }, i) => (
          <li key={i} aria-current={state === 'now' ? 'step' : undefined} className="min-w-0 flex-1 last:flex-none last:pr-2">
            <span className="flex h-5 items-center">
              <span className={`size-3 shrink-0 rounded-full ${state === 'past' ? 'bg-dim' : state === 'now' ? `${now} ring-4 ring-secondary` : 'border-2 border-input'}`} />
              {i < task.steps.length - 1 && <span aria-hidden className={`mx-2 flex-1 border-t-2 ${state === 'past' ? 'border-dim' : 'border-dashed border-input'}`} />}
            </span>
            <span className={`mt-1 block truncate pr-2 text-[13px] leading-[18px] ${state === 'now' ? 'text-text' : 'text-dim'} ${who === 'you' || state === 'now' ? 'font-medium' : ''}`}>{name}<span className="sr-only">{state === 'past' ? ', done' : state === 'now' ? ', now' : ', still to come'}</span></span>
          </li>
        ))}
      </ol>
      <div className="mt-3 space-y-1 sm:hidden">
        <StepTrack steps={task.steps} />
        {at >= 0 && <p className="text-[13px] text-dim">Step {at + 1} of {task.steps.length}: {task.steps[at]!.name}</p>}
      </div>
    </li>
  );
}

function HowTo({ first, second }: { first: number; second: number }) {
  const [said, setSaid] = useState('');
  const command = `lgtm link ${second} --after ${first}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setSaid('Copied');
    } catch {
      setSaid('Could not copy. Select the text instead.');
    }
    setTimeout(() => setSaid(''), 2_000);
  };
  return (
    <section className="border-t border-faint pt-5 text-soft">
      <p>To let a task wait for another, tell Claude in its terminal, or type:</p>
      <p className="mt-2 flex flex-wrap items-center gap-3">
        <code className="rounded-md bg-well px-3 py-2 font-mono text-[13px] text-text">{command}</code>
        <Button variant="outline" size="sm" onClick={copy}>Copy</Button>
        <span role="status" className="text-[13px]">{said}</span>
      </p>
    </section>
  );
}
