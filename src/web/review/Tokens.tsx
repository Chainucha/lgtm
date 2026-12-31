import { ChevronRight } from 'lucide-react';
import { amount } from '../../core/weigh.ts';
import type { Review } from '../api.ts';
import { Sheet } from '../shell/Sheet.tsx';
import { readTokens, usedLine } from './tokens.ts';

type Tokens = NonNullable<Review['tokens']>;

export const TokensRow = ({ tokens, onOpen }: { tokens: Tokens; onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-md px-2 text-left text-label text-soft hover:bg-panel hover:text-text focus-visible:outline-2 focus-visible:outline-ring">
    <span className="flex-1">Weighted tokens</span>
    <span className="text-right tabular-nums">{usedLine(tokens)}</span>
    <ChevronRight aria-hidden className="size-4 shrink-0" />
  </button>
);

const Table = ({ title, rows }: { title: string; rows: { name: string; says: string; under?: string[] }[] }) => (
  <section className="space-y-2">
    <h3 className="text-label font-bold">{title}</h3>
    <dl className="space-y-2">
      {rows.map(({ name, says, under }) => (
        <div key={name} className="flex justify-between gap-4">
          <dt className="min-w-0"><span className="break-words">{name}</span>{under && <span className="flex flex-wrap gap-x-2 text-small wrap-anywhere text-soft">{under.map((one) => <span key={one}>{one}</span>)}</span>}</dt>
          <dd className="shrink-0 tabular-nums">{says}</dd>
        </div>
      ))}
    </dl>
  </section>
);

/** What the number on the page is made of, and what it means. */
export function TokensSheet({ review: { loop, open }, tokens, onClose }: { review: Review; tokens: Tokens; onClose: () => void }) {
  const { limit, missing, rows } = tokens;
  const { kinds, steps, models } = readTokens(tokens, loop);
  const weighted = (all: { name: string; used: number }[]) => all.map(({ name, used }) => ({ name, says: amount(used) }));
  return (
    <Sheet title="Tokens" onClose={onClose}>
      <div className="space-y-6">
        <div className="space-y-2">
          <p className="text-lead">{rows.length > 0 ? `${usedLine({ ...tokens, limit: null })} weighted tokens` : 'Not known'}</p>
          {missing && <p>{rows.length > 0 ? 'This count is not complete, so the task used more.' : 'This task used tokens, but lgtm has no count.'} Either lgtm could not read everything, or your chat changed during a step, or the task began before lgtm counted tokens.</p>}
          {open && <p className="text-soft">{limit === null ? 'This task has no limit.' : `The limit is ${amount(limit)}. Over it, the task stops and asks you before its next step.`}</p>}
        </div>
        {rows.length > 0 && (
          <>
            <Table title="Weighted, by step" rows={steps.map(({ name, used, models: names }) => ({ name, says: amount(used), under: names }))} />
            {models.length > 1 && <Table title="Weighted, by model" rows={weighted(models)} />}
            <Table title="As Claude counts them" rows={[{ name: 'Input', says: amount(kinds.input) }, { name: 'Written to the cache', says: amount(kinds.written) }, { name: 'Read from the cache', says: amount(kinds.read) }, { name: 'Output', says: amount(kinds.output) }]} />
          </>
        )}
        {rows.length > 0 && (
          <section className="space-y-2 text-soft">
            <h3 className="text-label font-bold text-text">What the number leaves out</h3>
            <p>Claude’s files leave out a little, such as what it uses to compact a conversation, so the real number is usually a little higher.</p>
          </section>
        )}
        <section className="space-y-2 text-soft">
          <h3 className="text-label font-bold text-text">What weighted means</h3>
          <p>Some tokens cost more than others. lgtm counts each one as the number of input tokens that cost the same on the same model. Output counts 5 times. Writing to the cache counts 1.25 or 2 times. Reading from the cache counts a tenth or less.</p>
          <p>It is no amount of money. It also doesn’t know that one model costs more than another, so a million on one model can cost more than a million on another.</p>
        </section>
      </div>
    </Sheet>
  );
}
