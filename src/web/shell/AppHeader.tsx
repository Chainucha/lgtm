import type { Alert } from '../../core/alert.ts';
import { Choice } from '../components/Choice.tsx';
import { Count } from './Count.tsx';
import { currentOf, type Form, FORMS, type Page, TABS } from './pages.ts';

const ITEM = 'relative flex items-center gap-2 px-2 text-label text-soft lg:px-3 max-lg:[&>svg:first-child]:hidden after:absolute after:inset-x-2 after:bottom-0 after:h-px after:bg-transparent lg:after:inset-x-3 hover:text-text hover:after:bg-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current]:font-bold aria-[current]:text-text aria-[current]:after:h-[3px] aria-[current]:after:bg-text';

/** The hidden bold copy keeps the width, so the others don't move. */
const Name = ({ children }: { children: string }) => (
  <span className="grid">
    <span className="col-start-1 row-start-1">{children}</span>
    <span aria-hidden className="invisible col-start-1 row-start-1 font-bold">{children}</span>
  </span>
);

type Props = { page: Page; work: string; needs: number; alert: Alert; atWork: number; ordered: boolean };

/** `work` is the address of the form that Work opens in. `ordered` is true while a task waits for another. */
export function AppHeader({ page, work, needs, alert, atWork, ordered }: Props) {
  const forms: Form[] = [page === 'list' ? 'list' : 'board', 'graph'];
  return (
    <header className="flex shrink-0 flex-wrap items-stretch gap-x-4 bg-header px-4 lg:gap-x-8">
      <a href={work} className="flex h-14 items-center rounded-md text-title text-wordmark focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:hidden">lgtm</a>
      <nav aria-label="Pages" className="flex h-14 items-stretch max-sm:hidden">
        {TABS.map((tab) => (
          <a key={tab.name} href={tab.name === 'Work' ? work : tab.to} aria-current={currentOf(tab, page)} className={ITEM}>
            <tab.Icon aria-hidden className="size-4" />
            <Name>{tab.name}</Name>
            {tab.name === 'Work' && <Count n={needs} alert={alert} />}
            {/* It asks for nothing, so it has no colour. */}
            {tab.name === 'Agents' && atWork > 0 && <span className="text-small text-dim tabular-nums">{atWork}<span className="sr-only"> at work</span></span>}
          </a>
        ))}
      </nav>
      {/* Every page puts its own tools here. Where they don't fit, they are a second row, and on a phone the only one. */}
      <div className="ml-auto hidden h-14 items-center gap-2 has-[button,select]:flex max-sm:w-full">
        <span id="tools-first" className="contents" />
        {ordered && forms.includes(page as Form) && <Choice label="Show work as" value={page as Form} options={forms.map((value) => ({ value, text: FORMS[value].text }))} onChange={(to) => void (location.hash = FORMS[to].to)} />}
        <span id="tools" className="contents" />
      </div>
    </header>
  );
}
