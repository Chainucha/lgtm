import type { Review } from '../api.ts';
import { count } from '../words.ts';

const toneOf = (line: string) => {
  if (line.startsWith('+') && !line.startsWith('+++')) return 'bg-[#2c3a2e]';
  if (line.startsWith('-') && !line.startsWith('---')) return 'bg-[#40302f]';
  return line.startsWith('@@') ? 'text-soft' : '';
};

export function Changes({ review }: { review: Review }) {
  if (!review.files.length) return <p className="text-soft">No files changed.</p>;
  return (
    <div className="space-y-2">
      <p className="text-soft">{count(review.files.length, 'file')} changed since the task started</p>
      {review.files.map((file) => (
        <details key={file.path} className="rounded-md border border-faint">
          <summary className="cursor-pointer px-3 py-2 break-all">
            {file.path} <span className="text-soft">{file.added} added, {file.removed} removed</span>
          </summary>
          <pre className="overflow-x-auto border-t border-faint bg-header py-2 font-mono text-[13px]">
            {file.patch.split('\n').map((line, i) => <div key={i} className={`px-3 ${toneOf(line)}`}>{line || ' '}</div>)}
          </pre>
        </details>
      ))}
    </div>
  );
}
