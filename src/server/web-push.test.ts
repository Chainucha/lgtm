import { createPublicKey, verify } from 'node:crypto';
import { expect, test } from 'vitest';
import { encrypt, newSenderKeys, senderHeader } from './web-push.ts';

test('a message is encrypted exactly as in the example of RFC 8291', () => {
  const device = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const sent = encrypt('When I grow up, I want to be a watermelon', device, Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'), 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
  expect(sent.toString('base64url')).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  );
});

test('the sender signs for one push service and a limited time', () => {
  const keys = newSenderKeys();
  const header = senderHeader('https://web.push.apple.com/abc', keys, 'https://lgtm.invalid', 1_000_000);
  const [, head, body, signature] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/.exec(header)!;
  expect(JSON.parse(Buffer.from(body!, 'base64url').toString())).toEqual({ aud: 'https://web.push.apple.com', exp: 1_000 + 12 * 3600, sub: 'https://lgtm.invalid' });
  const point = Buffer.from(keys.publicKey, 'base64url');
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
  expect(verify('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url'))).toBe(true);
});
