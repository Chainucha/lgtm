import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { Tailscale } from './access.ts';

const FRESH_MS = 60_000;

const status = z.object({
  Self: z.object({ DNSName: z.string().min(1), UserID: z.number() }),
  User: z.record(z.string(), z.object({ LoginName: z.string().min(1) })),
});

export function readStatus(json: string): Tailscale | null {
  const { Self, User } = status.parse(JSON.parse(json));
  const login = User[Self.UserID]?.LoginName;
  return login ? { host: Self.DNSName.replace(/\.$/, '').toLowerCase(), login } : null;
}

const askTailscale = async () => (await promisify(execFile)('tailscale', ['status', '--json', '--peers=false'], { timeout: 5_000, windowsHide: true })).stdout;

/** Null while the setting is off, or while Tailscale does not answer. Then nobody gets in that way. */
export function createTailscale(isOn: () => boolean, ask = askTailscale, now = Date.now) {
  let known: { own: Tailscale; at: number } | null = null;
  return async (): Promise<Tailscale | null> => {
    if (!isOn()) return null;
    if (known && now() - known.at < FRESH_MS) return known.own;
    known = null;
    try {
      const own = readStatus(await ask());
      if (own) known = { own, at: now() };
      return own;
    } catch (error) {
      // Not the message, because it can hold the answer with your account in it.
      console.error(`Tailscale did not say who you are (${(error as Error).name}).`);
      return null;
    }
  };
}
