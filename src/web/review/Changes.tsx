import type { Review } from '../api.ts';

const toneOf = (line: string) => {
  if (line.startsWith('+') && !line.startsWith('+++')) return 'bg-added';
  if (line.startsWith('-') && !line.startsWith('---')) return 'bg-removed';
  return line.startsWith('@@') ? 'text-soft' : '';
};

export function Changes({ files }: { files: Review['files'] }) {
  return (
    <div className="space-y-2">
      {files.map((file) => (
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
