import { Check } from 'lucide-react';
import { useRef } from 'react';
import { provenLine } from '../words.ts';
import { Article, type LayoutProps, LookedButton } from './Article.tsx';
import { type Decided, idOf, readDecisions } from './decided.ts';

/** Every decision below the other, so you walk through the whole task once from top to bottom. */
export function Tour({ toggle, seen, see, ...parts }: LayoutProps) {
  const { all, isTree } = readDecisions(parts.review.decisions);
  const headings = useRef(new Map<string, HTMLElement>());
  const goTo = (one: Decided) => {
    const heading = headings.current.get(idOf(one));
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'center' });
  };
  return (
    <section aria-label="Your decisions" className="space-y-6">
      <header>
        <div className="flex items-center gap-4"><h2 className="text-[15px] leading-[21px] font-bold">What you decided</h2>{toggle}</div>
        <p className="text-[13px] leading-[18px] text-soft">{provenLine(parts.review.decisions)}</p>
      </header>
      <ol className="space-y-10">
        {all.map((branch) => {
          const id = idOf(branch);
          return (
            <li key={id}>
              <Article
                {...parts}
                branch={branch}
                numbered={isTree}
                onParent={goTo}
                headingRef={(element) => void (element ? headings.current.set(id, element) : headings.current.delete(id))}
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
