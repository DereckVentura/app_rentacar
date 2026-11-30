import assert from 'node:assert/strict';
import {createECDH,generateKeyPairSync,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

const require=createRequire(resolve('package.json'));
const {Miniflare}=require('miniflare');
const bcrypt=require('bcryptjs');
const config=JSON.parse(readFileSync('dist/server/wrangler.json','utf8'));
const modules=[config.main,...readdirSync('dist/server',{recursive:true}).filter(file=>/\.[cm]?js$/.test(file)&&file!==config.main)];
const outbound=[];
const credentials=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'});
const android={apiKey:'android-test-key',appId:'1:111:android:test',messagingSenderId:'111',projectId:'autorent-test'};
const ios={...android,apiKey:'ios-test-key',appId:'1:111:ios:test'};
const worker=new Miniflare({
  modules:modules.map(file=>({type:'ESModule',path:resolve('dist/server',file)})),modulesRoot:resolve('dist/server'),
  compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,
  bindings:{AUTH_SECRET:'local-autorrent-test-secret',AUTORENT_FIREBASE_CONFIG:JSON.stringify(android),AUTORENT_FIREBASE_IOS_CONFIG:JSON.stringify(ios),
    AUTORENT_FCM_CREDENTIALS:JSON.stringify({project_id:ios.projectId,client_email:'test@example.invalid',private_key:credentials})},
  d1Databases:{DB:'update-test'},r2Buckets:['BUCKET'],host:'127.0.0.1',
  assets:{directory:resolve('dist/client'),routerConfig:{has_user_worker:true}},
  outboundService:async request=>{
    if(request.url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'local-oauth-token',expires_in:3600});
    if(request.url.startsWith('https://web.push.apple.com/')){
      outbound.push({kind:'web',encoding:request.headers.get('Content-Encoding'),body:await request.arrayBuffer()});
      return new Response(null,{status:201});
    }
    if(request.url==='https://fcm.googleapis.com/v1/projects/autorent-test/messages:send'){
      outbound.push({kind:'fcm',body:await request.json()});
      return Response.json({name:'local/message'});
    }
    return new Response('Unexpected mock request',{status:404});
  },
});

