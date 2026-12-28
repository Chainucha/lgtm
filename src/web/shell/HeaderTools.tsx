import type { LucideIcon } from 'lucide-react';
import { type ComponentProps, type ReactNode, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';

/** Puts the tools of a page into the row at its top. */
export function HeaderTools({ children }: { children: ReactNode }) {
  const [place, setPlace] = useState<Element | null>(null);
  useLayoutEffect(() => setPlace(document.getElementById('tools')), []);
  return place && createPortal(children, place);
}

/** A button in that row. In a narrow window it is only its icon, and the name shows when you point at it. */
export const ToolButton = ({ name, Icon, children, ...rest }: ComponentProps<typeof Button> & { name: string; Icon: LucideIcon }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <Button variant="ghost" size="sm" {...rest}><Icon aria-hidden /><span className="max-lg:sr-only">{name}</span>{children}</Button>
    </TooltipTrigger>
    <TooltipContent className="lg:hidden">{name}</TooltipContent>
  </Tooltip>
);
