import { expect, test } from 'vitest';
import { saidBy } from './origin.ts';

test('what a program said is kept short, and a password in an address is left out', () => {
  const stderr = "one\ntwo\nremote: Invalid login\nfatal: Authentication failed for 'https://me:s3cret@example.com/shop.git/'\nhint: try again\n";
  expect(saidBy({ message: 'Command failed', stderr })).toBe("remote: Invalid login fatal: Authentication failed for 'https://example.com/shop.git/' hint: try again");
  expect(saidBy({ message: 'Command failed', killed: true, stderr: '' })).toBe('it took too long');
});
