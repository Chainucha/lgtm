import { Bot, BriefcaseBusiness, ChartNoAxesColumn, GraduationCap, ListOrdered, type LucideIcon, Settings, Users } from 'lucide-react';

/** Ways to see the same work. A canvas needs room, so a window below 1024 px has only the list, as its Home. */
export type Form = 'board' | 'list' | 'graph';
export type Page = Form | 'queue' | 'agents' | 'teams' | 'lessons' | 'statistics' | 'settings' | 'database' | 'task' | 'contest';
export const FORMS: Record<Form, { text: string; to: string }> = { board: { text: 'Board', to: '#/' }, list: { text: 'List', to: '#/list' }, graph: { text: 'Order', to: '#/graph' } };

/** `inside` are the pages that you reach through it and that have no tab of their own. */
type Tab = { name: string; to: string; Icon: LucideIcon; holds: Page[]; inside?: Page[] };
export const TABS: Tab[] = [
  { name: 'Work', to: '#/', Icon: BriefcaseBusiness, holds: ['board', 'list', 'graph'], inside: ['task', 'contest'] },
  { name: 'Queue', to: '#/queue', Icon: ListOrdered, holds: ['queue'] },
  { name: 'Agents', to: '#/agents', Icon: Bot, holds: ['agents'] },
  { name: 'Teams', to: '#/teams', Icon: Users, holds: ['teams'] },
  { name: 'Lessons', to: '#/lessons', Icon: GraduationCap, holds: ['lessons'] },
  { name: 'Statistics', to: '#/statistics', Icon: ChartNoAxesColumn, holds: ['statistics'] },
];
/** It stands apart from the others wherever there is room, because you need it rarely. */
export const SETTINGS: Tab = { name: 'Settings', to: '#/settings', Icon: Settings, holds: ['settings'], inside: ['database'] };
/** The bar of a phone has room for six, so Statistics is in Settings there. */
export const BAR: Tab[] = [...TABS.filter(({ name }) => name !== 'Statistics'), { ...SETTINGS, inside: ['database', 'statistics'] }];
/** A number beside a tab that asks for nothing, so it has no colour. `hidden` are the words for whoever hears the page. */
export type Quiet = Partial<Record<string, { n: number; hidden: string }>>;
/** The one that a page of several shows, such as "build" in `#/teams/build`. */
export function nameInAddress(page: 'teams' | 'settings'): string | null {
  const name = new RegExp(`^#/${page}/(.+)$`).exec(location.hash)?.[1];
  if (!name) return null;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}
export const currentOf = ({ holds, inside }: Tab, page: Page) => (holds.includes(page) ? 'page' : inside?.includes(page) ? 'true' : undefined);
