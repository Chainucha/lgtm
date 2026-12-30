const HALF_HOUR = 30 * 60_000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * When Claude can work again after "You've hit your 5-hour limit · resets 6:50am (Asia/Bangkok)", or null for any other
 * answer. The time is in this computer's own time zone. A weekly limit can name only the hour, so the task may
 * try too early, meet the limit again and pause again.
 */
export function limitEnds(answer: string, now: number): number | null {
  if (!/^You've hit your [\w-]+ limit\b/.test(answer.trim())) return null;
  const found = /resets (?:([A-Z][a-z]{2}) (\d{1,2}),? (?:at )?)?(\d{1,2})(?::(\d{2}))?(am|pm)/.exec(answer);
  if (!found) return now + HALF_HOUR;
  const [, month, day, hour, minute = '0', half] = found;
  const end = new Date(now);
  if (month) end.setMonth(MONTHS.indexOf(month.toLowerCase()), Number(day));
  end.setHours((Number(hour) % 12) + (half === 'pm' ? 12 : 0), Number(minute), 0, 0);
  if (end.getTime() <= now) {
    if (month) end.setFullYear(end.getFullYear() + 1);
    else end.setDate(end.getDate() + 1);
  }
  return end.getTime();
}

/** Claude stops an agent whose conversation is full again right after it compacted, for example with several big files. Then it can give no result. */
export const isTooFull = (answer: string): boolean => /^Autocompact is thrashing\b/.test(answer.trim());
export const TOO_FULL = 'Claude stopped it, because its conversation was full again right after it compacted. A larger size under Settings can help';
