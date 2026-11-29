import { expiredDepositSql, expireReservationsStatement, receiptOnTimeSql } from './pending-reservations';

// D1 batches keep expiration, its audit entry and the customer notice together.
export async function expireReservations(db: D1Database) {
  const where = expiredDepositSql('?');
  const now = new Date().toISOString();
  if (!await db.prepare(`SELECT 1 FROM reservations WHERE ${where} LIMIT 1`).bind(now).first()) return;
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO reservation_expirations(id,codigo,user_id,vehicle_id,inicio,fin,operation_key,fingerprint,cliente,vehiculo,expired_at)
      SELECT r.id,r.codigo,r.user_id,r.vehicle_id,r.inicio,r.fin,r.operation_key,r.fingerprint,
      u.nombres||' '||u.apellidos,json_extract(v.data,'$.marca.nombre')||' '||json_extract(v.data,'$.modelo.nombre'),datetime('now')
      FROM reservations r JOIN users u ON u.id=r.user_id JOIN vehicles v ON v.id=r.vehicle_id
      WHERE ${where}`).bind(now),
    db.prepare(expireReservationsStatement('?')).bind(now, now),
  ]);
}

export async function scheduleReservationNotices(db:D1Database){
 const now=new Date().toISOString();
 await db.batch([
  db.prepare(`INSERT OR IGNORE INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
   SELECT 'deposit-warning:'||r.id||':'||r.deposit_due_at||':'||u.id,u.id,r.codigo,'Quedan 30 minutos o menos para depositar.',?,'deposito'
   FROM reservations r JOIN users u ON u.id=r.user_id OR u.rol='administrador'
   WHERE r.estado='confirmada' AND r.confirmed_at IS NOT NULL AND julianday(r.deposit_due_at)>julianday(?)
   AND julianday(r.deposit_due_at)<=julianday(?,'+30 minutes') AND NOT ${receiptOnTimeSql}`).bind(now,now,now),
  db.prepare(`INSERT OR IGNORE INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
   SELECT 'pickup:'||id||':'||inicio,user_id,codigo,'Tu próxima recogida es dentro de 24 horas. Consulta la hora en tu reserva.',?,'recordatorio'
   FROM reservations WHERE (estado='pagada' OR (estado='confirmada' AND confirmed_at IS NULL))
   AND julianday(inicio)>julianday(?) AND julianday(inicio)<=julianday(?,'+24 hours')`).bind(now,now,now),
 ]);
}