try {
  const db=await worker.getD1Database('DB');
  for(const file of readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort()){
    for(const statement of readFileSync(resolve('drizzle',file),'utf8').split('--> statement-breakpoint')){
      if(statement.trim())await db.prepare(statement.trim()).run();
    }
  }
  async function call(path,{method='GET',body,token,expected=200,operation}={}){
    const headers={...(token?{Authorization:`Bearer ${token}`}:{})};
    if(body)headers['Content-Type']='application/json';
    if(operation)headers['Idempotency-Key']=operation;
    const response=await worker.dispatchFetch('http://127.0.0.1/api/v1'+path,{method,headers,body:body?JSON.stringify(body):undefined});
    const content=await response.text();
    assert.equal(response.status,expected,`${method} ${path}: ${content.slice(0,800)}`);
    assert.ok(content,`${method} ${path}: respuesta vacía`);
    const result=JSON.parse(content);
    return result.data??result.error;
  }
  const content=await call('/content');
  const acceptance={version:content.version,privacidad:true,terminos:true};
  const credentials={email:'cliente.qa@example.invalid',password:'AutoRentPrueba2026!'};
  const {user:customer}=await call('/auth/register',{method:'POST',body:{...credentials,nombres:'Test',apellidos:'Local',telefono:'+503 7000-2222',aceptacion:acceptance}});
  const client=(await call('/auth/login',{method:'POST',body:credentials})).accessToken;
  const outsiderLogin={email:'otra.qa@example.invalid',password:credentials.password};
  await call('/auth/register',{method:'POST',body:{...outsiderLogin,nombres:'Otra',apellidos:'Cuenta',telefono:'+52 5512345678',aceptacion:acceptance}});
  const outsider=(await call('/auth/login',{method:'POST',body:outsiderLogin})).accessToken;
  const adminLogin={email:'admin.qa@example.invalid',password:credentials.password};
  await db.prepare("INSERT INTO users(email,password_hash,nombres,apellidos,rol) VALUES(?,?,'Admin','QA','administrador')").bind(adminLogin.email,bcrypt.hashSync(adminLogin.password,4)).run();
  const admin=(await call('/auth/login',{method:'POST',body:adminLogin})).accessToken;

  await db.prepare("UPDATE vehicles SET data=json_set(data,'$.ubicacion_actual_id',NULL,'$.reservable',json('false')) WHERE id=1").run();
  const {vehicles}=await call('/vehicles');
  assert.equal(vehicles.find(row=>row.id===1)?.reservable,true);
  const {vehicle}=await call('/vehicles/1');
  assert.equal(vehicle.reservable,true);
  assert.equal(vehicle.ubicacion,null);

  const minute=60000, from=Math.ceil(Date.now()/minute)*minute+24*60*minute;
  const times=[from,from+5*60*minute,from+7*60*minute];
  const [start,blockedUntil,end]=times.map(value=>new Date(value).toISOString());
  async function seed(state,pickup,dropoff){
    return await db.prepare(`INSERT INTO reservations(codigo,user_id,vehicle_id,inicio,fin,estado,price,days,total,pickup,dropoff,operation_key,fingerprint,acceptance,created_at,km_out)
      VALUES(?,?,1,?,?,?,4000,1,4000,1,1,?,'local','{}',?,200) RETURNING id`)
      .bind('AR-'+randomUUID().slice(0,8),customer.id,pickup,dropoff,state,randomUUID(),new Date().toISOString()).first();
  }

  const historical=process.argv.includes('--noviembre-2026');
  const today=new Date(Date.now()-6*3600000);
  const pivot=historical?new Date(Date.UTC(2026,10,30)):new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()+2,0));
  const date=(offset)=>new Date(pivot.getTime()+offset*86400000).toISOString().slice(0,10);
  const time=(offset,hour)=>date(offset)+'T'+hour+':00-06:00';
  const startAt=time(0,'22:13'), endAt=time(1,'09:00');
  const utc=(v)=>new Date(v).toISOString();
  await seed('confirmada',utc(time(-18,'22:13')),utc(startAt));
  await seed('confirmada',utc(endAt),utc(time(23,'09:00')));
  await seed('cancelada',time(0,'20:00'),endAt);
  const november={vehiculo_id:1,inicio:startAt,fin:endAt,entrega_id:1,devolucion_id:2};
  const open=await call('/vehicles/1/availability');
  assert.ok(open.periods.some(period=>Date.parse(period.fin_utc)===Date.parse(startAt)));
  assert.ok(!open.periods.some(period=>period.inicio_utc===time(0,'20:00')));
  assert.equal((await call('/reservations/quote',{method:'POST',token:client,body:november})).total,'40.00');
  assert.equal((await call('/reservations/quote',{method:'POST',token:client,body:{...november,vehiculo_id:2,inicio:time(-2,'09:00'),fin:time(-1,'09:00')}})).total,'40.00');
  assert.equal((await call('/reservations/quote',{method:'POST',token:client,body:{...november,inicio:time(0,'22:12')},expected:409})).code,'UNAVAILABLE');
  const documentId=randomUUID();
  await db.prepare("INSERT INTO driver_documents(id,user_id,document_type,country,holder,expires_on,front_key,front_type,back_key,back_type,created_at) VALUES(?,?,'licencia_sv','El Salvador','Test Local',?,'local-front','image/jpeg','local-back','image/jpeg',?)").bind(documentId,customer.id,date(60),new Date().toISOString()).run();
  const request={...november,precio_confirmado:'40.00',documento_id:documentId,confirmar_celular:true,aceptacion:acceptance};
  const operation=randomUUID();
  const booked=(await call('/reservations',{method:'POST',token:client,body:request,operation})).reservation;
  assert.equal(booked.inicio_utc,utc(startAt));
  assert.equal(booked.fin_utc,utc(endAt));
  assert.equal((await call('/reservations',{method:'POST',token:client,body:request,operation})).reservation.id,booked.id);
  assert.equal((await call('/reservations/quote',{method:'POST',token:client,body:november,expected:409})).code,'UNAVAILABLE');
  for (const kilometraje of [1000000,-1,1.5,'1e4',false]) {
    const invalid=await call('/admin/vehicles/2',{method:'PATCH',token:admin,body:{kilometraje},expected:400});
    assert.match(invalid.message,/999[.]999/);
  }
  assert.equal((await call('/admin/vehicles/2',{method:'PATCH',token:admin,body:{kilometraje:'999999'}})).vehicle.kilometraje,999999);
  for(const kilometraje of [999998,999999,null]){
    await call('/admin/vehicles/2',{method:'PATCH',token:admin,body:{kilometraje},expected:409});
  }
  assert.equal((await call('/admin/vehicles/2',{method:'PATCH',token:admin,body:{descripcion:'Vehículo de prueba'}})).vehicle.kilometraje,999999);
  const delivery=await seed('pagada',utc(time(-7,'09:00')),utc(time(-6,'09:00')));
  await db.prepare("UPDATE reservations SET km_out=NULL WHERE id=?").bind(delivery.id).run();
  await db.prepare("UPDATE vehicles SET data=json_set(data,'$.kilometraje',200) WHERE id=1").run();
  await call('/admin/reservations/'+delivery.id+'/checkout',{method:'POST',token:admin,body:{kilometraje:200},expected:409});
  await call('/admin/reservations/'+delivery.id+'/checkout',{method:'POST',token:admin,body:{kilometraje:210}});
  assert.equal((await call('/vehicles/1')).vehicle.kilometraje,210);
  const rental=await seed('en_curso',utc(time(-3,'09:00')),utc(time(-2,'09:00')));
  await call('/admin/reservations/'+rental.id+'/return',{method:'POST',token:admin,body:{kilometraje:1000000},expected:400});
  for(const kilometraje of [209,210]){
    const rejected=await call('/admin/reservations/'+rental.id+'/return',{method:'POST',token:admin,body:{kilometraje},expected:409});
    assert.equal(rejected.code,'INVALID_MILEAGE');
  }
  assert.equal((await call('/reservations/'+rental.id,{token:client})).reservation.estado,'en_curso');
  await call('/admin/reservations/'+rental.id+'/return',{method:'POST',token:admin,body:{kilometraje:999999}});
  assert.equal((await call('/reservations/'+rental.id,{token:client})).reservation.km_regreso,999999);
  assert.equal((await call('/vehicles/1')).vehicle.kilometraje,999999);
  console.log('Fin de mes: disponibilidad, cotización, creación, reintento y rechazo del solapamiento. Kilometraje: límite validado en flota y devolución.');

}finally{await worker.dispose();}
