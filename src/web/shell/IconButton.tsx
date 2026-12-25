import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';

/** A button with only an icon. Its name shows when you point at it. */
export const IconButton = ({ name, ...rest }: Omit<ComponentProps<typeof Button>, 'aria-label'> & { name: string }) => (
  <Tooltip>
    <TooltipTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={name} {...rest} /></TooltipTrigger>
    <TooltipContent>{name}</TooltipContent>
  </Tooltip>
);
