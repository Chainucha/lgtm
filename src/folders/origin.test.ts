import { expect, test } from 'vitest';
import { placeOf, saidBy } from './origin.ts';

test('one place has an address for https and one for ssh, and another repository is another place', () => {
  const places = ['https://github.com/me/shop', 'https://me:s3cret@github.com/Me/shop.git', 'git@github.com:me/shop.git', 'ssh://git@github.com/me/shop.git', 'ssh://git@ssh.github.com:443/me/shop.git'].map(placeOf);
  expect(new Set(places)).toEqual(new Set(['github.com/me/shop']));
  expect(placeOf('git@github.com:me/other.git')).not.toBe(places[0]);
  expect(placeOf('C:/git/shop.git')).not.toBe(placeOf('C:/git/other.git'));
});

test('what a program said is kept short, and a password in an address is left out', () => {
  const stderr = "one\ntwo\nremote: Invalid login\nfatal: Authentication failed for 'https://me:s3cret@example.com/shop.git/'\nhint: try again\n";
  expect(saidBy({ message: 'Command failed', stderr })).toBe("remote: Invalid login fatal: Authentication failed for 'https://example.com/shop.git/' hint: try again");
  expect(saidBy({ message: 'Command failed', killed: true, stderr: '' })).toBe('it took too long');
});
