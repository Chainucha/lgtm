import type { BoardView } from '../../store/board.ts';
import { useKept } from '../api.ts';
import type { Option } from '../shell/ViewMenu.tsx';

/** How the board looks: by how much something matters now, or on a canvas where cards keep the place you give them. */
export type Look = 'importance' | BoardView;
export const LOOKS: Option<Look>[] = [{ value: 'importance', text: 'Importance' }, { value: 'project', text: 'Project' }, { value: 'team', text: 'Team' }];

/** A browser can still have a look that is gone. Not `board.view`: that holds a choice from before Importance, and would hide it. */
export function useLook(): [Look, (to: Look) => void] {
  const [kept, keep] = useKept<string>('board.look', 'importance');
  return [LOOKS.find(({ value }) => value === kept)?.value ?? 'importance', keep];
}
