import type { Alert } from '../../core/alert.ts';
import { Count } from './Count.tsx';
import { currentOf, type Page, SETTINGS, TABS } from './pages.ts';

const TAB = 'relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-small text-soft outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current]:font-bold aria-[current]:text-text aria-[current]:before:absolute aria-[current]:before:inset-x-4 aria-[current]:before:-top-px aria-[current]:before:h-[3px] aria-[current]:before:bg-text';

/** The pages, for your thumb. While a page has a bar with something to do, that bar stands here instead. */
export const TabBar = ({ page, needs, alert }: { page: Page; needs: number; alert: Alert }) => (
  <nav aria-label="Pages" data-bar="tab" className="sticky bottom-0 z-20 flex shrink-0 border-t border-line bg-header pb-[env(safe-area-inset-bottom)] sm:hidden low:static [body:has([data-bar=action])_&]:hidden">
    {[...TABS, SETTINGS].map((tab) => (
      <a key={tab.name} href={tab.to} aria-current={currentOf(tab, page)} className={TAB}>
        <span className="relative">
          <tab.Icon aria-hidden className="size-6" />
          {/* A narrow phone has less room for each tab than the number needs at its usual place. */}
          {tab.name === 'Work' && <span className="absolute -top-1 left-4 max-[24rem]:left-2.5"><Count n={needs} alert={alert} /></span>}
        </span>
        {tab.name}
      </a>
    ))}
  </nav>
);
