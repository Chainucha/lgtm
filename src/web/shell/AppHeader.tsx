import { GraduationCap, LayoutGrid, List, type LucideIcon, Users, Waypoints } from 'lucide-react';
import type { Alert } from '../../core/alert.ts';
import { Count } from './Count.tsx';

export type Page = 'board' | 'list' | 'graph' | 'teams' | 'lessons' | 'task';
const PAGES: { page: Page; name: string; to: string; Icon: LucideIcon }[] = [
  { page: 'board', name: 'Board', to: '#/', Icon: LayoutGrid },
  { page: 'list', name: 'List', to: '#/list', Icon: List },
  { page: 'graph', name: 'Graph', to: '#/graph', Icon: Waypoints },
  { page: 'teams', name: 'Teams', to: '#/teams', Icon: Users },
  { page: 'lessons', name: 'Lessons', to: '#/lessons', Icon: GraduationCap },
];

export function AppHeader({ page, needs, alert }: { page: Page; needs: number; alert: Alert }) {
  return (
    <header className="flex h-14 shrink-0 items-stretch gap-2 border-b border-faint bg-header px-4 sm:gap-8">
      <a href="#/" className="flex items-center rounded-md text-[22px] font-bold text-wordmark focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">lgtm</a>
      <nav aria-label="Pages" className="flex items-stretch">
        {PAGES.map(({ page: own, name, to, Icon }) => (
          <a
            key={own}
            href={to}
            aria-current={own === page ? 'page' : undefined}
            className="group relative flex items-center gap-2 px-3 text-soft max-sm:px-2 max-sm:text-[13px] max-sm:[&>svg]:hidden after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-transparent hover:text-text hover:after:bg-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=page]:font-bold aria-[current=page]:text-text aria-[current=page]:after:h-[3px] aria-[current=page]:after:bg-text"
          >
            <Icon aria-hidden className="size-4" />
            {/* The hidden bold copy keeps the width, so the others don't move. */}
            <span className="grid">
              <span className="col-start-1 row-start-1">{name}</span>
              <span aria-hidden className="invisible col-start-1 row-start-1 font-bold">{name}</span>
            </span>
            {own === 'board' && <Count n={needs} alert={alert} />}
          </a>
        ))}
      </nav>
    </header>
  );
}
