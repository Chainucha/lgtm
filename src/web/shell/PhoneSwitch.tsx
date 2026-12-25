import { Bell, BellOff } from 'lucide-react';
import { useId, useState } from 'react';
import { Switch } from '@/components/ui/switch.tsx';
import { ActButton } from '../components/ActButton.tsx';
import { IconButton } from './IconButton.tsx';
import { usePhoneMessages } from './phone.ts';
import { Sheet } from './Sheet.tsx';

const TITLE = 'Tell me on this device';

/** Off until you turn it on, because each message goes through the servers of whoever made the browser. A browser without messages has no bell. */
export function PhoneSwitch() {
  const { state, said, problem, busy, turnOn, turnOff, test } = usePhoneMessages();
  const [open, setOpen] = useState(false);
  const label = useId();
  if (state === 'loading' || state === 'cannot') return null;
  const on = state === 'on';
  return (
    <>
      <IconButton name={`${TITLE}, ${on ? 'on' : 'off'}`} size="icon" className="-mt-1 -mr-2 size-11 shrink-0 text-soft [&_svg]:size-5" onClick={() => setOpen(true)}>{on ? <Bell aria-hidden /> : <BellOff aria-hidden />}</IconButton>
      {open && (
        <Sheet title="Messages" onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 has-disabled:cursor-default">
              <span id={label} className="font-medium">{TITLE}</span>
              <Switch aria-labelledby={label} checked={on} disabled={busy || state === 'add first' || state === 'refused'} onCheckedChange={(to) => void (to ? turnOn() : turnOff())} />
            </label>
            {state === 'add first' && <p>First add lgtm to your Home Screen: tap Share, then Add to Home Screen. Open it from there.</p>}
            {state === 'refused' && <p>Messages are blocked for lgtm. Allow them in the settings of this device.</p>}
            <p>You get one message when a task is ready for you, has a question or stopped, and none when work goes well.</p>
            <p className="text-label text-soft">A message names only the number of the task. It travels encrypted through Apple, Google, Mozilla or Microsoft, whoever made your browser. They see that it was sent, and not what it says.</p>
            {on && <ActButton variant="outline" busy={busy} onClick={test} className="h-11 w-full">Send a test message</ActButton>}
            <p role="status" className="text-soft empty:hidden">{said}</p>
            {problem && <p role="alert" className="text-red">{problem}</p>}
          </div>
        </Sheet>
      )}
    </>
  );
}
