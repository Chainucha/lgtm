import { ArrowLeft, Check } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { LGTM, MAIN } from '../../core/loop.ts';
import type { Role } from '../../server/teams.ts';
import { whoIs } from '../words.ts';
import { iconOf } from './Loop.tsx';

type Choice = { who: string; about: string; group: string; note?: string };
const NOT_AGENTS: Choice[] = [
  { who: MAIN, about: 'The Claude chat where you decided. It can change files and run commands.', group: 'Without an agent' },
  { who: LGTM, about: "Runs your project's checks itself, so the proof is not somebody's word.", group: 'Without an agent' },
];
const GROUP = { user: 'Your agents', project: 'From a project', 'built-in': 'Built into Claude' };

/** Takes the place of the form. 20 agents with a description need the room, and one way works at every width. */
export function WhoPicker({ step, who, roles, onPick, onBack }: { step: string; who: string; roles: Role[]; onPick: (who: string) => void; onBack: () => void }) {
  const [search, setSearch] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const wanted = search.trim().toLowerCase();
  const all: Choice[] = [
    ...NOT_AGENTS,
    ...(['user', 'project', 'built-in'] as const).flatMap((where) => roles.filter((role) => role.where === where).map((role) => ({
      who: role.name, about: role.description, group: GROUP[where],
      note: [role.projects ? `Only in ${role.projects.join(' and ')}` : '', role.canRunCommands ? '' : "Can't run commands"].filter(Boolean).join('. '),
    }))),
  ];
  const found = all.filter((one) => !wanted || `${whoIs(one.who)} ${one.about}`.toLowerCase().includes(wanted));
  useEffect(() => void box.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }), []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      return onBack();
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const stops = [...box.current!.querySelectorAll<HTMLElement>('input, [data-choice]')];
    stops[Math.max(0, Math.min(stops.length - 1, stops.indexOf(document.activeElement as HTMLElement) + by))]?.focus();
  };
  return (
    <div ref={box} onKeyDown={onKeyDown} className="picker-in space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}><ArrowLeft aria-hidden />Back</Button>
        <h3 className="truncate font-medium">Who does {step || 'this step'}?</h3>
      </div>
      <Input autoFocus aria-label="Search agents" placeholder="Search agents" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && found[0] && onPick(found[0].who)} />
      {[...Map.groupBy(found, ({ group }) => group)].map(([group, choices]) => (
        <section key={group}>
          <h4 className="text-[13px] text-dim">{group}</h4>
          <ul className="-mx-2 mt-1">
            {choices.map((one) => {
              const Icon = iconOf(one.who);
              return (
                <li key={one.who}>
                  <button type="button" data-choice aria-current={one.who === who || undefined} onClick={() => onPick(one.who)} className="flex w-full cursor-pointer gap-3 rounded-md px-2 py-2 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-ring aria-[current]:bg-lift">
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-soft" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium break-words">{whoIs(one.who)}</span>
                      <span className="line-clamp-2 text-[13px] leading-[18px] text-soft">{one.about}</span>
                      {one.note && <span className="block text-[13px] leading-[18px] text-dim">{one.note}</span>}
                    </span>
                    {one.who === who && <Check aria-hidden className="mt-0.5 size-4 shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!found.length && <p className="text-soft">No agent called "{search.trim()}".</p>}
      {!roles.some(({ where }) => where === 'user') && !wanted && <p className="text-[13px] text-soft">You have no agent files yet. Claude Code keeps them in .claude/agents.</p>}
    </div>
  );
}
