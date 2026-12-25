import { DropdownMenuItem } from '@/components/ui/dropdown-menu.tsx';
import { Key, OneOf, type Option } from '../shell/ViewMenu.tsx';
import { useLevel } from './AtLevel.tsx';
import type { Level } from './cards.ts';

const SIZES: Option<Level>[] = [{ value: 'far', text: 'Far', hotkey: '1' }, { value: 'middle', text: 'Middle', hotkey: '2' }, { value: 'close', text: 'Close', hotkey: '3' }];

export const SizeItems = ({ onLevel, onShowAll }: { onLevel: (level: Level) => void; onShowAll: () => void }) => (
  <>
    <OneOf label="Size" value={useLevel()} options={SIZES} onChange={onLevel} />
    <DropdownMenuItem inset onSelect={onShowAll}>Show all<Key>0</Key></DropdownMenuItem>
  </>
);
