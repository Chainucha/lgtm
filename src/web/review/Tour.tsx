import { Check } from 'lucide-react';
import { byNeed, provenLine } from '../words.ts';
import { Article, type LayoutProps, LookedButton } from './Article.tsx';

/** Every decision below the other, so you walk through the whole task once from top to bottom. */
export function Tour({ toggle, seen, see, ...parts }: LayoutProps) {
  const { decisions } = parts.review;
  return (
    <section aria-label="Your decisions" className="space-y-6">
      <header>
        <div className="flex items-center gap-4"><h2 className="text-[15px] leading-[21px] font-bold">What you decided</h2>{toggle}</div>
        <p className="text-[13px] leading-[18px] text-soft">{provenLine(decisions)}</p>
      </header>
      <ol className="space-y-10">
        {byNeed(decisions).map((judged) => {
          const { id } = judged.decision;
          return (
            <li key={id}>
              <Article
                {...parts}
                judged={judged}
                looked={seen.includes(id)
                  ? <p className="flex h-8 items-center gap-1.5 text-soft"><Check aria-hidden className="size-4" />Looked at</p>
                  : <LookedButton onClick={() => see(id)}>Looked at it</LookedButton>}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
