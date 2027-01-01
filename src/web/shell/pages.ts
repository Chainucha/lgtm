import { Bot, BriefcaseBusiness, GraduationCap, ListOrdered, type LucideIcon, Settings, Users } from 'lucide-react';

/** Ways to see the same work. A canvas needs room, so a window below 1024 px has only the list, as its Home. */
export type Form = 'board' | 'list' | 'graph';
export type Page = Form | 'queue' | 'agents' | 'teams' | 'lessons' | 'settings' | 'database' | 'task' | 'contest';
export const FORMS: Record<Form, { text: string; to: string }> = { board: { text: 'Board', to: '#/' }, list: { text: 'List', to: '#/list' }, graph: { text: 'Order', to: '#/graph' } };

type Tab = { name: string; to: string; Icon: LucideIcon; holds: Page[] };
export const TABS: Tab[] = [
  { name: 'Work', to: '#/', Icon: BriefcaseBusiness, holds: ['board', 'list', 'graph', 'task', 'contest'] },
  { name: 'Queue', to: '#/queue', Icon: ListOrdered, holds: ['queue'] },
  { name: 'Agents', to: '#/agents', Icon: Bot, holds: ['agents'] },
  { name: 'Teams', to: '#/teams', Icon: Users, holds: ['teams'] },
  { name: 'Lessons', to: '#/lessons', Icon: GraduationCap, holds: ['lessons'] },
];
/** It stands apart from the others wherever there is room, because you need it rarely. */
export const SETTINGS: Tab = { name: 'Settings', to: '#/settings', Icon: Settings, holds: ['settings', 'database'] };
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
/** A task or contest belongs to Work, and the database to Settings, but none of them is that page. */
export const currentOf = ({ holds }: Tab, page: Page) => (!holds.includes(page) ? undefined : page === 'task' || page === 'contest' || page === 'database' ? 'true' : 'page');
