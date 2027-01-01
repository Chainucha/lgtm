import { useId } from 'react';
import { Switch } from '@/components/ui/switch.tsx';
import { MOST_AGENTS } from '../../core/split.ts';
import type { AgentLine } from '../../core/swarm-view.ts';
import { type Review, send, type SessionLine, useOffline } from '../api.ts';
import type { Mark } from '../board/cards.ts';
import { ICON } from '../shell/StatusMark.tsx';
import { count, timeOf } from '../words.ts';
import { useSending } from './useSending.ts';

const MARK: Record<AgentLine['state'], Mark> = { works: 'working', waits: 'waiting', asks: 'asks', done: 'finished', stopped: 'stopped' };
const TONE: Record<AgentLine['state'], string> = { works: '', waits: 'text-soft', asks: 'text-amber', done: 'text-soft', stopped: '' };
const LIST = new Intl.ListFormat('en-GB');

type Props = { review: Review; reload: () => Promise<void> };

/** Turns the swarm on and off until the work begins. */
export function SwarmSwitch({ review: { id, swarm }, reload }: Props) {
  const offline = useOffline();
  const { busy, problem, run } = useSending(reload);
  const label = useId();
  if (!swarm || swarm.locked !== null) return null;
  const on = swarm.most !== null;
  return (
    <section aria-label="Swarm" className="space-y-1">
      <label className="relative flex min-h-11 cursor-pointer items-center justify-between gap-4 has-disabled:cursor-default">
        <span id={label} className="font-medium">Swarm</span>
        <Switch aria-labelledby={label} aria-describedby={`${label}-help`} checked={on} disabled={busy || offline} onCheckedChange={(to) => void run(() => send('POST', `/api/tasks/${id}/swarm`, { most: to ? MOST_AGENTS : null }))} className="after:absolute after:inset-0" />
      </label>
      <p id={`${label}-help`} className="text-label font-normal text-soft">
        {on ? `After the plan, up to ${swarm.most} agents do the work at the same time, when its parts are far enough apart.` : 'Several agents can do the work at the same time. That can be faster for large work, and it costs more tokens.'}
      </p>
      {problem && <p role="alert" className="break-words text-red">{problem}</p>}
    </section>
  );
}

/** One line for each agent that shares the step, or why only one does it. With `sessions` a line says what its agent does right now. */
export function SwarmAgents({ review: { id, loop, swarm }, sessions = null }: { review: Review; sessions?: SessionLine[] | null }) {
  if (!swarm || (!swarm.agents.length && swarm.one === undefined)) return null;
  const { agents, one, kept } = swarm;
  const step = loop.find((one) => one.id === swarm.step)?.name;
  const doingOf = ({ number, state }: AgentLine) => (state === 'works' && sessions?.find((chat) => chat.task === id && chat.step === (number === 1 ? step : `${step} ${number}`))?.doing) || null;
  return (
    <section aria-label="Agents" className="space-y-2">
      <h3 className="text-label font-bold">{agents.length ? `${count(agents.length, 'agent')} at the same time` : 'One agent does the work'}</h3>
      {one !== undefined && <p className="break-words text-soft">{one.replace(/\.?$/, '.')}</p>}
      {agents.length > 0 && <ol className="divide-y divide-faint border-y border-faint">{agents.map((agent) => <Line key={agent.number} agent={agent} doing={doingOf(agent)} />)}</ol>}
      {kept.map((text) => <p key={text} className="text-label font-normal break-words text-soft">{text.replace(/\.?$/, '.')}</p>)}
    </section>
  );
}

function Line({ agent: { number, parts, says, state, at }, doing }: { agent: AgentLine; doing: string | null }) {
  const Icon = ICON[MARK[state]]!;
  return (
    <li data-agent={number} className="py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 break-words"><span className="font-medium">Agent {number}</span>, {LIST.format(parts)}</p>
        {at !== undefined && <time className="shrink-0 text-label font-normal text-soft tabular-nums">{timeOf(at)}</time>}
      </div>
      <p className={`mt-0.5 flex gap-1.5 text-label font-normal ${TONE[state]}`}><Icon aria-hidden className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 break-words">{doing ?? says}</span></p>
    </li>
  );
}
