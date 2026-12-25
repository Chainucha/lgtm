import { CircleCheck, OctagonAlert } from 'lucide-react';
import type { Review } from '../api.ts';

const LAST_LINES = 6;
type Props = { review: Review; checks?: Review['checks']; first?: boolean };

/** What did not pass comes first, with the end of what it said. `first` is for a page where this is the proof. */
export const Checks = ({ review, checks = review.checks, first = false }: Props) => (
  <ul {...(first && { 'data-proof': '' })} className="space-y-3">
    {[...checks].sort((a, b) => Number(a.ok) - Number(b.ok)).map(({ name, ok, tests, seconds, command, isNew, end, log }) => {
      const Icon = ok ? CircleCheck : OctagonAlert;
      const ran = tests && [tests.failed > 0 && `${tests.failed} failed`, `${tests.passed} passed`].filter(Boolean).join(', ');
      return (
        <li key={name} className="space-y-3 rounded-lg bg-raised p-4">
          <div className="flex gap-3">
            <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${ok ? 'text-soft' : 'text-red'}`} />
            <div className="min-w-0 flex-1">
              <p className="break-words"><span className="font-medium">{name}</span> <span className={ok ? 'text-soft' : 'text-red'}>{ok ? 'passed' : 'failed'}</span></p>
              <p className="text-small text-soft">{ran && `${ran}, `}<span className="whitespace-nowrap">{Math.round(seconds)} s</span></p>
            </div>
            <a href={`/proof/${review.id}/${review.run}/${log}`} target="_blank" rel="noreferrer" aria-label={`Whole output of ${name}`} className="-my-2 -mr-2 flex h-11 shrink-0 items-center rounded-md px-2 text-label text-soft underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring">Whole output</a>
          </div>
          {!ok && <pre className="overflow-x-auto rounded-md bg-well p-3 font-mono text-small">{end.trimEnd().split('\n').slice(-LAST_LINES).join('\n')}</pre>}
          {!first && <code className="block font-mono text-small break-all text-soft">{command}</code>}
          {isNew && <p className="text-amber">This command is new in the project file.</p>}
        </li>
      );
    })}
  </ul>
);
