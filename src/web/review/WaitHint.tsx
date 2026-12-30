import { CopyButton } from '../components/CopyButton.tsx';

/** How to put one task after another. Only the terminal can do it, so this gives the command. */
export const WaitHint = ({ command }: { command: string }) => (
  <div className="space-y-2 pt-4 pb-1 text-small text-soft">
    <p>To let this task wait for another, tell Claude in its terminal, or type:</p>
    <p className="flex flex-wrap items-center gap-3">
      <code className="rounded-md bg-well px-3 py-2 font-mono text-text">{command}</code>
      <CopyButton text={command}>Copy</CopyButton>
    </p>
    <p>Replace the words after | with your reason.</p>
  </div>
);
