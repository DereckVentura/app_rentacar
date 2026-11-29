import assert from 'node:assert/strict';
import {createDecipheriv,createECDH,hkdfSync,randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {encryptPush,subscriptionKeys} from './push-payload';

test('un cliente Web Push descifra el mensaje aes128gcm y las claves falsas se rechazan',async()=>{
 const receiver=createECDH('prime256v1'), point=receiver.generateKeys(), auth=randomBytes(16);
 const keys=await subscriptionKeys(point.toString('base64url'),auth.toString('base64url'));
 assert.ok(keys);
 assert.equal(await subscriptionKeys('B'+'A'.repeat(86),keys.auth),null);
 const message='{"url":"/?avisos=1"}';
 const data=Buffer.from(encryptPush(message,keys.p256dh,keys.auth));
 const salt=data.subarray(0,16), length=data[20], sender=data.subarray(21,21+length);
 assert.equal(data.readUInt32BE(16),4096);
 assert.equal(length,65);
 const input=Buffer.from(hkdfSync('sha256',receiver.computeSecret(sender),auth,Buffer.concat([Buffer.from('WebPush: info\0'),point,sender]),32));
 const key=Buffer.from(hkdfSync('sha256',input,salt,'Content-Encoding: aes128gcm\0',16));
 const iv=Buffer.from(hkdfSync('sha256',input,salt,'Content-Encoding: nonce\0',12));
 const decipher=createDecipheriv('aes-128-gcm',key,iv);
 decipher.setAuthTag(data.subarray(-16));
 assert.equal(Buffer.concat([decipher.update(data.subarray(21+length,-16)),decipher.final()]).toString(),message+'\x02');
});
