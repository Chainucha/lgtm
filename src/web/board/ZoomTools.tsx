import { Maximize } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Choice } from '../components/Choice.tsx';
import type { Level } from './cards.ts';

const LEVELS: { value: Level; text: string }[] = [{ value: 'far', text: 'Far' }, { value: 'middle', text: 'Middle' }, { value: 'close', text: 'Close' }];

export const ZoomTools = ({ level, onLevel, onShowAll }: { level: Level; onLevel: (level: Level) => void; onShowAll: () => void }) => (
  <div data-tools className="absolute right-4 bottom-4 flex items-center gap-1 rounded-lg border border-line bg-header p-1 shadow-float">
    <Choice even label="How close" value={level} options={LEVELS} onChange={onLevel} />
    <Button variant="ghost" size="sm" onClick={onShowAll}><Maximize aria-hidden />Show all</Button>
  </div>
);
