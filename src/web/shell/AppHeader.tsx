import { Bot, BriefcaseBusiness, ChevronDown, Ellipsis, GraduationCap, type LucideIcon, Users } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import type { Alert } from '../../core/alert.ts';
import { Choice } from '../components/Choice.tsx';
import { Count } from './Count.tsx';

/** Three ways to see the same work. */
export type Form = 'board' | 'list' | 'graph';
export type Page = Form | 'agents' | 'teams' | 'lessons' | 'task';
export const FORMS: Record<Form, { text: string; to: string }> = { board: { text: 'Board', to: '#/' }, list: { text: 'List', to: '#/list' }, graph: { text: 'Order', to: '#/graph' } };
const MORE: { page: Page; name: string; to: string; Icon: LucideIcon }[] = [
  { page: 'teams', name: 'Teams', to: '#/teams', Icon: Users },
  { page: 'lessons', name: 'Lessons', to: '#/lessons', Icon: GraduationCap },
];

const ITEM = 'relative flex cursor-pointer items-center gap-2 px-2 text-soft lg:px-3 max-lg:[&>svg:first-child]:hidden after:absolute after:inset-x-2 after:bottom-0 after:h-px after:bg-transparent lg:after:inset-x-3 hover:text-text hover:after:bg-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-here:font-bold data-here:text-text data-here:after:h-[3px] data-here:after:bg-text';

type Props = { page: Page; form: Form; forms: Form[]; needs: number; alert: Alert; atWork: number };

/** The hidden bold copy keeps the width, so the others don't move. */
const Name = ({ children }: { children: string }) => (
  <span className="grid">
    <span className="col-start-1 row-start-1">{children}</span>
    <span aria-hidden className="invisible col-start-1 row-start-1 font-bold">{children}</span>
  </span>
);

export function AppHeader({ page, form, forms, needs, alert, atWork }: Props) {
  const more = MORE.find((one) => one.page === page);
  const onForm = page in FORMS;
  const Icon = more?.Icon ?? Ellipsis;
  return (
    <header className="flex shrink-0 flex-wrap items-stretch gap-x-4 bg-header px-4 lg:gap-x-8">
      <a href={FORMS[form].to} className="flex h-14 items-center rounded-md text-[22px] font-bold text-wordmark focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">lgtm</a>
      <nav aria-label="Pages" className="flex h-14 items-stretch">
        <a href={FORMS[form].to} aria-current={onForm ? 'page' : page === 'task' ? 'true' : undefined} data-here={onForm || page === 'task' || undefined} className={ITEM}>
          <BriefcaseBusiness aria-hidden className="size-4" />
          <Name>Work</Name>
          <Count n={needs} alert={alert} />
        </a>
        <a href="#/agents" aria-current={page === 'agents' ? 'page' : undefined} data-here={page === 'agents' || undefined} className={ITEM}>
          <Bot aria-hidden className="size-4" />
          <Name>Agents</Name>
          {/* It asks for nothing, so it has no colour. */}
          {atWork > 0 && <span className="text-[13px] font-normal text-dim tabular-nums">{atWork}<span className="sr-only"> at work</span></span>}
        </a>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger data-here={!!more || undefined} className={ITEM}>
            <Icon aria-hidden className="size-4" />{more?.name ?? 'More'}<ChevronDown aria-hidden className="size-4 text-dim" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-40 border-line shadow-float">
            {MORE.map((one) => (
              <DropdownMenuItem key={one.page} asChild>
                <a href={one.to} aria-current={one === more ? 'page' : undefined} className="cursor-pointer aria-[current=page]:font-bold"><one.Icon aria-hidden />{one.name}</a>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
      {/* Every page puts its own tools here. Where they don't fit, they are a second row. */}
      <div className="ml-auto hidden h-14 items-center gap-2 has-[button,select]:flex max-sm:h-12 max-sm:w-full max-sm:gap-1">
        <span id="tools-first" className="contents" />
        {onForm && <Choice even label="Show work as" value={page as Form} options={forms.map((value) => ({ value, text: FORMS[value].text }))} onChange={(to) => void (location.hash = FORMS[to].to)} />}
        <span id="tools" className="contents" />
      </div>
    </header>
  );
}
