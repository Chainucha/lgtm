import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';

/** The address and keys that a browser gives when you allow notifications. */
export type Device = { endpoint: string; p256dh: string; auth: string };
/** lgtm's own keys, which show the push service that each message comes from the same sender. */
export type SenderKeys = { publicKey: string; privateKey: string };

const RECORD = 4096;
const TOKEN_FOR_S = 12 * 3600;
const base64 = (text: string) => Buffer.from(text, 'base64url');

export function newSenderKeys(): SenderKeys {
  const pair = createECDH('prime256v1');
  pair.generateKeys();
  return { publicKey: pair.getPublicKey('base64url'), privateKey: pair.getPrivateKey('base64url') };
}

/** Encrypts a message so that only that browser can read it, as RFC 8291 describes. The last two arguments are for its test. */
export function encrypt(text: string, { p256dh, auth }: Pick<Device, 'p256dh' | 'auth'>, salt = randomBytes(16), once = newSenderKeys().privateKey): Buffer {
  const pair = createECDH('prime256v1');
  pair.setPrivateKey(base64(once));
  const own = pair.getPublicKey();
  const theirs = base64(p256dh);
  const derive = (key: Buffer, from: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync('sha256', key, from, info, length));
  const shared = derive(pair.computeSecret(theirs), base64(auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, own]), 32);
  const cipher = createCipheriv('aes-128-gcm', derive(shared, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), derive(shared, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const size = Buffer.alloc(5);
  size.writeUInt32BE(RECORD);
  size.writeUInt8(own.length, 4);
  // The byte 2 marks the last record.
  return Buffer.concat([salt, size, own, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

/** Signs who sends, as RFC 8292 describes. */
export function senderHeader(endpoint: string, { publicKey, privateKey }: SenderKeys, contact: string, now: number): string {
  const point = base64(publicKey);
  const key = createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: privateKey, x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') },
  });
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + TOKEN_FOR_S, sub: contact })}`;
  return `vapid t=${text}.${sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${publicKey}`;
}
