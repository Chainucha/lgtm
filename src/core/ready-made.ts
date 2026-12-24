import { LGTM, MAIN, type Step, type Team, YOU } from './loop.ts';

const step = (id: string, name: string, who: string, hands_over: string, if_fails?: string): Step => ({
  id, name, who, hands_over, tries: 2, ...(if_fails && { if_fails }),
});
const yourStep = step('you', 'You check', YOU, 'Your yes, or your comments', 'do');

export const READY_MADE: Record<string, Team> = {
  build: {
    name: 'Build',
    adviser: true,
    steps: [
      step('plan', 'Plan', 'tech-lead', 'A plan that covers every decision'),
      step('do', 'Do', MAIN, 'The change, on its own branch'),
      step('check', 'Check', LGTM, 'Proof for every decision', 'do'),
      yourStep,
      step('review', 'Code review', 'code-reviewer', 'Problems found, with file and line', 'do'),
    ],
  },
  design: {
    name: 'Design',
    adviser: true,
    steps: [
      step('plan', 'Plan', 'ux-ui-designer', 'A layout, with a reason for each choice'),
      step('do', 'Do', MAIN, 'The screen, working in a browser'),
      step('check', 'Check', LGTM, 'Screenshots at phone and desktop width', 'do'),
      yourStep,
      step('review', 'Code review', 'code-reviewer', 'Problems found, with file and line', 'do'),
    ],
  },
  research: {
    name: 'Research',
    adviser: true,
    steps: [
      step('plan', 'Plan', 'researcher', 'The questions to answer'),
      step('do', 'Do', 'researcher', 'Answers, each with a source'),
      step('check', 'Check', LGTM, 'Proof that every source opens', 'do'),
      yourStep,
      step('review', 'Last look', 'adviser', 'Anything that clashes with your wiki', 'do'),
    ],
  },
};
