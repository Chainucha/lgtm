import type { Alert } from '../../core/alert.ts';
import { Count } from './Count.tsx';
import { currentOf, type Page, type Quiet, SETTINGS, TABS } from './pages.ts';

const ITEM = 'relative flex items-center gap-2 px-2 text-label text-soft after:absolute after:inset-x-2 after:bottom-0 after:h-px after:bg-transparent hover:text-text hover:after:bg-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current]:text-text aria-[current]:after:h-0.5 aria-[current]:after:bg-text';

type Props = { page: Page; needs: number; alert: Alert; quiet: Quiet };

/** The pages, in a window without room for the sidebar. A phone has them at the bottom. */
export const AppHeader = ({ page, needs, alert, quiet }: Props) => (
  <header className="flex h-12 shrink-0 items-stretch gap-x-4 bg-frame px-4 max-sm:hidden">
    <a href="#/" className="flex items-center rounded-md text-title focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">lgtm</a>
    <nav aria-label="Pages" className="flex flex-1 items-stretch">
      {TABS.map((tab) => {
        const { n = 0, hidden } = quiet[tab.name] ?? {};
        return (
          <a key={tab.name} href={tab.to} aria-current={currentOf(tab, page)} className={ITEM}>
            {tab.name}
            {tab.name === 'Work' && <Count n={needs} alert={alert} />}
            {n > 0 && <span className="text-small tabular-nums">{n}<span className="sr-only"> {hidden}</span></span>}
          </a>
        );
      })}
      <a href={SETTINGS.to} aria-current={currentOf(SETTINGS, page)} className={`${ITEM} ml-auto`}>{SETTINGS.name}</a>
    </nav>
  </header>
);
