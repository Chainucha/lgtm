import type { Helper } from '../../host/host.ts';
import type { SessionLine } from '../api.ts';

/** `stopped`: you interrupted its chat, and it never gave an answer. */
export type HelperState = 'waiting' | Helper['state'] | 'stopped';

/** What a helper writes this soon after you interrupted its chat still belongs to the interruption. */
const STOP_MS = 5_000;

/** Claude doesn't mark a helper that was cut off, so for 10 minutes the server still takes it for one at work. */
export const helperState = ({ state, heardAt }: Pick<Helper, 'state' | 'heardAt'>, chat: SessionLine): HelperState =>
  state !== 'finished' && chat.state === 'stopped' && heardAt <= chat.since + STOP_MS ? 'stopped' : state;

/** Of private helpers only the numbers are known, so an interrupted one counts as nobody at work. */
export const helpersAtWork = (chat: SessionLine): number =>
  chat.helpersPrivate ? (chat.state === 'stopped' ? 0 : chat.helperCount.working) : chat.helpers.filter((helper) => helperState(helper, chat) === 'working').length;

/** It does something now, waits for you, or waits for its helpers. */
export const isBusy = (chat: SessionLine): boolean => chat.state === 'working' || chat.state === 'waiting' || helpersAtWork(chat) > 0;
