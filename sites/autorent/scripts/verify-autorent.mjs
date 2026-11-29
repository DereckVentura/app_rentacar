import assert from 'node:assert/strict';
import { createECDH, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(resolve('package.json'));
const testRun=resolve('.wrangler/qa', randomUUID());
const { Miniflare } = require('miniflare');
const rsa = generateKeyPairSync('rsa',{modulusLength:2048});
const responses=new Map([
  ['https://www.fueleconomy.gov/ws/rest/vehicle/menu/model?year=2017&make=Mitsubishi',
    {menuItem:[{value:'Outlander 2WD'},{value:'Outlander 4WD'},{value:'Outlander Sport 2WD'}]}],
  ['https://www.fueleconomy.gov/ws/rest/vehicle/menu/options?year=2017&make=Mitsubishi&model=Outlander+2WD',{menuItem:{value:'38281'}}],
  ['https://www.fueleconomy.gov/ws/rest/vehicle/menu/options?year=2017&make=Mitsubishi&model=Outlander+4WD',{menuItem:{value:'38282'}}],
  ['https://www.fueleconomy.gov/ws/rest/vehicle/38281',{displ:2.4,cylinders:4,comb08:27,fuelType1:'Regular Gasoline',drive:'Front-Wheel Drive'}],
  ['https://www.fueleconomy.gov/ws/rest/vehicle/38282',{displ:3,cylinders:6,comb08:22,fuelType1:'Premium Gasoline',drive:'All-Wheel Drive'}],
  ['https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    {keys:[{...rsa.publicKey.export({format:'jwk'}),kid:'test-firebase-key'}]}],
]);
const pushRequests=[];
const outboundService=async request=>{
  if(request.method==='POST'&&request.url==='https://fcm.googleapis.com/fcm/send/test-device'){
    pushRequests.push(request.headers.get('Authorization'));
    return new Response(null,{status:201});
  }
  if(responses.has(request.url))return Response.json(responses.get(request.url));
  console.log('API de prueba sin respuesta para',request.method,request.url);
  return new Response(null,{status:404});
};
const admin = {email:'admin@example.invalid',password:randomUUID()};
const config = JSON.parse(readFileSync('dist/server/wrangler.json','utf8'));
const modules = [config.main, ...readdirSync('dist/server', {recursive:true})
  .filter(file => /\.[cm]?js$/.test(file) && file !== config.main)];
const worker = new Miniflare({
  modules: modules.map(file => ({ type: 'ESModule', path: resolve('dist/server',file) })),
  modulesRoot: resolve('dist/server'),
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags,
  bindings: { AUTH_SECRET: 'test-only-local-session-signing', ADMIN_BOOTSTRAP_EMAIL:admin.email,
    ADMIN_BOOTSTRAP_PASSWORD_HASH:require('bcryptjs').hashSync(admin.password,4) },
  d1Databases: { DB: 'autorent-test' },
  r2Buckets: ['BUCKET'],
  d1Persist:resolve(testRun,'d1'),
  r2Persist:resolve(testRun,'r2'),
  outboundService,
  unsafeTriggerHandlers:true,
});

try {
  const db = await worker.getD1Database('DB');
  for (const file of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
    const statements = readFileSync(resolve('drizzle', file),'utf8').split('--> statement-breakpoint');
    for (const statement of statements) if (statement.trim()) await db.prepare(statement.trim()).run();
  }

  const api = 'http://127.0.0.1/api/v1';
  let token;
  async function request(path, body, extra = {}, method = body?'POST':'GET', expected) {
    const headers = new Headers(extra);
    if (token) headers.set('Authorization', 'Bearer ' + token);
    if (body && !(body instanceof FormData)) headers.set('Content-Type','application/json');
    const request = new Request(api + path, {
      method,
      headers,
      body: body instanceof FormData ? body : body && JSON.stringify(body),
    });
    const response = await worker.dispatchFetch(request.url, {
      method: request.method, headers: request.headers, body: body && await request.arrayBuffer(),
    });
    const result = await response.json();
    if(expected){assert.equal(response.status,expected,JSON.stringify(result));return result.error;}
    assert.equal(response.ok,true,`${path} ${response.status} ${JSON.stringify(result.error)}`);
    return result.data;
  }

  const content = await request('/content');
  const acceptance = { version: content.version, privacidad: true, terminos: true };
  const person = { nombres: 'Cuenta', apellidos: 'Local', email: 'local@example.invalid', password: randomUUID(), telefono: '+50370001122' };
  await request('/auth/register',{ ...person, aceptacion: acceptance });
  token = (await request('/auth/login', person)).accessToken;
  const form = new FormData();
  form.set('titular','Cuenta Local');
  form.set('vencimiento', String(new Date().getUTCFullYear()+2) + '-12');
  form.set('consentimiento','true');
  form.set('consentimiento_ia','true');
  const fixture = new Blob([await require('sharp')('public/brand/logo.png').resize(1280,807,{fit:'cover'}).jpeg().toBuffer()], {type:'image/jpeg'});
  form.set('frente',fixture,'test-front.png');
  form.set('reverso',fixture,'test-back.png');
  for(const invalid of ['Cuenta 123','Cuenta-Local','Cuenta\tLocal','Cuenta@Local']){
    form.set('titular',invalid);
    assert.equal((await request('/driver-documents',form,{},'POST',400)).code,'INVALID_LICENSE_HOLDER');
  }
  form.set('titular','María Nuñez');
  const {document} = await request('/driver-documents',form);
  assert.equal(document.titular,'María Nuñez');
  assert.equal(document.evaluacion.estado,'revision_manual');

  const oldPhoto = (await require('sharp')('public/brand/logo.png').resize(800,500,{fit:'cover'}).jpeg().toBuffer()).toString('base64');
  const oldLicense = {titular:person.nombres+' '+person.apellidos,
    vencimiento:`${new Date().getUTCFullYear()+2}-12-31`,consentimiento:true,consentimiento_ia:true,
    frente:oldPhoto,reverso:oldPhoto};
  await request('/driver-documents',{...oldLicense,encuadrada:true},{},'POST',400);
  assert.equal((await request('/driver-documents',{...oldLicense,titular:123},{},'POST',400)).code,'INVALID_LICENSE_HOLDER');
  const oldDocument = (await request('/driver-documents',oldLicense)).document;
  assert.equal(oldDocument.evaluacion.estado,'revision_manual');

  const photo = await worker.dispatchFetch(api + '/driver-documents/' + document.id + '/image?side=back', {
    headers: { Authorization: 'Bearer ' + token },
  });
  assert.equal(photo.status,200);
  assert.equal((await photo.arrayBuffer()).byteLength,fixture.size);
  assert.match(photo.headers.get('Cache-Control'),/private/);

  const {vehicles} = await request('/vehicles');
  const reservable=vehicles.find(v=>v.reservable);
  const specs=await request('/chat/vehicles/'+reservable.id);
  assert.deepEqual(specs.references.map(row=>[row.id,row.mpg]),[['38281',27]]);
  assert.deepEqual(await request('/chat/vehicles/'+reservable.id),specs);
  const pushConfig=await request('/notifications/push');
  assert.equal(Buffer.from(pushConfig.publicKey,'base64url').length,65);
  assert.deepEqual(await request('/notifications/push'),pushConfig);

  const now=Math.floor(Date.now()/1000);
  const googleClaims={sub:'firebase-test-account',aud:'ramo-71ba5',iss:'https://securetoken.google.com/ramo-71ba5',
    exp:now+3600,iat:now,auth_time:now,email:person.email,email_verified:true,firebase:{sign_in_provider:'google.com'}};
  function firebaseToken(claims){
    const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
    const message=encode({alg:'RS256',kid:'test-firebase-key'})+'.'+encode(claims);
    return message+'.'+sign('RSA-SHA256',Buffer.from(message),rsa.privateKey).toString('base64url');
  }
  const googleHeaders={Origin:'http://127.0.0.1'};
  const googleBody={credential:firebaseToken(googleClaims),web:true};
  await request('/auth/google',{...googleBody,credential:firebaseToken({...googleClaims,aud:'otro-proyecto'})},googleHeaders,'POST',401);
  const signed=googleBody.credential.split('.');
  await request('/auth/google',{...googleBody,credential:signed.slice(0,2).join('.')+'.'+'A'.repeat(signed[2].length)},googleHeaders,'POST',401);
  assert.equal((await request('/auth/google',googleBody,googleHeaders,'POST',409)).code,'GOOGLE_LINK_REQUIRED');
  assert.equal((await request('/auth/google',{...googleBody,password:person.password},googleHeaders)).user.email,person.email);
  assert.equal((await request('/auth/google',googleBody,googleHeaders)).user.email,person.email);
  const freshGoogle={web:true,credential:firebaseToken({...googleClaims,sub:'firebase-new-user',email:'google@example.invalid'})};
  assert.equal((await request('/auth/google',freshGoogle,googleHeaders,'POST',400)).code,'GOOGLE_REGISTER_REQUIRED');
  assert.equal((await request('/auth/google',{...freshGoogle,telefono:person.telefono},googleHeaders,'POST',400)).code,'CONSENT_REQUIRED');
  assert.equal((await request('/auth/google',{...freshGoogle,telefono:person.telefono,aceptacion:acceptance},googleHeaders)).user.email,'google@example.invalid');
  const recovery={...person,email:'recuperacion-prueba@gmail.com',password:randomUUID()};
  await request('/auth/register',{...recovery,aceptacion:acceptance});
  const oldSession=(await request('/auth/login',recovery)).accessToken;
  const nextPassword=randomUUID();
  const verifiedClaim={...googleClaims,email:recovery.email,sub:'test-password-recovery'};
  const reset={email:recovery.email,password:nextPassword,credential:firebaseToken(verifiedClaim)};
  await request('/auth/password/reset',reset,{},'POST',403);
  await request('/auth/password/reset',{...reset,email:'otro@gmail.com'},googleHeaders,'POST',401);
  await request('/auth/password/reset',{...reset,credential:firebaseToken({...verifiedClaim,auth_time:now-360})},googleHeaders,'POST',401);
  await request('/auth/password/reset',{...reset,credential:firebaseToken({...verifiedClaim,email_verified:false})},googleHeaders,'POST',401);
  await request('/auth/password/reset',{...reset,email:person.email},googleHeaders,'POST',400);
  const recoveryRace=await Promise.all([1,2].map(()=>worker.dispatchFetch(api+'/auth/password/reset',{
    method:'POST',headers:{...googleHeaders,'Content-Type':'application/json'},body:JSON.stringify(reset),
  })));
  assert.deepEqual(recoveryRace.map(response=>response.status).sort(),[200,409]);
  await request('/auth/login',recovery,{},'POST',401);
  assert.equal((await request('/auth/login',{...recovery,password:nextPassword})).user.email,recovery.email);
  const originalToken=token;
  token=oldSession;
  await request('/auth/me',undefined,{},'GET',401);
  token=originalToken;
  console.log('Recuperación Gmail de una cuenta sin vincular, verificación, consumo único y cierre de sesiones comprobados.');
  console.log('Ficha EPA y caché, clave Web Push, firma Firebase, vinculación y registro comprobados.');
  const {locations} = await request('/locations');
  const day = 86_400_000;
  const booking = {
    vehiculo_id: vehicles.find(v => v.reservable).id, entrega_id: locations[0].id, devolucion_id: locations[0].id,
    inicio: new Date(Date.now() + 2*day).toISOString(), fin: new Date(Date.now() + 3*day).toISOString(),
  };
  const quote = await request('/reservations/quote',booking);
  const {reservation} = await request('/reservations',{
    ...booking, precio_confirmado:quote.precio_dia, documento_id:document.id, aceptacion:acceptance, celular:person.telefono,
  },{'Idempotency-Key':randomUUID()});
  assert.equal(reservation.estado,'pendiente');
  assert.equal(reservation.vence_en,null);
  assert.equal(reservation.telefono,person.telefono);
  console.log('Carga multipart, fotos privadas en R2 y reserva pendiente en D1 verificadas sin acceso a OpenAI.');

  const customerToken=token;
  await request('/admin/chat/knowledge',undefined,{},'GET',403);
  token=(await request('/auth/login',admin)).accessToken;
  const entry={pregunta:'¿Hay atención en feriados?',respuesta:'Escríbenos para coordinar.\nConsulta con anticipación.',claves:'feriado festivo',publicada:false};
  const created=(await request('/admin/chat/knowledge',entry)).entry;
  token=null;
  assert.deepEqual((await request('/chat/knowledge')).entries,[]);
  token=(await request('/auth/login',admin)).accessToken;
  const before={id:created.id,original:JSON.stringify(entry),...entry,publicada:true};
  await request('/admin/chat/knowledge',before,{},'PUT');
  await request('/admin/chat/knowledge',before,{},'PUT',409);
  token=null;
  assert.equal((await request('/chat/knowledge')).entries[0].respuesta,entry.respuesta);

  token=customerToken;
  const second={...booking,inicio:booking.fin,fin:new Date(Date.parse(booking.fin)+day).toISOString()};
  const secondQuote=await request('/reservations/quote',second);
  const legacyReservation = (await request('/reservations',{
    ...second,precio_confirmado:secondQuote.precio_dia,documento_id:oldDocument.id,aceptacion:acceptance,
  },{'Idempotency-Key':randomUUID()})).reservation;
  assert.equal(legacyReservation.telefono,person.telefono);
  await db.prepare("UPDATE reservations SET estado='confirmada' WHERE id=?").bind(reservation.id).run();
  const changes='/reservations/'+reservation.id+'/change';
  const shift=(time,delta)=>new Date(Date.parse(time)+delta*day).toISOString();
  await request(changes+'-quote',{...booking,fin:shift(booking.fin,.5)}, {},'POST',409);
  const input={...booking,inicio:shift(booking.inicio,.25),fin:shift(booking.fin,-.25)};
  const proposal=await request(changes+'-quote',input);
  const updates={...input,revision:proposal.revision,total:proposal.total,aceptacion:acceptance};
  await request(changes,{...updates,total:'0.00'}, {},'PATCH',409);
  token=null;
  await request(changes,updates,{},'PATCH',401);
  const other={...person,email:'otro@example.invalid'};
  await request('/auth/register',{...other,aceptacion:acceptance});
  const otherToken=(await request('/auth/login',other)).accessToken;
  token=otherToken;
  await request(changes,updates,{},'PATCH',409);
  const otherDocument=(await request('/driver-documents',oldLicense)).document;
  token=customerToken;
  const modified=(await request(changes,updates,{},'PATCH')).reservation;
  assert.equal(modified.codigo,reservation.codigo);
  assert.equal(modified.inicio_utc,input.inicio);
  assert.equal(modified.estado,'pendiente');
  assert.equal((await request('/reservations')).reservations.length,2);
  console.log('Base de conocimiento, borradores, conflictos, permisos y modificación con el mismo código verificados.');
  token=(await request('/auth/login',admin)).accessToken;
  const prefix='/admin/reservations/'+reservation.id;
  await request(prefix+'/validate',{}, {},'POST',400);
  const review=(await request(prefix+'/review',{})).reservation;
  assert.equal(review.estado,'en_revision');assert.equal(review.vence_en,null);
  const confirmed=(await request(prefix+'/validate',{datos_verificados:true})).reservation;
  assert.equal(confirmed.estado,'confirmada');assert.ok(confirmed.vence_en);
  assert.equal((await request('/reservations?vista=historial')).reservations.length,1);
  assert.equal((await request(prefix+'/paid',{}, {},'POST',409)).code,'RECEIPT_REQUIRED');
  const adminTokenForReceipt=token;
  const adminVehicles=(await request('/reservations/vehicles')).vehicles;
  const anotherVehicle=adminVehicles.find(v=>v.id!==booking.vehiculo_id);
  assert.ok(anotherVehicle);
  assert.equal((await request('/reservations?vehiculo_id='+anotherVehicle.id)).pagination.total,0);
  token=customerToken;
  assert.deepEqual((await request('/reservations/vehicles')).vehicles.map(v=>v.id),[booking.vehiculo_id]);
  assert.equal((await request('/reservations?vehiculo_id='+booking.vehiculo_id+'&limit=1')).pagination.total,2);
  await request('/reservations?vehiculo_id=0',undefined,{},'GET',400);
  const receiptUrl=api+'/reservations/'+confirmed.id+'/receipt';
  const receiptPost=await worker.dispatchFetch(receiptUrl,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'image/jpeg'},body:await fixture.arrayBuffer()});
  assert.equal(receiptPost.status,200);
  const {receipt_submitted_at}= (await receiptPost.json()).data;
  const receipt=await worker.dispatchFetch(receiptUrl,{headers:{Authorization:'Bearer '+token}});
  assert.equal(receipt.status,200);
  assert.equal((await receipt.arrayBuffer()).byteLength,fixture.size);
  assert.match(receipt.headers.get('Cache-Control'),/private, no-store/);
  assert.ok((await request('/notifications')).notifications.some(notice=>notice.mensaje.includes('Comprobante adjuntado')));
  const adminReceipt=await worker.dispatchFetch(receiptUrl,{headers:{Authorization:'Bearer '+adminTokenForReceipt}});
  assert.equal(adminReceipt.status,200);
  assert.equal((await adminReceipt.arrayBuffer()).byteLength,fixture.size);
  assert.equal((await worker.dispatchFetch(receiptUrl,{headers:{Authorization:'Bearer '+otherToken}})).status,403);
  assert.equal((await worker.dispatchFetch(receiptUrl)).status,401);
  await db.prepare("UPDATE reservations SET confirmed_at=strftime('%Y-%m-%dT%H:%M:%fZ',julianday(?)-1), deposit_due_at=receipt_submitted_at WHERE id=?").bind(receipt_submitted_at,confirmed.id).run();
  assert.equal((await request('/reservations/'+confirmed.id)).reservation.comprobante_vigente,true);
  assert.ok((await request('/vehicles/'+booking.vehiculo_id+'/availability')).periods.some(period=>period.inicio_utc===confirmed.inicio_utc));
  token=adminTokenForReceipt;
  const paid=(await request(prefix+'/paid',{})).reservation;
  assert.equal(paid.estado,'pagada');assert.equal(paid.vence_en,null);
  const listed=await request('/notifications');assert.ok(listed.unread>=1);
  await request('/notifications/read',{});
  assert.equal((await request('/notifications')).unread,0);
  const preview=await request('/admin/reservations/removal',{id:paid.id,estado:'pagada'});
  assert.equal(preview.count,1);
  await request('/admin/reservations/removal',{id:paid.id,estado:'pagada',proof:preview.proof,descarga:true}, {},'DELETE',409);
  const removed=await request('/admin/reservations/removal',{id:paid.id,estado:'pagada',proof:preview.proof,descarga:true,confirmacion:preview.december?'CONFIRMO ELIMINAR DESDE DICIEMBRE':'ELIMINAR',refuerzo:'ELIMINAR PAGADAS'}, {},'DELETE');
  assert.equal(removed.removed,1);
  assert.equal((await request('/reservations?vista=historial')).reservations.length,0);
  console.log('Revisión, confirmación, contador, comprobante, pago, historial, avisos y eliminación de prueba verificados.');

  const adminToken=token;
  await request('/notifications/push',{endpoint:'https://example.invalid/not-a-push-service'}, {},'POST',400);
  const raceBooking={...booking,inicio:shift(booking.inicio,8),fin:shift(booking.fin,8)};
  async function callAs(session,path,method,body,key){
    const response=await worker.dispatchFetch(api+path,{method,
      headers:{Authorization:'Bearer '+session,'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},
      body:JSON.stringify(body),
    });
    return {status:response.status,...await response.json()};
  }
  const attempt={...raceBooking,precio_confirmado:quote.precio_dia,aceptacion:acceptance,
    celular:person.telefono,documento_id:oldDocument.id};
  const secondAttempt={...attempt,documento_id:otherDocument.id};
  const race=await Promise.all([
    callAs(customerToken,'/reservations','POST',attempt,randomUUID()),
    callAs(otherToken,'/reservations','POST',secondAttempt,randomUUID()),
  ]);
  assert.deepEqual(race.map(result=>result.status).sort(),[200,409],
    JSON.stringify(race.map(result=>result.error??result.status)));
  assert.equal(race.find(result=>result.status===409).error.code,'UNAVAILABLE');
  const firstWon=race[0].status===200;
  const winner=firstWon?customerToken:otherToken,loser=firstWon?otherToken:customerToken;
  const row=(firstWon?race[0]:race[1]).data.reservation;
  assert.equal((await callAs(winner,'/reservations/'+row.id+'/cancel','POST',{})).status,200);
  assert.equal((await callAs(loser,'/reservations','POST',firstWon?secondAttempt:attempt,randomUUID())).status,200);
  const trash='/admin/reservations/'+row.id;
  assert.equal((await callAs(loser,trash,'DELETE',{estado:'cancelada'})).status,403);
  assert.equal((await callAs(adminToken,trash,'DELETE',{estado:'pagada'})).status,409);
  const deletions=await Promise.all(Array.from({length:2},()=>callAs(adminToken,trash,'DELETE',{estado:'cancelada'})));
  assert.deepEqual(deletions.map(result=>result.status).sort(),[200,409]);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM reservation_removal_audit WHERE reservation_id=?').bind(row.id).first()).count,1);

  const duplicateKey=randomUUID(),duplicate={...attempt,inicio:shift(attempt.inicio,2),fin:shift(attempt.fin,2)};
  const repeats=await Promise.all(Array.from({length:3},()=>callAs(customerToken,'/reservations','POST',duplicate,duplicateKey)));
  assert.deepEqual(repeats.map(result=>result.status),[200,200,200]);
  assert.equal(new Set(repeats.map(result=>result.data.reservation.codigo)).size,1);
  assert.equal((await callAs(customerToken,'/reservations','POST',{...duplicate,fin:shift(duplicate.fin,1)},duplicateKey)).status,409);
  const browserKey=createECDH('prime256v1').generateKeys().toString('base64url');
  await request('/notifications/push',{endpoint:'https://fcm.googleapis.com/fcm/send/test-device',
    p256dh:browserKey,auth:randomBytes(16).toString('base64url')});
  await db.prepare(`INSERT INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
   SELECT ?,id,?,'Aviso programado de prueba',?,'reserva' FROM users WHERE email=?`).bind(randomUUID(),row.codigo,new Date().toISOString(),admin.email).run();
  const scheduled='http://127.0.0.1/cdn-cgi/handler/scheduled';
  const result=await worker.dispatchFetch(scheduled);
  assert.equal(result.status,200,await result.text());
  assert.equal(pushRequests.length,1);
  const header=pushRequests[0].match(/^vapid t=([^,]+), k=(\S+)$/);
  assert.equal(header?.[2],pushConfig.publicKey);
  const [encodedHeader,claims,signature]=header[1].split('.');
  const point=Buffer.from(pushConfig.publicKey,'base64url');
  const vapid=await crypto.subtle.importKey('raw',point,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},vapid,Buffer.from(signature,'base64url'),
    Buffer.from(encodedHeader+'.'+claims)),true);
  assert.equal(JSON.parse(Buffer.from(claims,'base64url')).aud,'https://fcm.googleapis.com');
  assert.equal((await worker.dispatchFetch(scheduled)).status,200);
  assert.equal(pushRequests.length,1);
  console.log('Programación, firma, registro y deduplicación Web Push verificados con proveedor simulado.');
  console.log('Dos clientes, fechas liberadas al cancelar, 3 reintentos y 2 borrados simultáneos verificados.');
} finally {
  await worker.dispose();

}
