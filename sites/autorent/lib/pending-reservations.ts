import {vehicleBookingSql} from './vehicle-booking';

// The database clock decides expiry, including when every client is closed.
// Reads and conditional writes use the deadline as part of the state itself.
export const deadlineSql = 'julianday(deposit_due_at)';
export const awaitingReviewSql = "estado IN ('pendiente','en_revision','lista_para_aprobar')";
export const pendingDepositSql = "estado='confirmada' AND confirmed_at IS NOT NULL AND deposit_due_at IS NOT NULL";
export const receiptOnTimeSql = `(receipt_key IS NOT NULL AND julianday(receipt_submitted_at) IS NOT NULL
 AND (confirmed_at IS NULL OR julianday(receipt_submitted_at)>=julianday(confirmed_at))
 AND (deposit_due_at IS NULL OR julianday(receipt_submitted_at)<=${deadlineSql}))`;
export const expiredDepositSql = (timestamp:string) =>
  `${pendingDepositSql} AND ${deadlineSql}<=julianday(${timestamp}) AND NOT ${receiptOnTimeSql}`;
export const activeReservationSql = `(${awaitingReviewSql} OR estado IN ('pagada','en_curso') OR
 (estado='confirmada' AND (confirmed_at IS NULL OR deposit_due_at IS NULL OR ${deadlineSql}>julianday('now') OR ${receiptOnTimeSql})))`;
const otherActiveReservationSql = activeReservationSql.replaceAll(
  /\b(estado|confirmed_at|deposit_due_at|receipt_key|receipt_submitted_at)\b/g, 'other.$1',
);
export const changeableReservationSql = `(julianday(inicio)>julianday('now') AND ${activeReservationSql} AND estado NOT IN ('pagada','en_curso'))`;
export const expirationMessage = 'Tu reserva expiró por falta de depósito.';
export function expireReservationsStatement(timestamp = "strftime('%Y-%m-%dT%H:%M:%fZ','now')") {
  return `UPDATE reservations SET estado='vencida',review_note='${expirationMessage}',reviewed_at=${timestamp},reviewed_by=NULL
   WHERE ${expiredDepositSql(timestamp)}`;
}
export const expireReservationsSql = expireReservationsStatement();
export const createReservationSql = `INSERT INTO reservations(codigo,user_id,vehicle_id,inicio,fin,price,days,total,pickup,dropoff,operation_key,fingerprint,acceptance,created_at,document_id,estado,contact_phone)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pendiente',?
 FROM vehicles AS current
 WHERE current.id=? AND CAST(json_extract(current.data,'$.precio_dia') AS REAL)=? AND ${vehicleBookingSql('current')}
   AND julianday(?)>julianday('now')
   AND EXISTS(SELECT 1 FROM locations WHERE id=? AND json_extract(data,'$.activo')=1 AND json_extract(data,'$.eliminado') IS NOT 1)
   AND EXISTS(SELECT 1 FROM locations WHERE id=? AND json_extract(data,'$.activo')=1 AND json_extract(data,'$.eliminado') IS NOT 1)
   AND NOT EXISTS(SELECT 1 FROM reservations WHERE vehicle_id=? AND ${activeReservationSql} AND julianday(inicio)<julianday(?) AND julianday(fin)>julianday(?)) RETURNING *`;
export const validateReservationSql = `UPDATE reservations SET estado='confirmada',review_note='Tu reserva fue confirmada. Consulta los datos para depositar.',reviewed_by=?,reviewed_at=?,confirmed_at=?,deposit_due_at=?
 WHERE id=? AND (${awaitingReviewSql} OR estado='denegada_automatica') AND julianday(inicio)>julianday('now')
 AND EXISTS (SELECT 1 FROM vehicles WHERE id=reservations.vehicle_id AND json_extract(data,'$.eliminado') IS NOT 1)
 AND (document_id IS NULL OR EXISTS (SELECT 1 FROM driver_documents WHERE id=reservations.document_id AND expires_on>=date(reservations.fin,'-6 hours','-0.001 seconds')))
 AND NOT EXISTS (SELECT 1 FROM reservations AS other WHERE other.id<>reservations.id AND other.vehicle_id=reservations.vehicle_id
 AND ${otherActiveReservationSql} AND julianday(other.inicio)<julianday(reservations.fin) AND julianday(other.fin)>julianday(reservations.inicio)) RETURNING *`;
export const changeReservationSql = `UPDATE reservations
 SET inicio=?,fin=?,pickup=?,dropoff=?,price=?,days=?,total=?,estado='pendiente',acceptance=?,validation_due_at=?,
     confirmed_at=NULL,deposit_due_at=NULL,
     review_note='Cambios solicitados por el cliente. Pendiente de validación.',reviewed_by=NULL,reviewed_at=NULL
 WHERE id=? AND user_id=? AND ${changeableReservationSql}
   AND estado=? AND inicio=? AND fin=? AND pickup=? AND dropoff=? AND total=?
   AND julianday(?)>julianday('now')
   AND EXISTS (SELECT 1 FROM vehicles AS current WHERE id=reservations.vehicle_id AND CAST(json_extract(data,'$.precio_dia') AS REAL)=?
     AND ${vehicleBookingSql('current')})
   AND EXISTS (SELECT 1 FROM locations WHERE id=? AND json_extract(data,'$.activo')=1 AND json_extract(data,'$.eliminado') IS NOT 1)
   AND EXISTS (SELECT 1 FROM locations WHERE id=? AND json_extract(data,'$.activo')=1 AND json_extract(data,'$.eliminado') IS NOT 1)
   AND EXISTS (SELECT 1 FROM driver_documents WHERE id=reservations.document_id AND status<>'rechazado' AND expires_on>=?)
   AND NOT EXISTS (SELECT 1 FROM reservations AS other WHERE other.id<>reservations.id AND other.vehicle_id=reservations.vehicle_id
     AND ${otherActiveReservationSql}
     AND julianday(other.inicio)<julianday(?) AND julianday(other.fin)>julianday(?)) RETURNING *`;
export function validationDeadline(createdAt: string, minutes = 180): string {
  return new Date(Date.parse(createdAt) + minutes * 60_000).toISOString();
}

export async function reservationMinutes(db: D1Database): Promise<number> {
  const setting = await db.prepare("SELECT data FROM settings WHERE key='reservation_minutes'").first<{data: string}>();
  const minutes = Number(setting?.data);
  if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 4320) return minutes;
  const legacy = await db.prepare("SELECT json_extract(data,'$.hours') AS hours FROM settings WHERE key='reservation_config' AND json_valid(data)").first<{hours: number}>();
  const hours = legacy?.hours ?? 3;
  return Number.isInteger(hours) && hours >= 1 && hours <= 72 ? hours * 60 : 180;
}
