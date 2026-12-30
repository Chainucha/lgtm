import { ExternalLink } from 'lucide-react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import type { Review } from '../api.ts';
import { Sheet } from '../shell/Sheet.tsx';
import { Bar } from './Bar.tsx';
import type { Retry } from './Stopped.tsx';
import type { Sending } from './useSending.ts';

export const PullRequestLink = ({ pullRequest: { number, url } }: { pullRequest: NonNullable<Review['pullRequest']> }) => (
  <Button asChild variant="outline"><a href={url} target="_blank" rel="noreferrer">Pull request #{number}<ExternalLink aria-hidden /></a></Button>
);

/** The work waits at origin. Merging happens there, so here you can only have it back. */
export const AwayBar = ({ onBack }: { onBack: () => void }) => (
  <Bar><Button size="lg" variant="outline" className="@max-2xl:flex-1" onClick={onBack}>Send it back</Button></Bar>
);

/** What you type is kept, also when you close this. */
export const SendBackSheet = ({ retry: { hint, setHint, again, to }, sending: { busy, problem }, onClose }: { retry: Retry; sending: Sending; onClose: () => void }) => (
  <Sheet title="What should be different?" onClose={onClose}>
    <div className="space-y-3">
      <Textarea data-first autoFocus aria-label="What should be different?" rows={3} value={hint} onChange={(event) => setHint(event.target.value)} className="min-h-24" />
      <p className="text-small text-soft">The work goes back to {to}. You check it once more when it is ready.</p>
      {problem && <p role="alert" className="break-words text-red">{problem}</p>}
      <ActButton size="lg" busy={busy || !hint.trim()} className="max-sm:w-full" onClick={() => again(false)}>Send it back</ActButton>
    </div>
  </Sheet>
);
