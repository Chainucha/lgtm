import type { Review } from '../api.ts';
import { byWorth, openAtFirst } from './files.ts';

const toneOf = (line: string) => {
  if (line.startsWith('+') && !line.startsWith('+++')) return 'bg-added';
  if (line.startsWith('-') && !line.startsWith('---')) return 'bg-removed';
  return line.startsWith('@@') ? 'text-soft' : '';
};
const MOST_OPEN = 400;

/** `open` shows as many files as you can read at once. On a phone you open what you want to see. */
export function Changes({ files, open = false }: { files: Review['files']; open?: boolean }) {
  const sorted = byWorth(files);
  const opened = open ? openAtFirst(sorted, MOST_OPEN) : null;
  return (
    <div className="space-y-2">
      {sorted.map(({ path, added, removed, patch }) => (
        <details key={path} open={opened?.has(path)} className="rounded-md border border-faint">
          <summary className="flex min-h-11 items-center gap-3 px-3 py-2">
            <span className="min-w-0 flex-1 text-label break-all">{path}</span>
            <span className="shrink-0 text-small text-soft tabular-nums"><span className="sr-only">{added} added, {removed} removed</span><span aria-hidden>+{added} -{removed}</span></span>
          </summary>
          <pre className="border-t border-faint bg-well py-2 font-mono text-small wrap-anywhere whitespace-pre-wrap">
            {patch.split('\n').map((line, i) => <div key={i} className={`pr-3 pl-7 -indent-4 ${toneOf(line)}`}>{line || ' '}</div>)}
          </pre>
        </details>
      ))}
    </div>
  );
}
