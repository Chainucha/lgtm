import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { messageOf, type Review, send } from '../api.ts';
import { count, lacksProof } from '../words.ts';

type Props = { review: Review; seen: string[]; reload: () => Promise<void> };

/** How many decisions the bar names. A longer list is easier to read above. */
const NAMED = 2;

/** The only place where a task gets your yes. */
export function Decide({ review, seen, reload }: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    try {
      await send('POST', `/api/tasks/${review.id}/${path}`, body);
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
    }
    await reload();
    setBusy(false);
  };

  if (review.canRetry) {
    return (
      <Bar problem={problem} text="Try again starts the step over. If the terminal of this task is closed, open Claude in the project and tell it to run the retry command below, so lgtm knows the new terminal." extra={`lgtm retry ${review.id}`}>
        <Button disabled={busy} onClick={() => act('retry', { why: '' })}>Try again</Button>
      </Bar>
    );
  }
  if (!review.yourTurn) return null;

  const waiting = review.comments.filter((comment) => !comment.sent).length;
  if (waiting) {
    return (
      <Bar problem={problem} text={`${count(waiting, 'comment')} not sent yet. They go to the terminal of this task as one request. To approve instead, remove them first.`}>
        <Button disabled={busy} onClick={() => act('changes')}>Ask for {waiting === 1 ? 'this change' : 'these changes'}</Button>
      </Bar>
    );
  }

  const open = review.parts.filter((part) => !part.approved);
  const together = open.filter((part) => part.risk !== 'high');
  const alone = open.filter((part) => part.risk === 'high');
  const next = review.steps[review.steps.findIndex((step) => step.state === 'now') + 1]?.name;
  const after = next ? `, start ${next.toLowerCase()}` : ', finish the task';
  const approve = (parts: string[]) => act('approve', { parts, version: review.version });

  const unseen = review.decisions.filter(({ decision }) => !seen.includes(decision.id));
  const ready = unseen.length ? 'outline' : 'default';
  const unproven = review.decisions.filter(lacksProof);
  const text = [
    unseen.length > NAMED
      ? `You looked at ${review.decisions.length - unseen.length} of ${review.decisions.length} decisions.`
      : unseen.length ? `Not looked at yet: ${unseen.map(({ decision }) => decision.text).join('; ')}.` : 'You looked at everything.',
    unproven.length ? `No valid proof for ${count(unproven.length, 'decision')}. The task will say "approved without evidence".` : '',
    review.parts.length > open.length ? `Already approved: ${review.parts.filter((part) => part.approved).map((part) => part.name).join(', ')}.` : '',
  ].filter(Boolean).join(' ');

  return (
    <Bar problem={problem} text={text}>
      {review.parts.length === 0 && <Button variant={ready} disabled={busy} onClick={() => approve([])}>Looks right{after}</Button>}
      {together.length > 0 && (
        <Button variant={ready} disabled={busy} onClick={() => approve(together.map((part) => part.id))} title={together.map((part) => part.name).join(', ')}>
          {alone.length ? `Looks right: ${together.length === 1 ? together[0]!.name : `${together.length} low and medium-risk parts`}` : `Looks right${after}`}
        </Button>
      )}
      {alone.map((part) => (
        <Button key={part.id} variant="outline" disabled={busy} onClick={() => approve([part.id])}>
          High risk, looks right: {part.name}
        </Button>
      ))}
    </Bar>
  );
}

function Bar({ text, extra, problem, children }: { text: string; extra?: string; problem: string; children: React.ReactNode }) {
  return (
    <section aria-label="Your decision" className="sticky bottom-0 border-t border-line bg-header px-6 py-4">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4">
        <div className="min-w-60 flex-1 text-soft">
          <p className="break-words">{text}</p>
          {extra && <code className="font-mono text-text">{extra}</code>}
          {problem && <p role="alert" className="text-red">{problem}</p>}
        </div>
        <div className="flex flex-wrap gap-2 [&_button]:h-auto [&_button]:min-h-10 [&_button]:whitespace-normal">{children}</div>
      </div>
    </section>
  );
}
