import { env } from 'cloudflare:workers';
import { googleIdentity } from '../../../../lib/account-v3';
import { normalizedPhone } from '../../../../lib/phone';
import { reservationFeedback } from '../../../../lib/reservation-feedback';
import { vehicleCanBeBooked } from '../../../../lib/vehicle-booking';
import { verifyGoogleToken } from '../../../../lib/firebase-google';
import { jpegDimensions, normalizedPhotoDimensions } from '../../../../lib/photo-format';
import { pushEndpoint, webPushConfig } from '../../../../lib/web-push';
import { subscriptionKeys } from '../../../../lib/push-payload';
import { firebaseConfig, isRegistrationToken } from '../../../../lib/firebase-push';
import { travelDestination, travelSummary } from '../../../../lib/chat-travel';
import { vehicleReferences } from '../../../../lib/vehicle-specs';
import bcrypt from 'bcryptjs';
import { driverDocumentRoute, DocumentError, documentView } from '../../../../lib/driver-document-service';
import { activeReservationSql, awaitingReviewSql, changeableReservationSql, changeReservationSql, createReservationSql, deadlineSql, expirationMessage, receiptOnTimeSql, reservationMinutes, validateReservationSql, validationDeadline } from '../../../../lib/pending-reservations';
import { chatKnowledge, knowledgePrefix } from '../../../../lib/chat-knowledge';
import { expireReservations } from '../../../../lib/reservation-lifecycle';
import { editVehicle, FleetError, saveCatalogRow } from '../../../../lib/fleet-admin';
import { mileageIncreaseMessage, mileageMessage, parseMileage } from '../../../../lib/mileage';
import { bookingInstant, reservedMessage } from '../../../../lib/availability';
import { fleet, locations, documents, business } from '../../../../lib/fleet';

export const dynamic = 'force-dynamic';
type J = Record<string, any>;
class Fault extends Error { constructor(public status:number, message:string, public code='VALIDATION_ERROR'){super(message);} }
const version='autorent-2026-11-10-v2';
const enc=new TextEncoder();
function db(){if(!env.DB)throw new Fault(503,'La base de datos no está disponible.');return env.DB;}
const money=(c:number)=>(c/100).toFixed(2);
const publicUser=(u:J)=>({id:u.id,email:u.email,nombres:u.nombres,apellidos:u.apellidos,telefono:u.telefono,rol:u.rol,
 foto:u.profile_photo_key?'/api/v1/account/photo?v='+u.profile_photo_key.split('/').at(-1):null,avisos:JSON.parse(u.notification_preferences||'{}')});
