import { CopyButton } from '../components/CopyButton.tsx';

/** The command that lets one task wait for another, ready to copy. */
export function LinkCommand({ first, second }: { first: number; second: number }) {
  const command = `lgtm link ${second} --after ${first}`;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
      <code className="rounded-md bg-raised px-3 py-2 font-mono text-[13px] text-text">{command}</code>
      <CopyButton text={command}>Copy</CopyButton>
    </div>
  );
}
