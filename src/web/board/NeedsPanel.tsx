import { Button } from '@/components/ui/button.tsx';
import type { TaskLine } from '../api.ts';
import { ShowSessionTerminal } from '../ShowTerminal.tsx';
import { ALERT_TEXT, ago } from '../words.ts';
import type { Groups } from '../work.ts';
import { cardsOf } from './cards.ts';

type Props = { groups: Groups; tasks: TaskLine[]; now: number; onFind: (key: string) => void };

export function NeedsPanel({ groups, tasks, now, onFind }: Props) {
  const cards = cardsOf(groups).filter(({ group }) => group === 'needsYou');
  const heard = Math.max(0, ...tasks.map(({ heardAt }) => heardAt ?? 0));
  const working = groups.working.length;
  return (
    <aside aria-label="Needs you" className="max-h-[45vh] shrink-0 space-y-6 overflow-y-auto border-faint bg-panel p-5 max-md:border-b md:max-h-none md:w-80 md:border-r">
      <h1 className="text-2xl font-bold">{cards.length ? `Needs you (${cards.length})` : 'Nothing needs you'}</h1>
      <p className="text-soft">{working ? `${working} at work.${heard ? ` Last sign of life ${ago(heard, now)}.` : ''}` : 'Nobody is working right now.'}</p>
      <ul className="space-y-5">
        {cards.map(({ key, item, status, title, about, alert }) => (
          <li key={key} className="space-y-2 border-b border-faint pb-5">
            <p className={`font-medium ${ALERT_TEXT[alert]}`}>{status}</p>
            <p className="text-lg leading-snug font-medium break-words">{title}</p>
            <p className="line-clamp-3 break-words text-soft">{about}</p>
            <div className="flex flex-wrap gap-2">
              {item.kind === 'task' ? <Button asChild size="sm"><a href={`#/task/${item.task.id}`}>Open review</a></Button> : item.session.open && <ShowSessionTerminal id={key} />}
              <Button variant="outline" size="sm" onClick={() => onFind(key)}>Find</Button>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
