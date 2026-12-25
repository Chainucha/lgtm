import { expect, test, vi } from 'vitest';
import { createTailscale } from './tailscale.ts';

const answer = (login = 'me@example.com') => JSON.stringify({ Self: { DNSName: 'Desk.tail1234.ts.net.', UserID: 7 }, User: { 7: { LoginName: login }, 8: { LoginName: 'friend@example.com' } } });
const own = { host: 'desk.tail1234.ts.net', login: 'me@example.com' };

test('Tailscale says the name of this computer and whose it is, and is asked again after a minute', async () => {
  let time = 0;
  const ask = vi.fn(async () => answer());
  const tailscale = createTailscale(() => true, ask, () => time);
  expect(await tailscale()).toEqual(own);
  time = 59_000;
  await tailscale();
  expect(ask).toHaveBeenCalledTimes(1);
  time = 61_000;
  ask.mockResolvedValue(answer('new@example.com'));
  expect(await tailscale()).toEqual({ ...own, login: 'new@example.com' });
});

test('Tailscale is not asked while the setting is off', async () => {
  const ask = vi.fn(async () => answer());
  expect(await createTailscale(() => false, ask)()).toBeNull();
  expect(ask).not.toHaveBeenCalled();
});

test('nobody is known while Tailscale is closed or answers something else, and the log keeps the answer out', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const answers = [async () => { throw new Error('me@example.com'); }, async () => 'me@example.com', async () => '{}'];
  for (const ask of answers) expect(await createTailscale(() => true, ask)()).toBeNull();
  expect(log).toHaveBeenCalledTimes(3);
  expect(log.mock.calls.flat().join()).not.toContain('me@example.com');
  log.mockRestore();
});
