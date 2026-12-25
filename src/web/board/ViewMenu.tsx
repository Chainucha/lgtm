import { Settings2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import { ToolButton } from '../shell/HeaderTools.tsx';
import { useLevel } from './AtLevel.tsx';
import type { Level } from './cards.ts';

/** How you look at a canvas. You change it rarely, so it waits in a menu. */
export const ViewMenu = ({ children }: { children: ReactNode }) => (
  <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><ToolButton name="View" Icon={Settings2} /></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52 border-line shadow-float">{children}</DropdownMenuContent>
  </DropdownMenu>
);

type Option<T> = { value: T; text: string; hotkey?: string };
export const OneOf = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Option<T>[]; onChange: (value: T) => void }) => (
  <>
    <DropdownMenuLabel className="text-[13px] text-dim">{label}</DropdownMenuLabel>
    <DropdownMenuRadioGroup aria-label={label} value={value} onValueChange={(to) => onChange(to as T)}>
      {options.map((one) => <DropdownMenuRadioItem key={one.value} value={one.value}>{one.text}{one.hotkey && <Key>{one.hotkey}</Key>}</DropdownMenuRadioItem>)}
    </DropdownMenuRadioGroup>
  </>
);

const Key = ({ children }: { children: string }) => <DropdownMenuShortcut className="text-[13px] tracking-normal text-dim">{children}</DropdownMenuShortcut>;

const SIZES: Option<Level>[] = [{ value: 'far', text: 'Far', hotkey: '1' }, { value: 'middle', text: 'Middle', hotkey: '2' }, { value: 'close', text: 'Close', hotkey: '3' }];

export const SizeItems = ({ onLevel, onShowAll }: { onLevel: (level: Level) => void; onShowAll: () => void }) => (
  <>
    <OneOf label="Size" value={useLevel()} options={SIZES} onChange={onLevel} />
    <DropdownMenuItem inset onSelect={onShowAll}>Show all<Key>0</Key></DropdownMenuItem>
  </>
);
