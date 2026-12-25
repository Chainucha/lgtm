import { Copy } from 'lucide-react';
import type { SessionLine } from './api.ts';
import { CopyButton } from './components/CopyButton.tsx';
import { howToFind } from './work.ts';

type Props = { session: SessionLine; className?: string };

export const CopyFolder = ({ session: { folder }, ...look }: Props) => folder && <CopyButton text={folder} {...look}><Copy aria-hidden />Copy folder</CopyButton>;

/** Stands in the place of "Show terminal" for a chat outside Orca. It goes into a row that wraps. */
export function FindChat({ session, ...look }: Props) {
  const { where } = session;
  if (where === 'orca') return null;
  return (
    <>
      <p className="min-w-60 flex-1 text-[13px] leading-[18px] break-words text-soft">{howToFind({ ...session, where })}</p>
      <CopyFolder session={session} {...look} />
    </>
  );
}
