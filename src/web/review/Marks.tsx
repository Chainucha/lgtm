import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import type { Box } from '../../core/proof.ts';
import { type Picture, useKept } from '../api.ts';
import { framed } from './look.ts';

/** The preview and the large view share the choice. */
export const useMarks = () => useKept('marks', true);

const share = (part: number, of: number) => `${(part / of) * 100}%`;
/** How much of the page a number needs. A line of text mostly has room at its right end, so a number there hides the least. */
const NUMBER_ROOM = { phone: 24, desktop: 40 };
function placeOf({ x, y, width }: Box, picture: Picture): string {
  const room = NUMBER_ROOM[picture.size];
  if (x + width + room <= picture.width) return 'top-0 left-full';
  return `right-0 ${y >= room ? 'bottom-full' : 'top-full'}`;
}

type MarksProps = { boxes: Box[]; picture: Picture; /** The one you went to. */ current?: number | undefined };

/** Lines around what changed. The text beside the picture says how many there are, so only the eye needs these. */
export const Marks = ({ boxes, picture, current }: MarksProps) =>
  boxes.map((box, i) => {
    const frame = framed(box, picture);
    const { x, y, width, height } = frame;
    return (
      <span key={i} aria-hidden data-mark className={`pointer-events-none absolute rounded-sm shadow-mark ${i === current ? 'outline-4 outline-amber' : ''}`} style={{ left: share(x, picture.width), top: share(y, picture.height), width: share(width, picture.width), height: share(height, picture.height) }}>
        {boxes.length > 1 && (
          <span className={`absolute flex h-5 min-w-5 items-center justify-center rounded-sm bg-amber px-1 text-small text-primary-foreground tabular-nums ${placeOf(frame, picture)}`}>{i + 1}</span>
        )}
      </span>
    );
  });

export function MarksButton() {
  const [on, setOn] = useMarks();
  const Icon = on ? Eye : EyeOff;
  return <Button variant="ghost" aria-pressed={on} className="px-3 text-soft" onClick={() => setOn(!on)}><Icon aria-hidden />Marks</Button>;
}
