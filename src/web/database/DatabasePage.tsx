import { ChevronLeft } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { DatabaseAnswer } from '../../server/database.ts';
import type { Backup } from '../../store/backups.ts';
import { ask, messageOf, post, useRepeated } from '../api.ts';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { bytesText, count, timeOf } from '../words.ts';

/** lgtm counts the files each time, and nothing here changes fast. */
const EVERY_MS = 60_000;

/** What lgtm keeps on this computer: how much room it takes, a copy of it, and what can go. */
export function DatabasePage() {
  const { value, problem, load } = useRepeated<DatabaseAnswer>('/api/database', EVERY_MS);
  if (!value) return problem ? <EmptyState title="Nothing to show">{problem.message}</EmptyState> : <GhostCards />;
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 p-4 sm:p-6">
      <header className="space-y-1">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-soft"><a href="#/settings"><ChevronLeft aria-hidden />Settings</a></Button>
        <h1 className="text-title">Database</h1>
        <p className="text-soft">All that lgtm keeps about your tasks is on this computer, in <span className="font-mono text-label break-all">{value.home}</span>.</p>
      </header>
      <Space size={value.size} />
      <Backups value={value} load={load} />
    </main>
  );
}

export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-3">
    <h2 className="text-label font-bold">{title}</h2>
    {children}
  </section>
);

function Space({ size: { tasks, database, pictures, proof, backups } }: Pick<DatabaseAnswer, 'size'>) {
  const rows: [name: string, bytes: number, about: string][] = [
    ['Tasks', database, `${count(tasks, 'task')} with their history, your comments, the lessons and the tokens`],
    ['Pictures', pictures.bytes, `${count(pictures.files, 'picture')} that lgtm took of the work`],
    ['Other proof', proof.bytes, `${count(proof.files, 'file')}, mostly what the checks said`],
    ['Backups', backups, 'Copies of the tasks, without pictures'],
  ];
  return (
    <Part title="Space">
      <dl className="divide-y divide-faint rounded-lg bg-raised px-4">
        {rows.map(([name, bytes, about]) => (
          <div key={name} className="grid grid-cols-[1fr_auto] gap-x-4 py-3">
            <dt className="font-medium">{name}</dt>
            <dd className="text-right tabular-nums">{bytesText(bytes)}</dd>
            <dd className="col-span-2 text-small text-soft">{about}</dd>
          </div>
        ))}
      </dl>
    </Part>
  );
}

const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono break-all">{children}</span>;

function Backups({ value: { home, size, backups: { folder, last, all } }, load }: { value: DatabaseAnswer; load: () => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const backUp = async () => {
    setBusy(true);
    try {
      const made = (await (await ask('/api/database/backup', post())).json()) as Backup;
      toast(`The backup is ready, ${bytesText(made.bytes)}.`);
      setWrong('');
    } catch (error) {
      setWrong(messageOf(error));
    }
    await load();
    setBusy(false);
  };
  return (
    <Part title="Backup">
      <div className="space-y-3 rounded-lg bg-raised p-4">
        <p>A backup is a copy of the tasks with all that lgtm knows about them. It holds no pictures and no logs.</p>
        <ActButton busy={busy} onClick={() => void backUp()}>Back up now</ActButton>
        {wrong && <p role="alert" className="break-words text-red">{wrong}</p>}
        {last.length > 0 && (
          <ul aria-label="The last backups" className="divide-y divide-faint border-y border-faint">
            {last.map(({ name, at, bytes }) => (
              <li key={name} className="flex flex-wrap items-baseline gap-x-4 py-2">
                <span className="tabular-nums">{timeOf(at)}</span>
                <span className="min-w-0 flex-1 font-mono text-small break-all text-soft">{name}</span>
                <span className="text-small tabular-nums">{bytesText(bytes)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-small text-soft">
          {all > last.length && `${count(all - last.length, 'older one')} ${all - last.length === 1 ? 'is' : 'are'} there too. `}
          They are in <Mono>{folder}</Mono>. lgtm makes one by itself before it deletes anything, and it never deletes a backup. All that is in that folder takes {bytesText(size.backups)}.
        </p>
        <details className="text-small text-soft">
          <summary className="w-fit content-center hover:text-text pointer-coarse:min-h-11">Go back to a backup</summary>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>Run <Mono>lgtm stop</Mono> in a terminal.</li>
            <li>In <Mono>{home}</Mono>, move <Mono>lgtm.db</Mono> into another folder, and <Mono>lgtm.db-wal</Mono> and <Mono>lgtm.db-shm</Mono> with it when they are there.</li>
            <li>Copy the backup into <Mono>{home}</Mono> and name the copy <Mono>lgtm.db</Mono>.</li>
            <li>Run <Mono>lgtm restart</Mono>.</li>
          </ol>
          <p className="mt-2">lgtm then knows only what it knew at that time. Your code, the branches and the pictures stay as they are now, so a picture that was deleted does not come back.</p>
        </details>
      </div>
    </Part>
  );
}
