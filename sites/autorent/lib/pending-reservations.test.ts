import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {activeReservationSql,expireReservationsSql,validateReservationSql,validationDeadline} from './pending-reservations';
import {normalizedPhone} from './phone';
import {jpegDimensions} from './photo-format';
import {travelDestination} from './chat-travel';

const now=new Date().toISOString();
const stamp=(hours:number)=>new Date(Date.parse(now)+hours*3600_000).toISOString();
function fixture(){
 const db=new DatabaseSync(':memory:');
 const dir=new URL('../drizzle/',import.meta.url);
 for(const name of readdirSync(dir).filter(p=>p.endsWith('.sql')).sort())db.exec(readFileSync(new URL(name,dir),'utf8'));
 db.exec(`INSERT INTO users(email,password_hash,nombres,apellidos) VALUES('client@example.invalid','test','Cliente','Prueba');
 INSERT INTO users(email,password_hash,nombres,apellidos,rol) VALUES('admin@example.invalid','test','Admin','Prueba','administrador');
 INSERT INTO vehicles(id,data) VALUES(1,'{"marca":{"nombre":"Kia"},"modelo":{"nombre":"Soul"}}');
 INSERT INTO locations(id,data) VALUES(1,'{}');`);
 return db;
}
function insert(db:DatabaseSync,id:number,status:string,start:number,deadline?:number){
 db.prepare(`INSERT INTO reservations(id,codigo,user_id,vehicle_id,inicio,fin,estado,price,days,total,pickup,dropoff,operation_key,fingerprint,acceptance,created_at,confirmed_at,deposit_due_at)
 VALUES(?,?,1,1,?,?,?,3000,1,3000,1,1,?,'fp','{}',?,?,?)`).run(id,'AR-'+id,stamp(start),stamp(start+24),status,'op-'+id,stamp(-72),deadline===undefined?null:stamp(-4),deadline===undefined?null:stamp(deadline));
}
test('solo vence una confirmada con plazo de depósito vencido',()=>{
 const db=fixture();
 try{
  insert(db,1,'pendiente',24);insert(db,2,'confirmada',48,-1);insert(db,3,'pagada',72,-1);insert(db,4,'confirmada',96);
  db.exec(expireReservationsSql);db.exec(expireReservationsSql);
  assert.deepEqual(db.prepare(`SELECT id FROM reservations WHERE ${activeReservationSql} ORDER BY id`).all().map(r=>r.id),[1,3,4]);
  assert.equal(db.prepare('SELECT estado FROM reservations WHERE id=2').get()?.estado,'vencida');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM reservation_notifications WHERE message LIKE '%expiró%' AND codigo='AR-2'").get()?.n,2);
 }finally{db.close();}
});
test('confirmar fija el plazo una sola vez y deja auditoría',()=>{
 const db=fixture();
 try{
  insert(db,1,'pendiente',24);insert(db,2,'pagada',80);
  const deadline=validationDeadline(now,180);
  assert.equal(db.prepare(validateReservationSql).get(2,now,now,deadline,1)?.deposit_due_at,deadline);
  assert.equal(db.prepare(validateReservationSql).get(2,now,now,deadline,1),undefined);
  assert.equal(db.prepare('SELECT current_status FROM reservation_status_history WHERE reservation_id=1').get()?.current_status,'confirmada');
  insert(db,3,'pendiente',85);
  assert.equal(db.prepare(validateReservationSql).get(2,now,now,deadline,3),undefined);
 }finally{db.close();}
});
test('valida el celular, el formato de foto y el destino permitido',()=>{
 assert.equal(normalizedPhone('7000-1122'),'+50370001122');
 assert.equal(normalizedPhone('+503 7000-112'),null);
 assert.equal(normalizedPhone('+52 55 1234 5678'),'+525512345678');
 assert.equal(normalizedPhone('+52 55 1234 567'),null);
 assert.equal(normalizedPhone('+503 7000-ABCD'),null);
 assert.deepEqual(jpegDimensions(new Uint8Array([255,216,255,192,0,8,8,3,39,5,0,1])),{width:1280,height:807});
 assert.equal(travelDestination('Turismo en el Cuco para mi viaje'),'El_Cuco_(El_Salvador)');
 assert.equal(travelDestination('busca mi cuenta y mi licencia'),null);
});
