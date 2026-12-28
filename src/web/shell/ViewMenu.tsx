import { Settings2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import { ToolButton } from './HeaderTools.tsx';
import { useLetterKeys } from './letterKeys.ts';
import { FORMS } from './pages.ts';

/** How you look at a page. You change it rarely, so it waits in a menu. `autoFocus`: your choice brought another page with a menu of its own, and the keyboard was in the last one. */
export const ViewMenu = ({ children, autoFocus = false }: { children: ReactNode; autoFocus?: boolean }) => (
  <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><ToolButton name="View" Icon={Settings2} autoFocus={autoFocus} /></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52 border-line shadow-float">{children}</DropdownMenuContent>
  </DropdownMenu>
);

export type Option<T> = { value: T; text: string; hotkey?: string };
export const OneOf = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Option<T>[]; onChange: (value: T) => void }) => (
  <>
    <DropdownMenuLabel className="text-small text-soft">{label}</DropdownMenuLabel>
    <DropdownMenuRadioGroup aria-label={label} value={value} onValueChange={(to) => onChange(to as T)}>
      {options.map((one) => <DropdownMenuRadioItem key={one.value} value={one.value}>{one.text}{one.hotkey && <Key>{one.hotkey}</Key>}</DropdownMenuRadioItem>)}
    </DropdownMenuRadioGroup>
  </>
);

export const Key = ({ children }: { children: string }) => <DropdownMenuShortcut className="text-small tracking-normal text-soft">{children}</DropdownMenuShortcut>;

/** Letters that do something on the page. */
export function LetterKeys({ keys }: { keys: string }) {
  const [on, setOn] = useLetterKeys();
  return <DropdownMenuCheckboxItem checked={on} onCheckedChange={setOn}>Letter keys<Key>{keys}</Key></DropdownMenuCheckboxItem>;
}

/** The board as rows, for the keyboard and for whoever hears the page. */
export const ShowAsList = ({ on }: { on: boolean }) => (
  <DropdownMenuCheckboxItem checked={on} onCheckedChange={() => void (location.hash = FORMS[on ? 'board' : 'list'].to)}>Show as list</DropdownMenuCheckboxItem>
);
