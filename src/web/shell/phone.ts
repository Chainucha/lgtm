import { useCallback, useEffect, useState } from 'react';
import { ask, messageOf, send } from '../api.ts';

/** `cannot`: this browser has no messages. On an iPhone they exist only for a page on the Home Screen. `refused`: you said no before, and only the settings of the phone change that. */
export type PhoneState = 'loading' | 'cannot' | 'add first' | 'refused' | 'off' | 'on';

const isApple = () => /iPhone|iPad/.test(navigator.userAgent);
const bytesOf = (key: string) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0));

async function subscriptionNow(): Promise<PushSubscription | null> {
  const worker = await navigator.serviceWorker.getRegistration();
  return (await worker?.pushManager.getSubscription()) ?? null;
}

/** Messages on this device. Nothing is asked and nothing is set up before you turn them on. */
export function usePhoneMessages() {
  const [state, setState] = useState<PhoneState>('loading');
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const look = useCallback(async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return setState(isApple() ? 'add first' : 'cannot');
    if (Notification.permission === 'denied') return setState('refused');
    setState((await subscriptionNow()) ? 'on' : 'off');
  }, []);
  useEffect(() => void look(), [look]);

  const act = async (work: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setSaid('');
    setProblem('');
    try {
      setSaid(await work());
    } catch (error) {
      setProblem(messageOf(error));
    }
    await look();
    setBusy(false);
  };

  return {
    state, said, problem, busy,
    turnOn: () =>
      act(async () => {
        // First, because an iPhone asks only right after a tap.
        if ((await Notification.requestPermission()) !== 'granted') return '';
        const { publicKey } = (await (await ask('/api/phones')).json()) as { publicKey: string };
        await navigator.serviceWorker.register('/sw.js');
        const worker = await navigator.serviceWorker.ready;
        const own = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesOf(publicKey) });
        try {
          const { endpoint, keys } = own.toJSON();
          await send('POST', '/api/phones', { endpoint, keys });
        } catch (error) {
          await own.unsubscribe();
          throw error;
        }
        return 'Messages are on.';
      }),
    turnOff: () =>
      act(async () => {
        const own = await subscriptionNow();
        if (own) {
          await send('POST', '/api/phones/remove', { endpoint: own.endpoint });
          await own.unsubscribe();
        }
        return 'Messages are off.';
      }),
    test: () =>
      act(async () => {
        await send('POST', '/api/phones/test', { endpoint: (await subscriptionNow())?.endpoint ?? '' });
        return 'Sent. It arrives in a few seconds.';
      }),
  };
}
