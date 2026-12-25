import type { StepLine } from '../../server/review.ts';

const FILL = { past: 'h-1 bg-dim', now: 'h-1.5 bg-text', next: 'h-1 bg-line' };

/** The steps of a task as a bar. */
export function StepTrack({ steps, named = false }: { steps: StepLine[]; named?: boolean }) {
  const at = steps.findIndex(({ state }) => state === 'now');
  const step = steps[at];
  const only = steps.length > 6;
  return (
    <div role="img" aria-label={step ? `Step ${at + 1} of ${steps.length}, ${step.name}` : 'All steps are done'} className="flex gap-1">
      {steps.map(({ name, state }, i) => (
        <span key={i} className="min-w-0 flex-1">
          <span className="flex h-1.5 items-center"><span className={`w-full rounded-full transition-colors duration-240 ${FILL[state]}`} /></span>
          {named && <span className={`mt-1 block text-[13px] leading-[18px] whitespace-nowrap ${state === 'now' ? 'font-medium text-text' : only ? 'invisible' : 'truncate text-dim'}`}>{name}</span>}
        </span>
      ))}
    </div>
  );
}
