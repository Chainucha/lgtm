import { PanelLeftClose } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { TaskLine } from '../api.ts';
import { whereWords } from '../home.ts';
import { HowMany, Needs } from '../Needs.tsx';
import { IconButton } from '../shell/IconButton.tsx';
import type { Card } from './cards.ts';

type Props = { needs: Card[]; tasks: TaskLine[]; now: number; loud: boolean; onFind: (key: string) => void; onHide: (event: MouseEvent) => void };

/** What needs you, as on the phone, beside all other work. */
export const Queue = ({ needs, tasks, now, loud, onFind, onHide }: Props) => (
  <aside aria-label="Needs you" className="flex w-80 shrink-0 flex-col bg-panel">
    <header className="flex shrink-0 items-start gap-2 px-4 pt-3 pb-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-title"><HowMany needs={needs} /></h2>
        <p className="truncate text-label text-soft tabular-nums">{whereWords(needs)}</p>
      </div>
      <IconButton name="Hide this panel" data-hide-panel className="-mr-2" onClick={onHide}><PanelLeftClose aria-hidden /></IconButton>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4"><Needs needs={needs} tasks={tasks} now={now} loud={loud} onFind={onFind} /></div>
  </aside>
);
