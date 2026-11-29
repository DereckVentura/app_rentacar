import {firebaseConfig} from './ramo-firebase-config';
type Claims={sub:string;email:string;email_verified:boolean;name?:string;aud:string;iss:string;exp:number;iat:number;auth_time:number;firebase:{sign_in_provider:string}};
type PublicKey=JsonWebKey&{kid:string};
let cached:{keys:PublicKey[];at:number}|undefined;
const decode=(value:string)=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
export async function verifyGoogleToken(token:unknown,requestKeys:typeof fetch=fetch):Promise<Claims>{
 if(typeof token!=='string'||token.length>8192)throw Error('invalid_token');
 const parts=token.split('.');if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw Error('invalid_token');
 const header=JSON.parse(new TextDecoder().decode(decode(parts[0]))),c=JSON.parse(new TextDecoder().decode(decode(parts[1]))) as Claims,now=Date.now()/1000;
 if(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>128||c.aud!==firebaseConfig.projectId||c.iss!=='https://securetoken.google.com/'+firebaseConfig.projectId||typeof c.sub!=='string'||!c.sub||c.sub.length>128||![c.exp,c.iat,c.auth_time].every(Number.isFinite)||c.exp<=now||c.iat>now+60||c.auth_time>now+60||c.auth_time<now-600||c.email_verified!==true||typeof c.email!=='string'||c.email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(c.email)||c.firebase?.sign_in_provider!=='google.com')throw Error('invalid_claims');
 if(!cached||Date.now()-cached.at>900000||(!cached.keys.some(k=>k.kid===header.kid)&&Date.now()-cached.at>30000)){
  const r=await requestKeys('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',{redirect:'manual',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('keys_unavailable');const data=await r.json() as {keys:PublicKey[]};if(!Array.isArray(data.keys))throw Error('keys_unavailable');cached={keys:data.keys,at:Date.now()};
 }
 const jwk=cached.keys.find(k=>k.kid===header.kid&&k.kty==='RSA');if(!jwk)throw Error('unknown_key');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1])))throw Error('invalid_signature');
 return c;
}
