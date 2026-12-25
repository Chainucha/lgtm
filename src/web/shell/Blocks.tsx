import type { ReactNode } from 'react';
import { type Form, GAP, INDENT, place, type Placed, type Tree } from './blocks.ts';
import { useWidth } from './useWidth.ts';

export const BLOCK = 'rounded-lg border bg-raised';
const TOP = 'max-w-120';
const NONE: ReadonlySet<string> = new Set();
const TURN = { down: '', right: '-rotate-90', left: 'rotate-90', up: 'rotate-180' };

/** The head of an arrow, 10 px. Its colour is the colour of the text. */
export const Head = ({ to, className = 'text-input', style }: { to: keyof typeof TURN; className?: string; style?: React.CSSProperties }) => (
  <svg aria-hidden viewBox="0 0 10 10" style={style} className={`absolute size-2.5 fill-current ${TURN[to]} ${className}`}><path d="M0 1h10L5 10z" /></svg>
);

/** Something that is over folds before it goes away. */
export const Folds = ({ gone, children }: { gone: boolean; children: ReactNode }) => (
  <div className={`grid transition-[grid-template-rows] duration-180 ease-settle motion-reduce:transition-none ${gone ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}>
    <div className="min-h-0 min-w-0 overflow-hidden">{children}</div>
  </div>
);

type Props<T> = {
  tree: Tree<T>;
  /** A box as wide as its place, with the look of `BLOCK`. */
  draw: (item: T) => ReactNode;
  /** The blocks that go away right now. */
  gone?: ReadonlySet<string>;
};

/** Blocks with arrows from each one to those that come from it. In the page it is a list in a list, so the arrows can be heard too. */
export function Blocks<T>({ tree, draw, gone = NONE }: Props<T>) {
  const { ref, width } = useWidth<HTMLUListElement>();
  return <ul ref={ref}>{width > 0 && <li><Branch branch={place(tree, width)} width={TOP} draw={draw} gone={gone} /></li>}</ul>;
}

function Branch<T>({ branch: { item, form, children }, width, draw, gone }: { branch: Placed<T>; width: string } & Required<Omit<Props<T>, 'tree'>>) {
  const oneColumn = form?.kind === 'hanging' && form.columns === 1;
  // In a chain every block is as wide as the one before it.
  const next = form?.kind === 'hanging' ? '' : children.length === 1 && width !== TOP ? width : 'max-w-80';
  return (
    <>
      {/* A single line comes down at the left, so the block must reach that far. */}
      <div className={`mx-auto ${oneColumn ? '' : width}`}>{draw(item)}</div>
      {form && (
        <ul className={`relative grid ${form.kind === 'hanging' ? 'grid-flow-col' : ''} ${form.kind === 'beside' ? 'pt-3' : oneColumn ? '' : 'pt-6'}`} style={gridOf(form)}>
          {children.map((child, i) => (
            <li key={child.key} className={`row-in relative min-w-0 transition-opacity duration-180 motion-reduce:transition-none ${gone.has(child.key) ? 'opacity-0' : ''} ${form.kind === 'beside' ? 'pt-4' : 'pt-3'}`} style={form.kind === 'hanging' ? { paddingLeft: INDENT } : {}}>
              {form.kind === 'beside' ? <FromAbove first={i === 0} last={i === children.length - 1} /> : <FromTheSide last={i === children.length - 1 || (i + 1) % form.rows === 0} />}
              <Folds gone={gone.has(child.key)}><Branch branch={child} width={next} draw={draw} gone={gone} /></Folds>
            </li>
          ))}
          {!oneColumn && <Stem form={form} />}
        </ul>
      )}
    </>
  );
}

const gridOf = (form: Form) =>
  form.kind === 'beside'
    ? { columnGap: GAP, gridTemplateColumns: form.widths.map((width) => `minmax(0, ${width}fr)`).join(' ') }
    : { gridTemplateColumns: `repeat(${form.columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${form.rows}, auto)` };

const line = 'absolute border-input';
/** Where the line of a hanging column stands, from its left edge. */
const SPINE = 10;

/** From the middle of a parent down, and for hanging columns on to the line of each. */
function Stem({ form }: { form: Form }) {
  const down = <span className={`${line} top-0 left-[calc(50%-1px)] h-3 border-l-2`} />;
  if (form.kind === 'beside') return <li aria-hidden className="contents">{down}</li>;
  const at = (column: number) => `calc(${(100 * column) / form.columns}% + ${SPINE}px)`;
  return (
    <li aria-hidden className="contents">
      {down}
      <span className={`${line} top-3 h-3 rounded-t-lg border-x-2 border-t-2`} style={{ left: at(0), width: `calc(${(100 * (form.columns - 1)) / form.columns}% + 2px)` }} />
      {Array.from({ length: form.columns - 2 }, (_, i) => <span key={i} className={`${line} top-3 h-3 border-l-2`} style={{ left: at(i + 1) }} />)}
    </li>
  );
}

/** Down into the middle of a block. The outer ones bend, and reach half a gap over their edge to meet the next. */
function FromAbove({ first, last }: { first: boolean; last: boolean }) {
  const over = -GAP / 2;
  return (
    <span aria-hidden>
      {first && last && <span className={`${line} top-0 left-[calc(50%-1px)] h-2 border-l-2`} />}
      {first && !last && <span className={`${line} top-0 left-[calc(50%-1px)] h-2 rounded-tl-lg border-t-2 border-l-2`} style={{ right: over }} />}
      {last && !first && <span className={`${line} top-0 right-[calc(50%-1px)] h-2 rounded-tr-lg border-t-2 border-r-2`} style={{ left: over }} />}
      {!first && !last && <><span className={`${line} top-0 border-t-2`} style={{ left: over, right: over }} /><span className={`${line} top-0 left-[calc(50%-1px)] h-2 border-l-2`} /></>}
      <Head to="down" className="top-1.5 left-[calc(50%-5px)] text-input" />
    </span>
  );
}

/** Off the line of its column, and into the first line of a block. */
const FromTheSide = ({ last }: { last: boolean }) => (
  <span aria-hidden>
    {!last && <span className={`${line} inset-y-0 border-l-2`} style={{ left: SPINE }} />}
    <span className={`${line} top-0 h-8 rounded-bl-lg border-b-2 border-l-2`} style={{ left: SPINE, width: INDENT - SPINE - 6 }} />
    <Head to="right" style={{ left: INDENT - 10, top: 26 }} />
  </span>
);
