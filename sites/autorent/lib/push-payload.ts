import {createCipheriv,createECDH,hkdfSync,randomBytes} from 'node:crypto';

export async function subscriptionKeys(p256dh:unknown, auth:unknown) {
  if (typeof p256dh!=='string'||typeof auth!=='string'
    || !/^B[A-Za-z0-9_-]{86}$/.test(p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(auth)) return null;
  const point = Buffer.from(p256dh,'base64url'), secret = Buffer.from(auth,'base64url');
  try {
    // Reject malformed public points at registration to avoid retaining an unsendable subscription.
    await crypto.subtle.importKey('raw',new Uint8Array(point),{name:'ECDH',namedCurve:'P-256'},false,[]);
    return {p256dh:point.toString('base64url'),auth:secret.toString('base64url')};
  } catch { return null; }
}

export function encryptPush(payload: string, p256dh: string, auth: string) {
  // RFC 8291 uses a fresh sender key and salt for every single-record message.
  const sender = createECDH('prime256v1'), receiver = Buffer.from(p256dh,'base64url');
  const senderKey = sender.generateKeys(), shared = sender.computeSecret(receiver);
  const salt = randomBytes(16);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'),receiver,senderKey]);
  const input = Buffer.from(hkdfSync('sha256',shared,Buffer.from(auth,'base64url'),info,32));
  const key = Buffer.from(hkdfSync('sha256',input,salt,'Content-Encoding: aes128gcm\0',16));
  const nonce = Buffer.from(hkdfSync('sha256',input,salt,'Content-Encoding: nonce\0',12));
  const cipher = createCipheriv('aes-128-gcm',key,nonce);
  const record = Buffer.concat([cipher.update(Buffer.from(payload+'\x02')),cipher.final(),cipher.getAuthTag()]);
  if (record.length>4010) throw new RangeError('Web Push payload is too large.');
  const header = Buffer.alloc(21);
  salt.copy(header);
  header.writeUInt32BE(4096,16);
  header[20]=senderKey.length;
  return new Uint8Array(Buffer.concat([header,senderKey,record]));
}
