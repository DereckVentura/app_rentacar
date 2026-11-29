import { createECDH, hkdfSync } from 'node:crypto';
import { encryptPush } from './push-payload';

const pushSubject='https://autorent-molina.lovosdavid.chatgpt.site/';
export function webPushConfig(env:Cloudflare.Env){
 const {AUTORENT_VAPID_PUBLIC:publicKey,AUTORENT_VAPID_PRIVATE:privateKey,AUTORENT_VAPID_SUBJECT:subject}=env;
 if(publicKey||privateKey||subject){
  if(!publicKey||!privateKey||!subject)return null;
  try{return {publicKey,key:JSON.parse(privateKey) as JsonWebKey,subject};}catch{return null;}
 }
 if(!env.AUTH_SECRET)return null;
 // Separate this key from the session key and keep it stable across Worker instances.
 for(let attempt=0;attempt<4;attempt++){
  const bytes=new Uint8Array(hkdfSync('sha256',env.AUTH_SECRET,'AutoRent Sites','web-push-v1:'+attempt,32));
  const curve=createECDH('prime256v1');
  try{curve.setPrivateKey(bytes);}catch{continue;}
  const point=curve.getPublicKey();
  return {publicKey:encode(point),subject:pushSubject,key:{
   kty:'EC',crv:'P-256',d:encode(bytes),x:encode(point.subarray(1,33)),y:encode(point.subarray(33,65)),ext:true,
  }};
 }
 return null;
}

export function pushEndpoint(input:unknown){
 if(typeof input!=='string'||input.length>2048)return null;
 try{
  const url=new URL(input);
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)return null;
  const host=url.hostname;
  return host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'
   ||host.endsWith('.notify.windows.com')||host==='web.push.apple.com'||host.endsWith('.web.push.apple.com')?url:null;
 }catch{return null;}
}

function encode(value:string|Uint8Array){
 const bytes=typeof value==='string'?new TextEncoder().encode(value):value;
 return btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}

export async function sendPendingPush(db:D1Database,env:Cloudflare.Env){
 const config=webPushConfig(env);
 if(!config)return;
 const rows=await db.prepare(`SELECT s.endpoint,s.user_id,s.p256dh,s.auth_secret,MAX(n.id) AS latest FROM web_push_subscriptions s
 JOIN users u ON u.id=s.user_id JOIN reservation_notifications n ON n.user_id=s.user_id
 AND n.id>s.last_notice_id AND n.read_at IS NULL AND datetime(n.created_at)>=datetime('now','-24 hours')
 WHERE COALESCE(json_extract(u.notification_preferences,'$.'||n.tipo),1)<>0
 GROUP BY s.endpoint,s.user_id ORDER BY MAX(n.id) LIMIT 15`).all<{endpoint:string;latest:number;user_id:number;p256dh:string|null;auth_secret:string|null}>();
 if(!rows.results.length)return;
 const key=await crypto.subtle.importKey('jwk',config.key,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 await Promise.all(rows.results.map(async row=>{
  const endpoint=pushEndpoint(row.endpoint);
  if(!endpoint)return;
  const data=encode('{"typ":"JWT","alg":"ES256"}')+'.'+encode(JSON.stringify({
   aud:endpoint.origin,exp:Math.floor(Date.now()/1000)+3600,sub:config.subject,
  }));
  try{
   const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(data)));
   const encrypted=row.p256dh&&row.auth_secret?encryptPush(JSON.stringify({url:'/?avisos=1'}),row.p256dh,row.auth_secret):undefined;
   const response=await fetch(endpoint,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(4000),body:encrypted,headers:{
    Authorization:`vapid t=${data}.${encode(signature)}, k=${config.publicKey}`,TTL:'3600',Topic:'autorent',Urgency:'high',
    ...(encrypted?{'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream'}:{}),
   }});
   if(response.status===404||response.status===410)await db.prepare('DELETE FROM web_push_subscriptions WHERE endpoint=? AND user_id=?').bind(row.endpoint,row.user_id).run();
   else if(response.ok)await db.prepare('UPDATE web_push_subscriptions SET last_notice_id=MAX(last_notice_id,?) WHERE endpoint=? AND user_id=?').bind(row.latest,row.endpoint,row.user_id).run();
   else console.warn('AutoRent Web Push rejected:',response.status,endpoint.hostname);
  }catch{ console.warn('AutoRent Web Push delivery failed:',endpoint.hostname); }
 }));
}