async function sha(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)))).map(b=>b.toString(16).padStart(2,'0')).join('');}
function b64(value:string|Uint8Array){return btoa(typeof value==='string'?value:String.fromCharCode(...value)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');}
async function key(){if(!env.AUTH_SECRET)throw new Fault(503,'Falta configurar la firma de sesiones.');return crypto.subtle.importKey('raw',enc.encode(env.AUTH_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function sign(id:number,seconds:number){const record=await db().prepare('SELECT token_version FROM users WHERE id=?').bind(id).first<{token_version:number}>();const p=b64(JSON.stringify({alg:'HS256',typ:'JWT'}))+'.'+b64(JSON.stringify({sub:String(id),ver:record?.token_version||0,exp:Math.floor(Date.now()/1000)+seconds,iss:'autorent-sites'}));return p+'.'+b64(new Uint8Array(await crypto.subtle.sign('HMAC',await key(),enc.encode(p))));}
const sessionCookie = (token: string, maxAge?: number) => `autorent_session=${token}; Path=/api/v1; HttpOnly; Secure; SameSite=Strict${maxAge !== undefined ? `; Max-Age=${maxAge}` : ''}`;
async function user(req:Request,admin=false){
 try{
  const bearer=req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  const cookie=req.headers.get('Cookie')?.match(/(?:^|;\s*)autorent_session=([^;]+)/)?.[1];
  if(!bearer&&cookie&&!['GET','HEAD'].includes(req.method)&&req.headers.get('Origin')!==new URL(req.url).origin)throw 0;
  const [h,p,s]=(bearer||cookie||'').split('.');
  if(!h||!p||!s)throw 0;const head=JSON.parse(atob(h.replace(/-/g,'+').replace(/_/g,'/')));if(head.alg!=='HS256')throw 0;
  const bytes=Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  if(!await crypto.subtle.verify('HMAC',await key(),bytes,enc.encode(h+'.'+p)))throw 0;
  const claims=JSON.parse(atob(p.replace(/-/g,'+').replace(/_/g,'/')));if(claims.exp<Date.now()/1000||claims.iss!=='autorent-sites')throw 0;
  const u=await db().prepare('SELECT * FROM users WHERE id=?').bind(Number(claims.sub)).first<J>();if(!u||u.email.endsWith('@autorent.demo')||(claims.ver??0)!==(u.token_version||0))throw 0;
  if(admin&&u.rol!=='administrador')throw new Fault(403,'Esta acción requiere administración.','FORBIDDEN');return u;
 }catch(e){if(e instanceof Fault)throw e;throw new Fault(401,'Inicia sesión nuevamente.','INVALID_TOKEN');}
}
async function bootstrap(){
 const seeds=[...fleet.map(v=>db().prepare('INSERT OR IGNORE INTO vehicles(id,data) VALUES(?,?)').bind(v.id,JSON.stringify(v))),...locations.map(l=>db().prepare('INSERT OR IGNORE INTO locations(id,data) VALUES(?,?)').bind(l.id,JSON.stringify(l))),db().prepare('INSERT OR IGNORE INTO settings(key,data) VALUES(?,?)').bind('business',JSON.stringify(business))];
 await db().batch(seeds);
 if(env.ADMIN_BOOTSTRAP_EMAIL&&env.ADMIN_BOOTSTRAP_PASSWORD_HASH){
  const marker='admin-owner-2026-11-10';
  if(!await db().prepare('SELECT key FROM settings WHERE key=?').bind(marker).first())await db().batch([
   db().prepare("INSERT INTO users(email,password_hash,nombres,apellidos,rol,private_admin,token_version) SELECT ?,?,'Administración','AutoRent','administrador',1,1 WHERE NOT EXISTS(SELECT 1 FROM settings WHERE key=?) ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash,rol='administrador',private_admin=1,token_version=users.token_version+1").bind(env.ADMIN_BOOTSTRAP_EMAIL.toLowerCase(),env.ADMIN_BOOTSTRAP_PASSWORD_HASH,marker),
   db().prepare('INSERT OR IGNORE INTO settings(key,data) VALUES(?,?)').bind(marker,new Date().toISOString()),
  ]);
 }

 // Apply the owner's confirmed fleet once; preserve later administration edits.
 const marker='fleet-owner-2026-11-10';
 if(!await db().prepare('SELECT key FROM settings WHERE key=?').bind(marker).first()){
  await db().batch([
   ...fleet.map(v=>db().prepare("UPDATE vehicles SET data=json_set(data,'$.precio_dia',?,'$.placa',?,'$.descripcion',?,'$.reservable',json(CASE WHEN json_extract(data,'$.publicado')=1 AND json_extract(data,'$.estado_operativo')='disponible' THEN 'true' ELSE 'false' END)) WHERE id=? AND NOT EXISTS(SELECT 1 FROM settings WHERE key=?)").bind(v.precio_dia,v.placa,v.descripcion,v.id,marker)),
   ...locations.map(l=>db().prepare("UPDATE locations SET data=json_set(data,'$.direccion',?) WHERE id=? AND data LIKE '%demostraci%' AND NOT EXISTS(SELECT 1 FROM settings WHERE key=?)").bind(l.direccion,l.id,marker)),
   db().prepare("UPDATE settings SET data=? WHERE key='business' AND NOT EXISTS(SELECT 1 FROM settings WHERE key=?) AND (data LIKE '%académi%' OR data LIKE '%P-DEMO%')").bind(JSON.stringify(business),marker),
   db().prepare('INSERT OR IGNORE INTO settings(key,data) VALUES(?,?)').bind(marker,new Date().toISOString()),
  ]);
 }

}
function vehicleView(v:J, locations:J[]):J{
 const ubicacion=locations.find(l=>l.id===v.ubicacion_actual_id)||null;
 return {...v,categoria_id:v.categoria.id,ubicacion,reservable:vehicleCanBeBooked(v,ubicacion)};
}
async function cars(){const r=await db().prepare('SELECT data FROM vehicles ORDER BY id').all<{data:string}>();const ls=await places();return r.results.map(r=>vehicleView(JSON.parse(r.data),ls));}
async function catalogs() {
 const vehicles=(await cars()).filter(v=>!v.eliminado);
 const distinct=(values:J[])=>Array.from(new Map(values.map(value=>[value.id,value])).values());
 return {categorias:distinct([{id:1,nombre:'SUV'},...vehicles.map(v=>v.categoria)]),marcas:distinct(vehicles.map(v=>v.marca)),modelos:distinct(vehicles.map(v=>({...v.modelo,marca_id:v.marca.id})))};
}
async function places(){const r=await db().prepare('SELECT data FROM locations ORDER BY id').all<{data:string}>();return r.results.map(r=>JSON.parse(r.data));}
async function vehicle(id:number){const r=await db().prepare('SELECT data FROM vehicles WHERE id=?').bind(id).first<{data:string}>();if(!r)throw new Fault(404,'Vehículo no encontrado.');return vehicleView(JSON.parse(r.data),await places());}
function consent(b:J){if(b?.version!==version||b.privacidad!==true||b.terminos!==true)throw new Fault(400,'Lee y acepta los dos documentos vigentes.','CONSENT_REQUIRED');return JSON.stringify({...b,at:new Date().toISOString()});}
function text(v:unknown,max:number,label:string){if(typeof v!=='string'||!v.trim()||v.trim().length>max||/[\x00-\x1f]/.test(v))throw new Fault(400,`Revisa ${label}.`);return v.trim();}
function password(v:unknown){if(typeof v!=='string'||Array.from(v).length<8||enc.encode(v).length>72||/\p{Cs}/u.test(v))throw new Fault(400,'La contraseña debe tener al menos 8 caracteres y no superar 72 bytes.');return v;}
function pagination(rows:J[],url:URL){const page=Math.max(1,Number(url.searchParams.get('page'))||1),limit=Math.min(100,Math.max(1,Number(url.searchParams.get('limit'))||20));return {rows:rows.slice((page-1)*limit,page*limit),pagination:{total:rows.length,totalPages:Math.max(1,Math.ceil(rows.length/limit)),page,limit}};}
async function limited(req:Request,_email:string,scope='auth'){const bucket=Math.floor(Date.now()/900000),k=await sha((req.headers.get('cf-connecting-ip')||'local')+':'+bucket+(scope==='auth'?'':':'+scope));const res=await db().prepare('INSERT INTO login_attempts(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(k,Date.now()+900000).first<{count:number}>();if((res?.count||0)>40)throw new Fault(429,'Demasiados intentos. Espera 15 minutos.');}
async function quote(b:J, excludedReservation=0){
 const v=await vehicle(Number(b.vehiculo_id));if(!v.reservable)throw new Fault(409,'Esta unidad no está habilitada para reservar.');
 const start=new Date(bookingInstant(b.inicio)),end=new Date(bookingInstant(b.fin));if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||start.getTime()<=Date.now()||end<=start||end.getTime()-start.getTime()>90*86400000)throw new Fault(400,'Selecciona fechas futuras, ordenadas y un máximo de 90 días.');
 const locs=await places();for(const id of [b.entrega_id,b.devolucion_id])if(!locs.some(l=>l.id===Number(id)&&l.activo&&!l.eliminado))throw new Fault(400,'Selecciona dos puntos activos.');
 const conflict=await db().prepare(`SELECT id FROM reservations WHERE vehicle_id=? AND id<>? AND ${activeReservationSql} AND julianday(inicio)<julianday(?) AND julianday(fin)>julianday(?) LIMIT 1`).bind(v.id,excludedReservation,end.toISOString(),start.toISOString()).first();if(conflict)throw new Fault(409,reservedMessage,'UNAVAILABLE');
 const days=Math.ceil((end.getTime()-start.getTime())/86400000),price=Math.round(Number(v.precio_dia)*100);if(!Number.isSafeInteger(price)||price<=0)throw new Fault(409,'Tarifa pendiente de confirmar.');
 return {v,start:start.toISOString(),end:end.toISOString(),days,price,total:days*price};
}
async function reservation(r:J){
 const doc=r.document_id?await db().prepare('SELECT * FROM driver_documents WHERE id=?').bind(r.document_id).first<J>():null;
 const v=await vehicle(r.vehicle_id),ls=await places(),u=await db().prepare('SELECT nombres,apellidos FROM users WHERE id=?').bind(r.user_id).first<J>();
 const due=r.confirmed_at&&r.deposit_due_at;
 const submitted=Date.parse(r.receipt_submitted_at);
 const validReceipt=Boolean(r.receipt_key)&&Number.isFinite(submitted)&&
  (!r.confirmed_at||submitted>=Date.parse(r.confirmed_at))&&(!r.deposit_due_at||submitted<=Date.parse(r.deposit_due_at));
 return {...r,review_note:r.review_note||(r.estado==='vencida'?expirationMessage:null),
  vence_en:r.estado==='confirmada'&&due?due:null,servidor_utc:new Date().toISOString(),comprobante_vigente:validReceipt,
  documento:doc?documentView(doc):null,vehiculo_id:r.vehicle_id,vehiculo_nombre:v.marca.nombre+' '+v.modelo.nombre,
  color:v.ficha.color,inicio_utc:r.inicio,fin_utc:r.fin,total:money(r.total),precio_dia_aplicado:money(r.price),
  unidades_cobradas:r.days,telefono:r.contact_phone,cliente_nombre:`${u?.nombres||''} ${u?.apellidos||''}`.trim(),
  entrega_nombre:ls.find(l=>l.id===r.pickup)?.nombre,devolucion_nombre:ls.find(l=>l.id===r.dropoff)?.nombre,
  km_salida:r.km_out,km_regreso:r.km_in,kilometraje_actual:v?.kilometraje??null};
}
async function owned(req:Request,id:number){const u=await user(req),r=await db().prepare('SELECT * FROM reservations WHERE id=?').bind(id).first<J>();if(!r)throw new Fault(404,'Reserva no encontrada.');if(u.rol!=='administrador'&&u.id!==r.user_id)throw new Fault(403,'Esta reserva pertenece a otra cuenta.');return {u,r};}
async function execute(req:Request){
 const url=new URL(req.url),path=url.pathname.replace(/^\/api\/v1/,'').replace(/\/$/,'')||'/',method=req.method;
 if(method==='OPTIONS')return {};
 await bootstrap();
 await expireReservations(db());
 if(path==='/driver-documents'&&method==='POST'||/^\/driver-documents\/[a-f0-9-]+\/image$/.test(path))return driverDocumentRoute(req,path,db(),await user(req));
 if(path==='/account/photo'&&['GET','PUT'].includes(method)){
  const u=await user(req),bucket=env.BUCKET;
  if(!bucket)throw new Fault(503,'Las fotos no están disponibles.');
  if(method==='GET'){
   const object=u.profile_photo_key&&await bucket.get(u.profile_photo_key);
   if(!object)throw new Fault(404,'Todavía no tienes foto.');
   return new Response(object.body,{headers:{'Content-Type':object.httpMetadata?.contentType??'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  const length=Number(req.headers.get('Content-Length'));
  if(length>1_000_000)throw new Fault(413,'La foto debe pesar menos de 1 MB.');
  const reader=req.body?.getReader();
  if(!reader)throw new Fault(400,'Adjunta una foto.');
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1_000_000){await reader.cancel();throw new Fault(413,'La foto debe pesar menos de 1 MB.');}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const dims=normalizedPhotoDimensions(bytes);
  if(dims?.width!==512||dims.height!==512)throw new Fault(400,'Recorta la foto a un cuadrado.');
  const objectKey=`private/profiles/${u.id}/${crypto.randomUUID()}`;
  await bucket.put(objectKey,bytes,{httpMetadata:{contentType:bytes[0]===137?'image/png':'image/jpeg'}});
  try{
   const record=await db().prepare('UPDATE users SET profile_photo_key=? WHERE id=? AND profile_photo_key IS ? RETURNING *').bind(objectKey,u.id,u.profile_photo_key).first<J>();
   if(!record)throw new Fault(409,'La foto cambió. Actualiza la pantalla.');
   if(u.profile_photo_key)await bucket.delete(u.profile_photo_key).catch(()=>{});
   return {user:publicUser(record)};
  }catch(e){await bucket.delete(objectKey).catch(()=>{});throw e;}
 }
 if(/^\/reservations\/\d+\/receipt$/.test(path)&&['GET','PUT'].includes(method)){
  const {u,r}=await owned(req,Number(path.split('/')[2])),bucket=env.BUCKET;
  if(!bucket)throw new Fault(503,'El almacenamiento de comprobantes no está disponible.');
  if(method==='GET'){
   const object=r.receipt_key&&await bucket.get(r.receipt_key);
   if(!object)throw new Fault(404,'Todavía no hay comprobante.');
   return new Response(object.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(u.id!==r.user_id)throw new Fault(403,'El titular de la reserva debe adjuntar el comprobante.');
  if(r.estado!=='confirmada')throw new Fault(409,'El comprobante se adjunta cuando la reserva está confirmada.');
  const length=Number(req.headers.get('Content-Length'));
  if(length>2_000_000)throw new Fault(413,'El comprobante debe pesar menos de 2 MB.');
  const reader=req.body?.getReader();if(!reader)throw new Fault(400,'Adjunta un comprobante.');
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2_000_000){await reader.cancel();throw new Fault(413,'El comprobante debe pesar menos de 2 MB.');}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  if(!jpegDimensions(bytes))throw new Fault(400,'Adjunta una imagen JPG.');
  const objectKey=`private/receipts/${u.id}/${r.id}/${crypto.randomUUID()}`,now=new Date().toISOString();
  await bucket.put(objectKey,bytes,{httpMetadata:{contentType:'image/jpeg'}});
  try{
   const [updated]=await db().batch([
    db().prepare(`UPDATE reservations SET receipt_key=?,receipt_type='image/jpeg',receipt_submitted_at=?
     WHERE id=? AND user_id=? AND receipt_key IS ? AND confirmed_at IS ? AND estado='confirmada'
     AND (deposit_due_at IS NULL OR julianday(deposit_due_at)>julianday('now')) RETURNING id`).bind(objectKey,now,r.id,u.id,r.receipt_key,r.confirmed_at),
    db().prepare(`INSERT OR IGNORE INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
     SELECT 'receipt:'||?||':'||id,id,?,'Se adjuntó un comprobante.',?,'deposito' FROM users
     WHERE rol='administrador' AND EXISTS(SELECT 1 FROM reservations WHERE id=? AND receipt_key=?)`).bind(objectKey,r.codigo,now,r.id,objectKey),
    db().prepare(`INSERT OR IGNORE INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
     SELECT 'receipt-owner:'||?,user_id,codigo,'Comprobante adjuntado correctamente. Administración revisará tu depósito.',?,'deposito'
     FROM reservations WHERE id=? AND receipt_key=?`).bind(objectKey,now,r.id,objectKey),
   ]);
   if(!updated.results.length)throw new Fault(409,'El plazo o la reserva cambió.');
   if(r.receipt_key)await bucket.delete(r.receipt_key).catch(()=>{});
   return {ok:true,receipt_submitted_at:now};
  }catch(e){await bucket.delete(objectKey).catch(()=>{});throw e;}
 }
 if(/^\/fleet-images\/[a-f0-9-]+$/.test(path)&&['GET','HEAD'].includes(method)){
  const object=await env.BUCKET?.get('fleet/'+path.split('/')[2]);
  if(!object)throw new Fault(404,'Foto no encontrada.');
  return new Response(method==='HEAD'?null:object.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'public,max-age=86400','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'*'}});
 }
 if(/^\/fleet-photos\/[a-f0-9-]{36}$/.test(path)&&['GET','HEAD'].includes(method)){
  const object=await env.BUCKET?.get(`public/fleet/${path.split('/').pop()}`);
  if(!object)throw new Fault(404,'Foto no encontrada.');
  return new Response(method==='HEAD'?null:object.body,{headers:{'Content-Type':object.httpMetadata?.contentType||'image/jpeg','Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'}});
 }
 if(path==='/admin/fleet-photos'&&method==='POST'){
  await user(req,true);
  if(!env.BUCKET)throw new Fault(503,'Almacenamiento no disponible.');
  if(!req.body||Number(req.headers.get('Content-Length')||0)>2_000_000)throw new Fault(413,'La foto debe pesar menos de 2 MB.');
  const reader=req.body.getReader(), chunks:Uint8Array[]=[];
  let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2_000_000){await reader.cancel();throw new Fault(413,'La foto debe pesar menos de 2 MB.');}chunks.push(value);}
  const photo=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){photo.set(chunk,offset);offset+=chunk.length;}
  const jpg=photo[0]===255&&photo[1]===216&&photo[2]===255&&photo.at(-2)===255&&photo.at(-1)===217;
  const png=[137,80,78,71,13,10,26,10].every((byte,index)=>photo[index]===byte);
  const webp=new TextDecoder().decode(photo.subarray(0,4))==='RIFF'&&new TextDecoder().decode(photo.subarray(8,12))==='WEBP';
  if(!jpg&&!png&&!webp)throw new Fault(400,'Carga una foto JPG, PNG o WebP válida.');
  const id=crypto.randomUUID();await env.BUCKET.put(`public/fleet/${id}`,photo,{httpMetadata:{contentType:jpg?'image/jpeg':png?'image/png':'image/webp'}});
  return {url:`/api/v1/fleet-photos/${id}`};
 }
 if(Number(req.headers.get('content-length')||0)>20000)throw new Fault(413,'Solicitud demasiado grande.');
 let b:J={};if(!['GET','HEAD'].includes(method)){const raw=await req.text();if(raw.length>20000)throw new Fault(413,'Solicitud demasiado grande.');try{b=raw?JSON.parse(raw):{};}catch{throw new Fault(400,'Solicitud JSON no válida.');}if(!b||Array.isArray(b)||typeof b!=='object')throw new Fault(400,'Se requiere un objeto.');}
 if(path==='/health')return {status:'ok',storage:'D1',service:'AutoRent Sites'};
 if(path==='/auth/google-config'&&method==='GET')return {clientId:env.GOOGLE_CLIENT_ID??null,firebase:true};
 if(path==='/auth/password/reset'&&method==='POST'){
  if(req.headers.get('Origin')!==url.origin)throw new Fault(403,'Abre AutoRent para restablecer tu contraseña.');
  await limited(req,'','password-reset');
  const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';
  if(!/^[^\s@]+@gmail\.com$/.test(email)||email.length>254)
   throw new Fault(400,'Ingresa el correo Gmail registrado en AutoRent.');
  const identity=await verifyGoogleToken(b.credential).catch(()=>null);
  const now=Date.now();
  if(!identity||identity.email.toLowerCase()!==email||!Number.isSafeInteger(identity.auth_time)||identity.auth_time*1000<now-300_000)
   throw new Fault(401,'Verifica en Google el mismo correo Gmail que ingresaste y vuelve a intentar.','RECOVERY_VERIFICATION_REQUIRED');
  const hash=await bcrypt.hash(password(b.password),12);
  const subject='firebase:'+identity.sub;
  const proof='reset:'+await sha(subject+':'+identity.auth_time);
  const [,,updated]=await db().batch([
   db().prepare("DELETE FROM login_attempts WHERE key GLOB 'reset:*' AND expires<=?").bind(now),
   db().prepare(`INSERT INTO login_attempts(key,count,expires)
    SELECT ?,0,? FROM users WHERE email=? AND (google_subject IS NULL OR google_subject=?)
    ON CONFLICT(key) DO NOTHING`).bind(proof,identity.auth_time*1000+600_000,email,subject),
   db().prepare(`UPDATE users SET password_hash=?,token_version=token_version+1
    WHERE email=? AND (google_subject IS NULL OR google_subject=?)
    AND EXISTS(SELECT 1 FROM login_attempts WHERE key=? AND count=0) RETURNING id`).bind(hash,email,subject,proof),
   db().prepare('UPDATE login_attempts SET count=1 WHERE key=? AND count=0').bind(proof),
  ]);
  if(!updated.results.length)throw new Fault(409,'No se pudo restablecer la contraseña. Comprueba que el correo esté registrado y vuelve a verificarlo con Google.','RECOVERY_UNAVAILABLE');
  return jsonResponse({ok:true},sessionCookie('',0));
 }
 if(path==='/auth/google'&&method==='POST'){
  if(b.web===true&&req.headers.get('Origin')!==url.origin)throw new Fault(403,'Abre AutoRent para iniciar sesión.');
  await limited(req,'google');
  const identity=b.web===true
   ? await verifyGoogleToken(b.credential).then(claim=>{
      const [given_name,...family]=claim.name?.trim().split(/\s+/)??[];
      return {sub:'firebase:'+claim.sub,email:claim.email,given_name,family_name:family.join(' ')};
     }).catch(()=>null)
   : await googleIdentity(b.credential,env.GOOGLE_CLIENT_ID??'');
  if(!identity)throw new Fault(401,'No se pudo validar el inicio de sesión con Google.');
  const email=identity.email.toLowerCase();
  let account=await db().prepare('SELECT * FROM users WHERE google_subject=?').bind(identity.sub).first<J>();
  if(!account){
   account=await db().prepare('SELECT * FROM users WHERE email=?').bind(email).first<J>();
   if(account){
    if(account.google_subject||typeof b.password!=='string'||!await bcrypt.compare(b.password,account.password_hash))
     throw new Fault(409,'Para vincular Google, confirma primero la contraseña de esta cuenta.','GOOGLE_LINK_REQUIRED');
    account=await db().prepare('UPDATE users SET google_subject=? WHERE id=? AND google_subject IS NULL RETURNING *').bind(identity.sub,account.id).first<J>();
   }else{
    const phone=normalizedPhone(b.telefono);
    if(!phone)throw new Fault(400,'Para registrarte con Google, indica tu celular y acepta los documentos.','GOOGLE_REGISTER_REQUIRED');
    account=await db().prepare('INSERT INTO users(email,password_hash,nombres,apellidos,telefono,acceptance,google_subject) VALUES(?,?,?,?,?,?,?) RETURNING *')
     .bind(email,await bcrypt.hash(crypto.randomUUID(),12),identity.given_name?.slice(0,100)||'Cliente',identity.family_name?.slice(0,100)||'Google',phone,consent(b.aceptacion),identity.sub).first<J>();
   }
  }
  if(!account)throw new Fault(409,'La cuenta cambió. Intenta nuevamente.');
  const accessToken=await sign(account.id,3600);
  const accountData={user:publicUser(account),expiresIn:3600};
  return b.web===true?jsonResponse(accountData,sessionCookie(accessToken)): {...accountData,accessToken,tokenType:'Bearer'};
 }
 if(path==='/account'&&method==='PATCH'){
  const u=await user(req);
  const phone=normalizedPhone(b.telefono);
  if(!phone)throw new Fault(400,'Ingresa un celular válido con prefijo internacional.');
  const current=JSON.parse(u.notification_preferences||'{}');
  for(const name of ['reserva','deposito','recordatorio','chatbot']){
   if(typeof b.avisos?.[name]==='boolean')current[name]=b.avisos[name];
  }
  const updated=await db().prepare('UPDATE users SET nombres=?,apellidos=?,telefono=?,notification_preferences=? WHERE id=? RETURNING *')
   .bind(text(b.nombres,100,'los nombres'),text(b.apellidos,100,'los apellidos'),phone,JSON.stringify(current),u.id).first<J>();
  return {user:publicUser(updated!)};
 }
 if(path==='/account/password'&&method==='POST'){
  const u=await user(req);
  await limited(req,u.email);
  if(typeof b.actual!=='string'||!await bcrypt.compare(b.actual,u.password_hash))throw new Fault(403,'La contraseña actual no coincide.');
  const updated=await db().prepare('UPDATE users SET password_hash=?,token_version=token_version+1 WHERE id=? AND password_hash=? RETURNING id')
   .bind(await bcrypt.hash(password(b.nueva),12),u.id,u.password_hash).first();
  if(!updated)throw new Fault(409,'La contraseña cambió. Inicia sesión de nuevo.');
  return jsonResponse({ok:true},sessionCookie('',0));
 }
 if(path==='/chat/knowledge'&&method==='GET')return {entries:await chatKnowledge(db())};
 if(path==='/chat/unanswered'&&method==='POST'){
  const question=text(b.pregunta,240,'la pregunta');
  if(/[@\d]|\b(mi nombre|me llamo|mi celular|mi correo)\b/i.test(question))return {ok:true};
  const key='chat_unanswered/'+await sha(question.toLowerCase());
  await db().prepare("INSERT OR IGNORE INTO settings(key,data) SELECT ?,? WHERE (SELECT COUNT(*) FROM settings WHERE key GLOB 'chat_unanswered/*')<100")
   .bind(key,JSON.stringify({pregunta:question,fecha:new Date().toISOString()})).run();
  return {ok:true};
 }
 if(path==='/admin/chat/unanswered'&&method==='GET'){
  await user(req,true);
  const {results}=await db().prepare("SELECT key,data FROM settings WHERE key GLOB 'chat_unanswered/*' LIMIT 100").all<{key:string;data:string}>();
  return {questions:results.map(row=>({id:row.key.slice(16),...JSON.parse(row.data)})).sort((a,b)=>b.fecha.localeCompare(a.fecha))};
 }
 if(path==='/admin/chat/unanswered'&&method==='DELETE'){
  await user(req,true);
  const id=String(b.id||'');
  if(!/^[a-f0-9]{64}$/.test(id))throw new Fault(400,'Pregunta inválida.');
  await db().prepare("DELETE FROM settings WHERE key='chat_unanswered/'||?").bind(id).run();
  return {ok:true};
 }
 if(path==='/chat/travel'&&method==='POST'){
  const slug=typeof b.pregunta==='string'&&b.pregunta.length<=500?travelDestination(b.pregunta):null;
  if(!slug)return {result:null};
  const now=Date.now(),day=Math.floor(now/86400000),key='travel:'+await sha((req.headers.get('cf-connecting-ip')||'local')+':'+day);
  const usage=await db().prepare('INSERT INTO login_attempts(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,(day+1)*86400000).first<{count:number}>();
  if((usage?.count??0)>12)throw new Fault(429,'El límite de consultas turísticas de hoy se agotó.');
  const result=await travelSummary(db(),slug);
  if(result)await db().prepare("INSERT INTO settings(key,data) VALUES('travel_log/'||?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data")
   .bind(day+'/'+slug,JSON.stringify({fecha:new Date().toISOString(),destino:slug,fuente:result.url})).run();
  return {result};
 }
 if(path==='/admin/chat/travel'&&['GET','PUT'].includes(method)){
  await user(req,true);
  if(method==='PUT')await db().prepare("INSERT INTO settings(key,data) VALUES('chat_travel_enabled',?) ON CONFLICT(key) DO UPDATE SET data=excluded.data")
   .bind(String(b.enabled===true)).run();
  const enabled=await db().prepare("SELECT data FROM settings WHERE key='chat_travel_enabled'").first<{data:string}>();
  const log=await db().prepare("SELECT data FROM settings WHERE key GLOB 'travel_log/*' ORDER BY key DESC LIMIT 20").all<{data:string}>();
  return {enabled:enabled?.data==='true',log:log.results.map(row=>JSON.parse(row.data))};
 }
 if(path==='/chat/fuel'&&method==='GET'){
  const saved=await db().prepare("SELECT data FROM settings WHERE key='chat_fuel'").first<{data:string}>();
  return {fuel:saved?JSON.parse(saved.data):null};
 }
 if(/^\/chat\/vehicles\/\d+$/.test(path)&&method==='GET'){
  const car=await vehicle(Number(path.split('/').pop()));
  if(car.eliminado||car.publicado===false)throw new Fault(404,'Vehículo no encontrado.');
  await limited(req,'','vehicle-reference');
  try{return {references:await vehicleReferences(db(),car as Parameters<typeof vehicleReferences>[1])};}
  catch{throw new Fault(503,'La ficha de referencia no está disponible en este momento.','VEHICLE_REFERENCE_UNAVAILABLE');}
 }
 if(path==='/admin/chat/fuel'&&method==='PUT'){
  await user(req,true);
  const price=Number(b.price);
  if(!Number.isFinite(price)||price<=0||price>100)throw new Fault(400,'Indica un precio por galón válido.');
  const fuel={price,date:new Date().toISOString()};
  await db().prepare("INSERT INTO settings(key,data) VALUES('chat_fuel',?) ON CONFLICT(key) DO UPDATE SET data=excluded.data").bind(JSON.stringify(fuel)).run();
  return {fuel};
 }
 if(path==='/admin/chat/knowledge'){
  await user(req,true);
  if(method==='GET')return {entries:await chatKnowledge(db(),true)};
  if(method==='POST'||method==='PUT'){
   const id=method==='POST'?crypto.randomUUID():String(b.id||'');
   if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))throw new Fault(400,'Entrada inválida.');
   const answer=typeof b.respuesta==='string'?b.respuesta.trim():'';
   if(!answer||answer.length>1600||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(answer))throw new Fault(400,'Revisa la respuesta.');
   const entry={pregunta:text(b.pregunta,160,'la pregunta'),respuesta:answer,
    claves:b.claves?text(b.claves,300,'las palabras clave'):'',publicada:b.publicada===true};
   const data=JSON.stringify(entry),key=knowledgePrefix+id;
   const result=method==='POST'
    ? await db().prepare("INSERT INTO settings(key,data) SELECT ?,? WHERE (SELECT COUNT(*) FROM settings WHERE key GLOB 'chat_knowledge/*')<100 RETURNING key").bind(key,data).first()
    : await db().prepare('UPDATE settings SET data=? WHERE key=? AND data=? RETURNING key').bind(data,key,String(b.original||'')).first();
   if(!result)throw new Fault(409,method==='POST'?'La base de conocimiento admite hasta 100 entradas.':'La entrada cambió. Recarga la lista antes de editar.');
   return {entry:{id,...entry}};
  }
 }
 if(path==='/content'&&method==='GET')return {version,documents,business:JSON.parse((await db().prepare('SELECT data FROM settings WHERE key=?').bind('business').first<{data:string}>())!.data)};
 if(path==='/auth/register'&&method==='POST'){
  const acceptance=consent(b.aceptacion),email=text(b.email,254,'el correo').toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Fault(400,'Introduce un correo válido.');await limited(req,email);
  const hash=await bcrypt.hash(password(b.password),12),names=text(b.nombres,100,'los nombres'),surname=text(b.apellidos,100,'los apellidos');
  if(await db().prepare('SELECT id FROM users WHERE email=?').bind(email).first())throw new Fault(409,'Este correo ya tiene una cuenta.');
  const phone=normalizedPhone(b.telefono);if(!phone)throw new Fault(400,'Ingresa un celular válido con prefijo internacional.');
  const r=await db().prepare('INSERT INTO users(email,password_hash,nombres,apellidos,telefono,acceptance) VALUES(?,?,?,?,?,?) RETURNING *').bind(email,hash,names,surname,phone,acceptance).first<J>();return {user:publicUser(r!)};
 }
 if(path==='/auth/login'&&method==='POST'){
  const email=text(b.email,254,'el correo').toLowerCase();await limited(req,email);if(typeof b.password!=='string'||enc.encode(b.password).length>72)throw new Fault(400,'Revisa la contraseña.');if(email.endsWith('@autorent.demo'))throw new Fault(401,'Ingresa con tu cuenta personal.','INVALID_CREDENTIALS');
  const u=await db().prepare('SELECT * FROM users WHERE email=?').bind(email).first<J>();
  if(!u||!await bcrypt.compare(b.password,u.password_hash))throw new Fault(401,'El correo o la contraseña son incorrectos.','INVALID_CREDENTIALS');
  const remember=b.recordar===true||b.recordar_sesion===true, seconds=remember?(b.web===true?14*86400:30*86400):3600;
  const token=await sign(u.id,seconds), data={user:publicUser(u),expiresIn:seconds};
  if(b.web===true){
   if(req.headers.get('Origin')!==url.origin)throw new Fault(403,'Abre AutoRent para iniciar sesión.');
   return jsonResponse(data,sessionCookie(token,remember?seconds:undefined));
  }
  return {...data,accessToken:token,tokenType:'Bearer'};
 }
 if(path==='/auth/logout'&&method==='POST'){
  if(req.headers.get('Origin')!==url.origin)throw new Fault(403,'Abre AutoRent para cerrar sesión.');
  const endpoint=pushEndpoint(b.pushEndpoint);
  const account=endpoint?await user(req).catch(()=>null):null;
  if(endpoint&&account)await db().prepare('DELETE FROM web_push_subscriptions WHERE endpoint=? AND user_id=?').bind(endpoint.href,account.id).run();
  return jsonResponse({ok:true},sessionCookie('',0));
 }
 if(path==='/auth/me')return {user:publicUser(await user(req))};
 if(path==='/catalogs')return catalogs();
 if(path==='/locations'&&method==='GET')return {locations:(await places()).filter(l=>l.activo&&!l.eliminado)};
 if(path==='/reservation-settings'&&method==='GET')return {minutos:await reservationMinutes(db())};
 if((path==='/vehicles'||path==='/admin/vehicles')&&method==='GET'){
  if(path.startsWith('/admin'))await user(req,true);let rows=(await cars()).filter(v=>!v.eliminado);if(!path.startsWith('/admin'))rows=rows.filter(v=>v.publicado!==false);
  for(const [q,k] of [['marca_id','marca'],['modelo_id','modelo'],['categoria_id','categoria']])if(url.searchParams.get(q))rows=rows.filter(v=>String(v[k].id)===url.searchParams.get(q));
  for(const [q,field,cmp] of [['precio_min','precio_dia','min'],['precio_max','precio_dia','max'],['kilometraje_min','kilometraje','min'],['kilometraje_max','kilometraje','max']])if(url.searchParams.get(q)){const n=Number(url.searchParams.get(q));rows=rows.filter(v=>v[field]!=null&&(cmp==='min'?Number(v[field])>=n:Number(v[field])<=n));}
  const start=url.searchParams.get('inicio'),end=url.searchParams.get('fin');if(start!==null||end!==null){
   if(!start||!end||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(end)<=Date.parse(start))throw new Fault(400,'Indica un rango válido de recogida y devolución.');
   const blocked=await db().prepare(`SELECT vehicle_id FROM reservations WHERE ${activeReservationSql} AND julianday(inicio)<julianday(?) AND julianday(fin)>julianday(?)`).bind(end,start).all<J>();rows=rows.filter(v=>!blocked.results.some(r=>r.vehicle_id===v.id));
  }
  const p=pagination(rows,url);return {vehicles:p.rows,pagination:p.pagination};
 }
 if(/^\/vehicles\/\d+\/availability$/.test(path)&&method==='GET'){const id=Number(path.split('/')[2]);const v=await vehicle(id);if(v.eliminado||v.publicado===false)throw new Fault(404,'Vehículo no encontrado.');const rows=await db().prepare(`SELECT inicio AS inicio_utc,fin AS fin_utc FROM reservations WHERE vehicle_id=? AND ${activeReservationSql} AND julianday(fin)>julianday('now') ORDER BY julianday(inicio)`).bind(id).all();return {periods:rows.results};}
 if(/^\/vehicles\/\d+$/.test(path)&&method==='GET'){const v=await vehicle(Number(path.split('/')[2]));if(v.eliminado||v.publicado===false)throw new Fault(404,'Vehículo no encontrado.');return {vehicle:v};}
 if(path==='/reservations/quote'&&method==='POST'){const u=await user(req);if(u.rol!=='cliente')throw new Fault(403,'Usa una cuenta cliente para reservar.');const q=await quote(b);return {dias_cobrados:q.days,precio_dia:money(q.price),total:money(q.total),minutos:await reservationMinutes(db())};}
 if(/^\/reservations\/\d+\/(change-quote|change)$/.test(path)&&((method==='POST'&&path.endsWith('/change-quote'))||(method==='PATCH'&&path.endsWith('/change')))){
  const u=await user(req);
  if(u.rol!=='cliente')throw new Fault(403,'Usa una cuenta cliente para modificar la reserva.');
  const id=Number(path.split('/')[2]);
  const current=await db().prepare(`SELECT * FROM reservations WHERE id=? AND user_id=? AND ${changeableReservationSql}`).bind(id,u.id).first<J>();
  if(!current)throw new Fault(409,'La reserva no está disponible para cambios.');
  const q=await quote({...b,vehiculo_id:current.vehicle_id},id),pickup=Number(b.entrega_id),dropoff=Number(b.devolucion_id);
  if(current.inicio===q.start&&current.fin===q.end&&current.pickup===pickup&&current.dropoff===dropoff)throw new Fault(400,'Cambia al menos una fecha o un punto de entrega.');
  const doc=await db().prepare('SELECT * FROM driver_documents WHERE id=? AND user_id=?').bind(current.document_id,u.id).first<J>();
  const lastDay=new Date(Date.parse(q.end)-6*3600000-1).toISOString().slice(0,10);
  if(!doc||(doc.status==='rechazado'||doc.expires_on<lastDay))throw new Fault(400,'La licencia adjunta debe estar vigente durante todo el nuevo período.');
  const revision=await sha(JSON.stringify([current.estado,current.inicio,current.fin,current.pickup,current.dropoff,current.total]));
  if(method==='POST')return {revision,total:money(q.total),dias_cobrados:q.days};
  if(b.revision!==revision||String(b.total)!==money(q.total))throw new Fault(409,'La reserva o la tarifa cambió. Solicita otra cotización.');
  const acceptance=consent(b.aceptacion);
  const updated=await db().prepare(changeReservationSql).bind(q.start,q.end,pickup,dropoff,q.price,q.days,q.total,acceptance,null,
    id,u.id,current.estado,current.inicio,current.fin,current.pickup,current.dropoff,current.total,q.start,q.price/100,pickup,dropoff,lastDay,q.end,q.start).first<J>();
  if(!updated)throw new Fault(409,'Las fechas o la reserva cambiaron. Consulta de nuevo.');
  return {reservation:await reservation(updated)};
 }
 if(path==='/reservations'&&method==='POST'){
  const u=await user(req);if(u.rol!=='cliente')throw new Fault(403,'Usa una cuenta cliente para reservar.');const accept=consent(b.aceptacion),operation=req.headers.get('Idempotency-Key');if(!operation||operation.length>160)throw new Fault(400,'Falta la clave de reintento.');
  const fp=await sha(JSON.stringify([u.id,b.vehiculo_id,b.inicio,b.fin,b.entrega_id,b.devolucion_id,b.precio_confirmado,b.documento_id]));
  const expired=await db().prepare('SELECT user_id,fingerprint FROM reservation_expirations WHERE operation_key=?').bind(operation).first<J>();
  if(expired){if(expired.user_id!==u.id||expired.fingerprint!==fp)throw new Fault(409,'La clave corresponde a otra operación.');throw new Fault(410,expirationMessage,'RESERVATION_EXPIRED');}
  const old=await db().prepare('SELECT * FROM reservations WHERE operation_key=?').bind(operation).first<J>();if(old){if(old.user_id!==u.id||old.fingerprint!==fp)throw new Fault(409,'La clave corresponde a otra operación.');return {reservation:await reservation(old)};}
  const useAccountPhone=b.confirmar_celular===true||
   (b.confirmar_celular===undefined&&b.celular===undefined&&req.headers.get('Authorization')?.startsWith('Bearer '));
  const phone=normalizedPhone(useAccountPhone?u.telefono:b.celular);
  if(!phone)throw new Fault(400,'Confirma o actualiza tu celular antes de solicitar la reserva.','PHONE_REQUIRED');
  const doc=await db().prepare('SELECT * FROM driver_documents WHERE id=? AND user_id=?').bind(String(b.documento_id||''),u.id).first<J>();if(!doc)throw new Fault(400,'Adjunta ambas caras de tu licencia de conducir antes de confirmar.','LICENSE_REQUIRED');
  try{
   const q=await quote(b);if(String(b.precio_confirmado)!==money(q.price))throw new Fault(409,'La tarifa cambió. Solicita otra cotización.');
   const lastRentalDay=new Date(Date.parse(q.end)-6*3600000-1).toISOString().slice(0,10);
   if(doc.status==='rechazado'||doc.expires_on<lastRentalDay)throw new Fault(400,'La licencia debe estar vigente durante todo el alquiler.');
   const createdAt=new Date().toISOString();
   const code='AR-'+crypto.randomUUID().slice(0,8).toUpperCase();
   const insert=db().prepare(createReservationSql)
    .bind(code,u.id,q.v.id,q.start,q.end,q.price,q.days,q.total,Number(b.entrega_id),Number(b.devolucion_id),operation,fp,accept,createdAt,doc.id,phone,q.v.id,q.price/100,q.start,Number(b.entrega_id),Number(b.devolucion_id),q.v.id,q.end,q.start);
   const [created]=await db().batch<J>([insert,db().prepare('UPDATE users SET telefono=? WHERE id=? AND EXISTS(SELECT 1 FROM reservations WHERE codigo=? AND user_id=?)').bind(phone,u.id,code,u.id)]);
   const r=created.results[0];
   if(!r){await quote(b);throw new Fault(409,'La tarifa cambió. Consulta el total nuevamente.');}return {reservation:await reservation(r)};
  }catch(e){
   const repeat=await db().prepare('SELECT * FROM reservations WHERE operation_key=?').bind(operation).first<J>();
   if(!repeat)throw e;
   if(repeat.user_id!==u.id||repeat.fingerprint!==fp)throw new Fault(409,'La clave corresponde a otra operación.');
   return {reservation:await reservation(repeat)};
  }
 }
 if(/^\/reservations\/\d+\/review$/.test(path)&&method==='POST'){
  const {u,r}=await owned(req,Number(path.split('/')[2]));
  if(u.rol!=='cliente'||u.id!==r.user_id)throw new Fault(403,'Solo el titular puede dejar una reseña.');
  if(r.estado!=='completada')throw new Fault(409,'Puedes dejar una reseña después de completar la reserva.');
  const review=reservationFeedback(b);
  if(!review)throw new Fault(400,'Escribe un comentario de hasta 500 caracteres o elige omitir la reseña.');
  const updated=await db().prepare(`UPDATE reservations SET review_status=?,review_message=?,review_created_at=?
    WHERE id=? AND user_id=? AND estado='completada' AND review_status IS NULL RETURNING *`)
   .bind(review.status,review.message,new Date().toISOString(),r.id,u.id).first<J>();
  const saved=updated??await db().prepare('SELECT * FROM reservations WHERE id=? AND user_id=?').bind(r.id,u.id).first<J>();
  if(saved?.review_status!==review.status||saved.review_message!==review.message)throw new Fault(409,'Esta reserva ya tiene una decisión de reseña registrada.');
  return {reservation:await reservation(saved)};
 }
 if(path==='/reservations/vehicles'&&method==='GET'){
  const u=await user(req),admin=u.rol==='administrador';
  const {results}=await db().prepare(`SELECT v.id, json_extract(v.data,'$.marca.nombre') AS marca,
   json_extract(v.data,'$.modelo.nombre') AS modelo, json_extract(v.data,'$.placa') AS placa,
   json_extract(v.data,'$.ficha.color') AS color FROM vehicles v
   WHERE ${admin?"json_extract(v.data,'$.eliminado') IS NOT 1 OR":""}
   EXISTS(SELECT 1 FROM reservations r WHERE r.vehicle_id=v.id ${admin?'':'AND r.user_id=?'})
   ORDER BY marca,modelo,v.id`).bind(...(admin?[]:[u.id])).all();
  return {vehicles:results};
 }
 if(path==='/reservations'&&method==='GET'){
  const u=await user(req),admin=u.rol==='administrador';
  const vehicleParam=url.searchParams.get('vehiculo_id');
  const vehicleId=vehicleParam===null?null:Number(vehicleParam);
  if(vehicleId!==null&&(!Number.isSafeInteger(vehicleId)||vehicleId<1))throw new Fault(400,'Selecciona un vehículo válido.');
  const conditions=[...(admin?[]:['r.user_id=?']),...(vehicleId===null?[]:['r.vehicle_id=?'])];
  const rows=await db().prepare(`SELECT r.*,u.nombres||' '||u.apellidos AS customer FROM reservations r JOIN users u ON r.user_id=u.id
   ${conditions.length?`WHERE ${conditions.join(' AND ')}`:''} ORDER BY r.id DESC`).bind(...(admin?[]:[u.id]),...(vehicleId===null?[]:[vehicleId])).all<J>();
  const norm=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  const search=norm((url.searchParams.get('buscar')||url.searchParams.get('q')||'').slice(0,120)),status=url.searchParams.get('estado');
  const hideExpired=url.searchParams.get('vista')==='sin_vencidas';
  const onlyOpen=url.searchParams.get('vista')==='activas',history=url.searchParams.get('vista')==='historial';
  const list=rows.results.filter(r=>(!status||r.estado===status)&&(!hideExpired||r.estado!=='vencida')&&(!onlyOpen||['pendiente','en_revision','confirmada','pagada','en_curso'].includes(r.estado))&&(!history||['confirmada','pagada','completada'].includes(r.estado))&&(!search||norm(r.codigo).includes(search)||(admin&&norm(r.customer).includes(search))));
  const p=pagination(list,url);return {reservations:await Promise.all(p.rows.map(reservation)),pagination:p.pagination};
 }
 if(/^\/reservations\/\d+(\/cancel)?$/.test(path)){const {u,r}=await owned(req,Number(path.split('/')[2]));if(path.endsWith('/cancel')&&method==='POST'){if(u.rol!=='administrador'&&new Date(r.inicio).getTime()<=Date.now())throw new Fault(409,'Esta reserva ya no se puede cancelar.');const updated=await db().prepare(`UPDATE reservations SET estado='cancelada',review_note='Reserva cancelada.',reviewed_by=?,reviewed_at=? WHERE id=? AND (estado IN ('confirmada','pagada') OR ${awaitingReviewSql}) RETURNING *`).bind(u.id,new Date().toISOString(),r.id).first<J>();if(!updated)throw new Fault(409,'Esta reserva ya no se puede cancelar.');return {reservation:await reservation(updated)};}return {reservation:await reservation(r)};}
 if(/^\/admin\/reservations\/\d+\/(validate|deny|review|paid|extend)$/.test(path)&&method==='POST'){
  const admin=await user(req,true),id=Number(path.split('/')[3]),now=new Date().toISOString();
  const action=path.split('/').at(-1);
  let r:J|null;
  if(action==='validate'){
   if(b.datos_verificados!==true)throw new Fault(400,'Confirma que verificaste los datos de la licencia.');
   const deadline=validationDeadline(now,await reservationMinutes(db()));
   r=await db().prepare(validateReservationSql).bind(admin.id,now,now,deadline,id).first<J>();
  }else if(action==='deny'){
   r=await db().prepare("UPDATE reservations SET estado='denegada',review_note=?,reviewed_by=?,reviewed_at=? WHERE id=? AND "+awaitingReviewSql+' RETURNING *').bind(text(b.motivo,400,'el motivo de denegación'),admin.id,now,id).first<J>();
  }else if(action==='review'){
   r=await db().prepare("UPDATE reservations SET estado='en_revision',review_note='Administración revisa tu solicitud.',reviewed_by=?,reviewed_at=? WHERE id=? AND estado='pendiente' RETURNING *").bind(admin.id,now,id).first<J>();
  }else if(action==='paid'){
   r=await db().prepare(`UPDATE reservations SET estado='pagada',review_note='Depósito recibido.',reviewed_by=?,reviewed_at=?
    WHERE id=? AND estado='confirmada' AND ${receiptOnTimeSql} RETURNING *`).bind(admin.id,now,id).first<J>();
   if(!r&&await db().prepare("SELECT 1 FROM reservations WHERE id=? AND estado='confirmada'").bind(id).first())
    throw new Fault(409,'El cliente debe adjuntar el comprobante antes de marcar la reserva como pagada.','RECEIPT_REQUIRED');
  }else{
   const minutes=Number(b.minutos);if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw new Fault(400,'Indica entre 1 y 1440 minutos.');
   r=await db().prepare("UPDATE reservations SET deposit_due_at=strftime('%Y-%m-%dT%H:%M:%fZ',julianday(deposit_due_at)+?/1440.0),review_note='Administración amplió el plazo para depositar.',reviewed_by=?,reviewed_at=? WHERE id=? AND estado='confirmada' AND confirmed_at IS NOT NULL AND julianday(deposit_due_at)>julianday('now') RETURNING *").bind(minutes,admin.id,now,id).first<J>();
  }
  if(!r)throw new Fault(409,'La reserva venció, ya fue procesada o las fechas ya no están disponibles.');
  return {reservation:await reservation(r)};
 }
 if(path==='/payment-details'&&method==='GET'){const row=await db().prepare("SELECT data FROM settings WHERE key='payment'").first<{data:string}>();return {payment:row?JSON.parse(row.data):null};}
 if(path==='/admin/payment-details'&&method==='PUT'){
  await user(req,true);const payment={banco:text(b.banco,100,'el banco'),titular:text(b.titular,160,'el titular'),numero_cuenta:text(b.numero_cuenta,80,'el número de cuenta'),tipo_cuenta:text(b.tipo_cuenta,80,'el tipo de cuenta'),instrucciones:typeof b.instrucciones==='string'?b.instrucciones.trim():''};
  if(payment.instrucciones.length>1000)throw new Fault(400,'Las instrucciones son demasiado largas.');
  await db().prepare("INSERT INTO settings(key,data) VALUES('payment',?) ON CONFLICT(key) DO UPDATE SET data=excluded.data").bind(JSON.stringify(payment)).run();return {payment};
 }
 if(path==='/notifications/push'&&method==='GET')return {publicKey:webPushConfig(env)?.publicKey??null};
 if(path==='/notifications/android-config'&&method==='GET')return {config:firebaseConfig(env)};
 if(path==='/notifications/native-config'&&method==='GET')return {config:firebaseConfig(env,url.searchParams.get('platform')??'')};
 if(['/notifications/android','/notifications/native'].includes(path)&&['POST','DELETE'].includes(method)){
  const u=await user(req);
  if(!isRegistrationToken(b.token))throw new Fault(400,'Registro de dispositivo inválido.');
  if(method==='DELETE')await db().prepare('DELETE FROM android_push_subscriptions WHERE token=? AND user_id=?').bind(b.token,u.id).run();
  else{
   const platform=path==='/notifications/android'?'android':b.platform;
   if(!['android','ios'].includes(platform)||!firebaseConfig(env,platform))throw new Fault(503,'Los avisos para este dispositivo todavía no están configurados.');
   await db().prepare(`INSERT INTO android_push_subscriptions(token,user_id,registered_at,last_notice_id)
    VALUES(?,?,?,COALESCE((SELECT MAX(id) FROM reservation_notifications),0))
    ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id,registered_at=excluded.registered_at,last_notice_id=excluded.last_notice_id
    WHERE android_push_subscriptions.user_id<>excluded.user_id`).bind(b.token,u.id,new Date().toISOString()).run();
  }
  return {ok:true};
 }
 if(path==='/notifications/push'&&['POST','PATCH','DELETE'].includes(method)){
  const u=await user(req),endpoint=pushEndpoint(b.endpoint);
  if(!endpoint)throw new Fault(400,'La suscripción de este navegador no es válida.');
  if(method==='DELETE'){
   await db().prepare('DELETE FROM web_push_subscriptions WHERE endpoint=? AND user_id=?').bind(endpoint.href,u.id).run();
   return {ok:true};
  }
  const keys=await subscriptionKeys(b.p256dh,b.auth);
  if(!keys)throw new Fault(400,'Faltan las claves de la suscripción.');
  if(!webPushConfig(env))throw new Fault(503,'Los avisos push todavía no están configurados.');
  if(method==='PATCH'){
   const current=await db().prepare('UPDATE web_push_subscriptions SET p256dh=?,auth_secret=? WHERE endpoint=? AND user_id=? RETURNING endpoint')
    .bind(keys.p256dh,keys.auth,endpoint.href,u.id).first();
   return {active:!!current};
  }
  await db().prepare(`INSERT INTO web_push_subscriptions(endpoint,user_id,registered_at,last_notice_id,p256dh,auth_secret)
   VALUES(?,?,?,COALESCE((SELECT MAX(id) FROM reservation_notifications),0),?,?)
   ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,registered_at=excluded.registered_at,
   p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,last_notice_id=CASE WHEN web_push_subscriptions.user_id=excluded.user_id
   THEN web_push_subscriptions.last_notice_id ELSE excluded.last_notice_id END`)
   .bind(endpoint.href,u.id,new Date().toISOString(),keys.p256dh,keys.auth).run();
  return {ok:true};
 }
 if(/^[\/]notifications(?:\/\d+)?\/read$/.test(path)&&method==='POST'){
  const u=await user(req),id=Number(path.split('/')[2])||null;
  await db().prepare('UPDATE reservation_notifications SET read_at=? WHERE user_id=? AND read_at IS NULL AND (? IS NULL OR id=?)')
   .bind(new Date().toISOString(),u.id,id,id).run();
  return {ok:true};
 }
 if(/^\/notifications\/\d+$/.test(path)&&method==='DELETE'){
  const u=await user(req);
  await db().prepare('DELETE FROM reservation_notifications WHERE user_id=? AND id=?').bind(u.id,Number(path.split('/')[2])).run();
  return {ok:true};
 }
 if(path==='/notifications'&&method==='GET'){
  const u=await user(req);
  const page=Number(url.searchParams.get('page')),limit=Number(url.searchParams.get('limit'));
  const size=Number.isSafeInteger(limit)&&limit>0?Math.min(limit,100):100;
  const offset=(Number.isSafeInteger(page)&&page>0&&page<=10000?page-1:0)*size;
  const filter=url.searchParams.get('filter');
  const category=['reserva','deposito','recordatorio','chatbot'].includes(filter??'')?filter:null;
  const wanted='(? IS NULL OR tipo=?) AND (?=0 OR read_at IS NULL)';
  const filterArgs=[category,category,filter==='nuevas'?1:0] as const;
  const [notices,counts]=await db().batch<J>([
   db().prepare(`SELECT n.id,n.codigo,n.message AS mensaje,n.created_at AS creado_en,n.read_at,n.tipo,r.id AS reserva_id
    FROM reservation_notifications n LEFT JOIN reservations r ON r.codigo=n.codigo
    WHERE n.user_id=? AND ${wanted} ORDER BY n.id DESC LIMIT ? OFFSET ?`).bind(u.id,...filterArgs,size,offset),
   db().prepare(`SELECT COALESCE(SUM(${wanted}),0) AS total,COALESCE(SUM(read_at IS NULL),0) AS unread
    FROM reservation_notifications WHERE user_id=?`).bind(...filterArgs,u.id),
  ]);
  const {total,unread}=counts.results[0];
  return {notifications:notices.results.map(n=>({...n,titulo:n.codigo?`Reserva ${n.codigo}`:'Aviso de AutoRent'})),unread,pagination:{total,totalPages:Math.max(1,Math.ceil(total/size))}};
 }
 if(path==='/admin/expired-reservations'&&method==='GET'){
  await user(req,true);
  const rows=await db().prepare('SELECT * FROM reservation_expirations ORDER BY expired_at DESC LIMIT 500').all();
  return {reservations:rows.results};
 }
 if(path==='/reservation-config'&&method==='GET')return {hours:(await reservationMinutes(db()))/60};
 if(path==='/admin/reservation-config'&&method==='PUT'){
  await user(req,true);
  const hours=Number(b.hours);
  if(!Number.isInteger(hours)||hours<1||hours>72)throw new Fault(400,'El plazo debe ser de 1 a 72 horas.');
  await db().prepare("INSERT INTO settings(key,data) VALUES('reservation_minutes',?) ON CONFLICT(key) DO UPDATE SET data=excluded.data").bind(String(hours*60)).run();
  return {hours};
 }
 if(path.startsWith('/admin/')){
  const admin=await user(req,true);
  if(/^\/admin\/reservations\/\d+$/.test(path)&&method==='DELETE'){
   const id=Number(path.split('/').pop());
   if(!Number.isSafeInteger(id)||id<1||!['vencida','denegada','cancelada','pagada'].includes(b.estado))
    throw new Fault(400,'Esta reserva no se puede eliminar.');
   const auditKey=crypto.randomUUID();
   const [,deleted]=await db().batch([
    db().prepare(`INSERT INTO reservation_removal_audit(actor_id,codigo,reservation_id,operation_key,removed_at)
     SELECT ?,codigo,id,?,? FROM reservations WHERE id=? AND estado=?`)
     .bind(admin.id,auditKey,new Date().toISOString(),id,b.estado),
    db().prepare('DELETE FROM reservations WHERE id IN (SELECT reservation_id FROM reservation_removal_audit WHERE operation_key=?) RETURNING id').bind(auditKey),
   ]);
   if(!deleted.results.length)throw new Fault(409,'La reserva cambió o ya fue eliminada. Actualiza la lista.');
   return {removed:1};
  }
  if(path==='/admin/reservations/removal'&&['POST','DELETE'].includes(method)){
   const status=String(b.estado||''),from=String(b.desde||''),to=String(b.hasta||''),id=b.id==null?null:Number(b.id);
   if(!['vencida','denegada','cancelada','pagada'].includes(status)||[from,to].some(d=>d&&!/^\d{4}-\d{2}-\d{2}$/.test(d))
     ||from&&to&&to<from||id!==null&&(!Number.isSafeInteger(id)||id<1))throw new Fault(400,'Revisa los filtros de eliminación.');
   const parts=[status,id,id,from,from,to,to];
   const where="estado=? AND (? IS NULL OR id=?) AND (?='' OR date(inicio,'-6 hours')>=?) AND (?='' OR date(inicio,'-6 hours')<=?)";
   const {results:rows}=await db().prepare(`SELECT id,codigo,inicio,fin,estado,total,reviewed_at,receipt_key,document_id FROM reservations WHERE ${where} ORDER BY id LIMIT 101`).bind(...parts).all<J>();
   if(rows.length>100)throw new Fault(409,'Reduce el rango a un máximo de 100 reservas.');
   const proof=await sha(JSON.stringify([admin.id,parts,rows]));
   const december=rows.some(r=>new Date(Date.parse(r.inicio)-21600000).toISOString().slice(0,10)>='2026-12-01');
   if(method==='POST')return {count:rows.length,proof,december,rows:rows.map(({id,codigo,inicio,fin,estado,total})=>({id,codigo,inicio,fin,estado,total:money(total)}))};
   if(!rows.length||b.proof!==proof||b.descarga!==true||b.confirmacion!==(december?'CONFIRMO ELIMINAR DESDE DICIEMBRE':'ELIMINAR')
     ||status==='pagada'&&b.refuerzo!=='ELIMINAR PAGADAS')throw new Fault(409,'Descarga el respaldo y confirma la eliminación con la vista previa actual.');
   const ids=JSON.stringify(rows.map(r=>r.id)), snapshot=JSON.stringify(rows.map(r=>[r.id,r.inicio,r.fin,r.estado,r.total,r.reviewed_at,r.receipt_key,r.document_id]));
   const auditKey=crypto.randomUUID(),now=new Date().toISOString();
   const [audit,deleted]=await db().batch([
    db().prepare(`INSERT INTO reservation_removal_audit(actor_id,codigo,reservation_id,operation_key,removed_at)
     SELECT ?,codigo,id,?||':'||id,? FROM reservations WHERE id IN (SELECT value FROM json_each(?)) AND
     (SELECT json_group_array(json_array(id,inicio,fin,estado,total,reviewed_at,receipt_key,document_id)) FROM
      (SELECT * FROM reservations WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id))=? RETURNING reservation_id`).bind(admin.id,auditKey,now,ids,ids,snapshot),
    db().prepare('DELETE FROM reservations WHERE id IN (SELECT reservation_id FROM reservation_removal_audit WHERE operation_key GLOB (?||\':*\')) RETURNING id').bind(auditKey),
   ]);
   if(audit.results.length!==rows.length||deleted.results.length!==rows.length)throw new Fault(409,'Las reservas cambiaron. Genera otro respaldo.');
   return {removed:deleted.results.length};
  }
  if(path==='/admin/reservation-settings'&&method==='PUT'){
   const minutes=Number(b.minutos);
   if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw new Fault(400,'Escribe entre 1 y 1440 minutos.');
   await db().prepare("INSERT INTO settings(key,data) VALUES('reservation_minutes',?) ON CONFLICT(key) DO UPDATE SET data=excluded.data").bind(String(minutes)).run();
   return {minutos:minutes};
  }
  if(path==='/admin/locations'&&method==='GET')return {locations:(await places()).filter(l=>!l.eliminado)};
  if(/^\/admin\/locations\/\d+$/.test(path)&&method==='DELETE'){
   const id=Number(path.split('/')[3]);
   const result=await db().prepare(`UPDATE locations SET data=json_set(data,'$.activo',json('false'),'$.eliminado',json('true')) WHERE id=? AND json_extract(data,'$.eliminado') IS NOT 1 AND NOT EXISTS(SELECT 1 FROM reservations WHERE (pickup=locations.id OR dropoff=locations.id) AND ${activeReservationSql} AND (fin>strftime('%Y-%m-%dT%H:%M:%fZ','now') OR estado='en_curso')) RETURNING id`).bind(id).first();
   if(!result)throw new Fault(409,'El punto ya no existe o todavía tiene reservas activas.');return {ok:true};
  }
  if(/^\/admin\/locations(\/\d+)?$/.test(path)&&['POST','PATCH','PUT'].includes(method)){
   const id=Number(path.split('/')[3])||null;
   const l={nombre:text(b.nombre,120,'el nombre'),direccion:typeof b.direccion==='string'&&b.direccion.trim()?text(b.direccion,300,'la dirección'):text(b.nombre,120,'el nombre'),ciudad:typeof b.ciudad==='string'?b.ciudad.trim().slice(0,120):'',indicaciones:typeof b.indicaciones==='string'?b.indicaciones.trim().slice(0,600):'',latitud:Number(b.latitud),longitud:Number(b.longitud),activo:b.activo!==false,tipo:b.tipo==='punto_autorizado'?b.tipo:'sucursal'};
   if(!Number.isFinite(l.latitud)||Math.abs(l.latitud)>90||!Number.isFinite(l.longitud)||Math.abs(l.longitud)>180)throw new Fault(400,'Coordenadas no válidas.');
   return {location:await saveCatalogRow(db(),'locations',id,l)};
  }
  if(/^\/admin\/vehicles\/\d+$/.test(path)&&method==='DELETE'){
   const id=Number(path.split('/')[3]);
   const result=await db().prepare(`UPDATE vehicles SET data=json_set(data,'$.publicado',json('false'),'$.reservable',json('false'),'$.eliminado',json('true')) WHERE id=? AND json_extract(data,'$.eliminado') IS NOT 1 AND NOT EXISTS(SELECT 1 FROM reservations WHERE vehicle_id=vehicles.id AND ${activeReservationSql} AND (fin>strftime('%Y-%m-%dT%H:%M:%fZ','now') OR estado='en_curso')) RETURNING id`).bind(id).first();
   if(!result)throw new Fault(409,'El vehículo ya no existe o todavía tiene reservas activas.');return {ok:true};
  }
  if(/^\/admin\/vehicles(\/\d+)?$/.test(path)&&['POST','PATCH'].includes(method)){
   const id=Number(path.split('/')[3])||null, old=id?await vehicle(id):{};
   return {vehicle:await saveCatalogRow(db(),'vehicles',id,editVehicle(b,old,await places(),(await catalogs()).categorias),id===null?undefined:old.kilometraje??null)};
  }
  if(/^\/admin\/reservations\/\d+\/(checkout|return)$/.test(path)&&method==='POST'){
   const id=Number(path.split('/')[3]);
   const r=await db().prepare('SELECT * FROM reservations WHERE id=?').bind(id).first<J>();
   if(!r)throw new Fault(404,'Reserva no encontrada.');
   const returning=path.endsWith('/return'),km=parseMileage(b.kilometraje);
   if(km===null)throw new Fault(400,mileageMessage);
   if(r.estado!==(returning?'en_curso':'pagada')&&!(r.estado==='confirmada'&&!returning&&!r.confirmed_at))throw new Fault(409,'El estado cambió.');
   if(!returning&&r.document_id){
    if(b.licencia_valida!==true)throw new Fault(400,'Revisa la licencia y confirma que es válida antes de entregar el vehículo.');
    const doc=await db().prepare('SELECT * FROM driver_documents WHERE id=?').bind(r.document_id).first<J>();
    if(!doc||doc.expires_on<new Date(Date.parse(r.fin)-6*3600000-1).toISOString().slice(0,10))throw new Fault(409,'La licencia no está vigente para esta reserva.');
   }
   const admin=await user(req,true);
   const update=db().prepare(`UPDATE reservations SET estado=?,reviewed_by=?,review_note=?,${returning?'km_in':'km_out'}=? WHERE id=? AND estado=? RETURNING id`)
    .bind(returning?'completada':'en_curso',admin.id,returning?'Alquiler finalizado.':'Vehículo entregado.',km,id,r.estado);
   try{
    const statements=[update];
    if(!returning&&r.document_id)statements.push(db().prepare("UPDATE driver_documents SET status='verificada' WHERE id=? AND changes()=1").bind(r.document_id));
    const [result]=await db().batch(statements);
    if(!result.results.length)throw new Fault(409,'El estado cambió.');
   }catch(error){
    if(error instanceof Error&&error.message.includes('AUTORENT_MILEAGE_NOT_INCREASED'))throw new Fault(409,mileageIncreaseMessage,'INVALID_MILEAGE');
    throw error;
   }
   return {ok:true};
  }
  if(path==='/admin/business'&&['PUT','PATCH'].includes(method)){await db().prepare('UPDATE settings SET data=? WHERE key=?').bind(JSON.stringify(b),'business').run();return {business:b};}
 }
 if(path==='/privacy/export'){const u=await user(req),r=await db().prepare('SELECT * FROM reservations WHERE user_id=?').bind(u.id).all<J>();return {user:publicUser(u),reservations:await Promise.all(r.results.map(reservation))};}
 if(path==='/privacy/requests'||path==='/admin/privacy/requests'){
  const u=await user(req,path.startsWith('/admin'));if(method==='POST'){const data={tipo:text(b.tipo,40,'el tipo'),detalle:text(b.detalle,2000,'el detalle'),estado:'recibida',creado_en:new Date().toISOString()};const r=await db().prepare('INSERT INTO privacy_requests(user_id,data) VALUES(?,?) RETURNING id').bind(u.id,JSON.stringify(data)).first<J>();return {id:r!.id};}
  const rows=await db().prepare(path.startsWith('/admin')?'SELECT * FROM privacy_requests ORDER BY id DESC':'SELECT * FROM privacy_requests WHERE user_id=? ORDER BY id DESC').bind(...(path.startsWith('/admin')?[]:[u.id])).all<J>();return {requests:rows.results.map(r=>({id:r.id,...JSON.parse(r.data)})),pagination:{total:rows.results.length,totalPages:1}};
 }
 if(/^\/admin\/privacy\/requests\/\d+$/.test(path)&&method==='PUT'){await user(req,true);const id=Number(path.split('/').pop()),old=await db().prepare('SELECT data FROM privacy_requests WHERE id=?').bind(id).first<J>();if(!old)throw new Fault(404,'Solicitud no encontrada.');const data={...JSON.parse(old.data),estado:text(b.estado,40,'el estado'),respuesta:text(b.respuesta,3000,'la respuesta')};await db().prepare('UPDATE privacy_requests SET data=? WHERE id=?').bind(JSON.stringify(data),id).run();return data;}
 throw new Fault(404,'Función no disponible en este despliegue.','NOT_FOUND');
}
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Idempotency-Key','X-Content-Type-Options':'nosniff'};
function jsonResponse(data: unknown, cookie?: string){return new Response(JSON.stringify({success:true,data}),{headers:{...headers,...(cookie?{'Set-Cookie':cookie}:{})}});}
async function handle(req:Request){try{const data=await execute(req);return data instanceof Response?data:jsonResponse(data);}catch(e){const f=e instanceof Fault||e instanceof DocumentError||e instanceof FleetError?e:new Fault(500,'No se pudo completar la operación. Intenta nuevamente.','INTERNAL_ERROR');return new Response(JSON.stringify({success:false,error:{code:f.code,message:f.message}}),{status:f.status,headers});}}
export const GET=handle,HEAD=handle,POST=handle,PATCH=handle,PUT=handle,DELETE=handle,OPTIONS=handle;
