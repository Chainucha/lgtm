import { Eye } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { CopyFolder, FindChat } from '../FindChat.tsx';
import { ShowSessionTerminal, ShowTaskTerminal } from '../ShowTerminal.tsx';
import { addressOf, canShow, contestIn, offersTerminal } from '../work.ts';
import type { Card } from './cards.ts';

/** With `brief` there is no room for sentences. */
type Props = { card: Card; loud?: boolean; both?: boolean; brief?: boolean };

/** What you can do with a card, the likely next step first. */
export function Actions({ card: { key, item, mark }, loud = true, both = true, brief = false }: Props) {
  const look = (first: boolean) => ({ variant: first && loud ? 'default' : 'outline', className: 'h-9' }) as const;
  if (item.kind === 'session' && !canShow(item.session.where)) return brief ? <CopyFolder session={item.session} className="h-9" /> : <FindChat session={item.session} className="h-9" />;
  if (item.kind === 'session') return item.session.open ? <ShowSessionTerminal id={key} {...look(true)} /> : <p className="text-small text-soft">Its terminal is closed.</p>;

  const terminal = item.task.open && offersTerminal(item);
  const terminalFirst = mark === 'asks' && terminal;
  const open = (
    <Button key="open" asChild {...look(!terminalFirst)}>
      <a href={addressOf(item.task)}>{mark === 'ready' && <Eye aria-hidden />}{contestIn(item.task) ? 'Open contest' : mark === 'ready' ? 'Open review' : 'Open task'}</a>
    </Button>
  );
  const show = terminal && <ShowTaskTerminal key="show" task={item.session?.task ?? item.task.id} {...look(!!terminalFirst)} />;
  const [first, second] = terminalFirst ? [show, open] : [open, show];
  return <>{first}{both && second}</>;
}
