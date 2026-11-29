// A unit can be delivered at any active pickup point even when it has no assigned base.
export function vehicleCanBeBooked(vehicle: Record<string,any>, location: Record<string,any>|null) {
  const price = Number(vehicle.precio_dia);
  return !vehicle.eliminado && vehicle.publicado !== false && vehicle.activo !== false
    && vehicle.estado_operativo === 'disponible' && typeof vehicle.placa==='string' && !!vehicle.placa.trim()
    && Number.isFinite(price) && price > 0
    && (vehicle.ubicacion_actual_id == null || !!(location?.activo && !location.eliminado));
}

export function vehicleBookingSql(alias: string) {
  const field = (key: string) => `json_extract(${alias}.data,'$.${key}')`;
  return `${field('publicado')} IS NOT 0 AND ${field('activo')} IS NOT 0
    AND ${field('eliminado')} IS NOT 1 AND ${field('estado_operativo')}='disponible'
    AND length(trim(${field('placa')}))>0 AND CAST(${field('precio_dia')} AS REAL)>0
    AND (${field('ubicacion_actual_id')} IS NULL OR EXISTS (
      SELECT 1 FROM locations AS base WHERE base.id=${field('ubicacion_actual_id')}
      AND json_extract(base.data,'$.activo')=1 AND json_extract(base.data,'$.eliminado') IS NOT 1
    ))`;
}
