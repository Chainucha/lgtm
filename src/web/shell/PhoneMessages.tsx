import { Bell } from 'lucide-react';
import { ActButton } from '../components/ActButton.tsx';
import { usePhoneMessages } from './phone.ts';

/** Off until you turn it on, because each message goes through the servers of Apple or Google. */
export function PhoneMessages() {
  const { state, said, problem, busy, turnOn, turnOff, test } = usePhoneMessages();
  if (state === 'loading' || state === 'cannot') return null;
  return (
    <details>
      <summary className="px-4 leading-[21px] font-bold"><Bell aria-hidden className="mr-2 inline size-4" />Messages on this device, {state === 'on' ? 'on' : 'off'}</summary>
      <div className="space-y-3 px-4 pt-2">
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
