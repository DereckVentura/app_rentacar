export const mileageMessage = 'Ingresa un kilometraje entero de 0 a 999.999 km.';

export function parseMileage(value: unknown): number | null {
  if (typeof value === 'string' && /^[0-9]{1,6}$/.test(value.trim())) value = Number(value);
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999999
    ? value : null;
}
