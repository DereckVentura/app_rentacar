type GoogleClaims={iss:string; aud:string; exp:number; sub:string; email:string; email_verified:boolean; given_name?:string; family_name?:string};
let keys:{expires:number;data:(JsonWebKey&{kid:string})[]}|undefined;

export async function googleIdentity(token:unknown,audience:string) {
  if(typeof token!=='string'||token.length>8192||!audience)return null;
  const decode=(part:string)=>Uint8Array.from(atob(part.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  try{
    const parts=token.split('.');
    if(parts.length!==3)return null;
    const [header,payload,signature]=parts;
    const meta=JSON.parse(new TextDecoder().decode(decode(header)));
    if(meta.alg!=='RS256'||typeof meta.kid!=='string')return null;
    if(!keys||keys.expires<Date.now()||!keys.data.some(key=>key.kid===meta.kid)){
      const response=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(5000)});
      if(!response.ok)return null;
      const data=await response.json() as {keys:(JsonWebKey&{kid:string})[]};
      keys={data:data.keys,expires:Date.now()+300_000};
    }
    const jwk=keys.data.find(key=>key.kid===meta.kid);
    if(!jwk)return null;
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(signature),new TextEncoder().encode(header+'.'+payload)))return null;
    const claim=JSON.parse(new TextDecoder().decode(decode(payload))) as GoogleClaims;
    if(!['accounts.google.com','https://accounts.google.com'].includes(claim.iss)||claim.aud!==audience
      ||typeof claim.exp!=='number'||claim.exp<=Date.now()/1000||claim.email_verified!==true
      ||typeof claim.sub!=='string'||!claim.sub||typeof claim.email!=='string'||!claim.email.includes('@'))return null;
    return claim;
  }catch{return null;}
}
