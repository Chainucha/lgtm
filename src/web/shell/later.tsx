import { type ComponentType, lazy } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { useOffline } from '../api.ts';

/** An update replaces the files, so a page that was open before it can't find them any more. */
function NotLoaded() {
  const offline = useOffline();
  return (
    <div className="m-auto space-y-3 p-6 text-center">
      <p>{offline ? 'This page opens when lgtm runs again.' : 'lgtm was updated while this page was open.'}</p>
      <Button disabled={offline} onClick={() => location.reload()}>Load the page again</Button>
    </div>
  );
}

/** A page whose code is fetched when it first opens, so that a phone does not wait for pages it doesn't show. */
export const later = <Props extends object>(load: () => Promise<ComponentType<Props>>) =>
  lazy<ComponentType<Props>>(() => load().then((page) => ({ default: page }), () => ({ default: NotLoaded })));
