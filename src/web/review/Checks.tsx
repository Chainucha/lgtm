import type { Review } from '../api.ts';

export function Checks({ review }: { review: Review }) {
  if (review.run === null) return <p className="text-soft">lgtm runs them after the work is handed over.</p>;
  if (!review.checks.length) return <p className="text-amber">The project file lists no checks, so lgtm ran none.</p>;
  return (
    <ul className="space-y-3">
      {review.checks.map((check) => (
        <li key={check.name}>
          <p>
            <span className="font-medium">{check.name}</span>{' '}
            <span className={check.ok ? 'text-soft' : 'text-red'}>{check.ok ? 'passed' : 'failed'}</span>
            <span className="text-soft">
              {check.tests && `, ${check.tests.passed} tests passed and ${check.tests.failed} failed`}, {Math.round(check.seconds)} s.{' '}
              <a href={`/proof/${review.id}/${review.run}/${check.log}`} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">Whole output</a>
            </span>
          </p>
          <code className="block font-mono text-[13px] break-all text-soft">{check.command}</code>
          {check.isNew && <p className="text-amber">This command is new in the project file.</p>}
          {!check.ok && <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-header p-3 font-mono text-[13px]">{check.end}</pre>}
        </li>
      ))}
    </ul>
  );
}
