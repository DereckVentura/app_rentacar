type FirebaseConfig={apiKey:string;appId:string;messagingSenderId:string;projectId:string};
type ServiceAccount={project_id:string;client_email:string;private_key:string;private_key_id?:string};
const tokenUrl='https://oauth2.googleapis.com/token';
const scope='https://www.googleapis.com/auth/firebase.messaging';
let cachedToken:{identity:string;token:string;until:number}|undefined;

export function firebaseConfig(env:Cloudflare.Env,platform='android'):FirebaseConfig|null{
 const options=platform==='ios'?env.AUTORENT_FIREBASE_IOS_CONFIG:platform==='android'?env.AUTORENT_FIREBASE_CONFIG:null;
 if(!options||!env.AUTORENT_FCM_CREDENTIALS)return null;
 try{
  const {apiKey,appId,messagingSenderId,projectId}=JSON.parse(options);
  if([apiKey,appId,messagingSenderId,projectId].some(value=>typeof value!=='string'||!value))return null;
  if(!appId.includes(':'+platform+':'))return null;
  const account=JSON.parse(env.AUTORENT_FCM_CREDENTIALS) as ServiceAccount;
  if(account.project_id!==projectId||!account.client_email||!account.private_key)return null;
  return {apiKey,appId,messagingSenderId,projectId};
 }catch{return null;}
}

export const isRegistrationToken=(value:unknown):value is string=>
 typeof value==='string'&&/^[A-Za-z0-9:_-]{40,2048}$/.test(value);

function base64url(bytes:Uint8Array){
 return btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}

async function accessToken(account:ServiceAccount){
 const identity=account.client_email+':'+(account.private_key_id??'');
 const now=Math.floor(Date.now()/1000);
 if(cachedToken?.identity===identity&&cachedToken.until>now+60)return cachedToken.token;
 const der=account.private_key.replace(/-----[^-]+-----|\s/g,'');
 const bytes=Uint8Array.from(atob(der),char=>char.charCodeAt(0));
 const key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const encoder=new TextEncoder();
 const encode=(value:object)=>base64url(encoder.encode(JSON.stringify(value)));
 const data=encode({alg:'RS256',typ:'JWT',kid:account.private_key_id})+'.'+encode({
  iss:account.client_email,scope,aud:tokenUrl,iat:now,exp:now+3600,
 });
 const proof=base64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(data))));
 const response=await fetch(tokenUrl,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(5000),body:new URLSearchParams({
  grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:data+'.'+proof,
 })});
 if(!response.ok)throw new Error('FCM authorization failed');
 const {access_token:token,expires_in:ttl}=await response.json() as {access_token:string;expires_in:number};
 if(typeof token!=='string'||!token||!Number.isFinite(ttl)||ttl<=0)throw new Error('Invalid FCM authorization response');
 cachedToken={identity,token,until:now+Math.min(ttl,3600)};
 return token;
}

export async function sendNativePush(db:D1Database,env:Cloudflare.Env){
 const config=firebaseConfig(env)??firebaseConfig(env,'ios');
 if(!config)return;
 const rows=await db.prepare(`SELECT s.token,s.user_id,MAX(n.id) AS latest FROM android_push_subscriptions s
 JOIN users u ON u.id=s.user_id JOIN reservation_notifications n ON n.user_id=s.user_id
 AND n.id>s.last_notice_id AND n.read_at IS NULL AND datetime(n.created_at)>=datetime('now','-24 hours')
 WHERE COALESCE(json_extract(u.notification_preferences,'$.'||n.tipo),1)<>0
 GROUP BY s.token ORDER BY MAX(n.id) LIMIT 15`).all<{token:string;user_id:number;latest:number}>();
 if(!rows.results.length)return;
 let access:string;
 try{access=await accessToken(JSON.parse(env.AUTORENT_FCM_CREDENTIALS!) as ServiceAccount);}
 catch{console.warn('AutoRent Firebase push authorization failed');return;}
 const url='https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(config.projectId)+'/messages:send';
 await Promise.all(rows.results.map(async row=>{
  try{
   const response=await fetch(url,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(4000),headers:{
    Authorization:'Bearer '+access,'Content-Type':'application/json',
   },body:JSON.stringify({message:{
    token:row.token,notification:{title:'AutoRent',body:'Tienes novedades en el centro de avisos.'},
    data:{screen:'notifications'},
    android:{priority:'high',ttl:'3600s',notification:{tag:'autorent',sound:'default'}},
    apns:{headers:{'apns-push-type':'alert','apns-priority':'10','apns-collapse-id':'autorent',
     'apns-expiration':String(Math.floor(Date.now()/1000)+3600)},payload:{aps:{sound:'default'}}},
   }})});
   if(response.ok)await db.prepare('UPDATE android_push_subscriptions SET last_notice_id=MAX(last_notice_id,?) WHERE token=? AND user_id=?').bind(row.latest,row.token,row.user_id).run();
   else if(response.status===404){
    const data=await response.json().catch(()=>null) as {error?:{details?:{errorCode?:string}[]}}|null;
    if(data?.error?.details?.some(detail=>detail.errorCode==='UNREGISTERED'))await db.prepare('DELETE FROM android_push_subscriptions WHERE token=? AND user_id=?').bind(row.token,row.user_id).run();
   }
   else console.warn('AutoRent Firebase push rejected:',response.status);
  }catch{ console.warn('AutoRent Firebase push delivery failed'); }
 }));
}
