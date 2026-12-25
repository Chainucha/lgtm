import { Bell, ChevronDown } from 'lucide-react';
import { ActButton } from '../components/ActButton.tsx';
import { usePhoneMessages } from './phone.ts';

/** Off until you turn it on, because each message goes through the servers of Apple or Google. */
export function PhoneMessages() {
  const { state, said, problem, busy, turnOn, turnOff, test } = usePhoneMessages();
  if (state === 'loading' || state === 'cannot') return null;
  return (
    <details className="group/fold">
      <summary className="flex h-12 list-none items-center gap-2 text-label text-soft [&::-webkit-details-marker]:hidden"><Bell aria-hidden className="size-4" /><span className="min-w-0 flex-1 truncate">Messages on this device, {state === 'on' ? 'on' : 'off'}</span><ChevronDown aria-hidden className="size-4 shrink-0 group-open/fold:rotate-180" /></summary>
      <div className="space-y-3 pb-4">
        <p className="text-soft">One message when a task needs you, and none when work goes well. It names only the number of the task. It goes through Apple or Google, encrypted, so they see that a message was sent and not what it says.</p>
        {state === 'add first' && <p>First add lgtm to your Home Screen: tap Share, then Add to Home Screen. Open it from there.</p>}
        {state === 'refused' && <p>Messages are blocked for lgtm. Allow them in the settings of this device.</p>}
        {state === 'off' && <ActButton busy={busy} onClick={turnOn} className="h-11">Tell me on this device</ActButton>}
        {state === 'on' && (
          <div className="flex flex-wrap gap-3">
            <ActButton busy={busy} onClick={test} className="h-11">Send a test message</ActButton>
            <ActButton busy={busy} variant="outline" onClick={turnOff} className="h-11">Turn off</ActButton>
          </div>
        )}
        <p role="status" className="text-soft">{said}</p>
        {problem && <p role="alert" className="text-red">{problem}</p>}
      </div>
    </details>
  );
}
