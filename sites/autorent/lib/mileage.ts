export const mileageMessage = 'Ingresa un kilometraje entero de 0 a 999.999 km.';
export const mileageIncreaseMessage = 'El nuevo kilometraje debe ser mayor que el último registrado.';

export function formatMileage(value: string | number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function mileageInputDigits(value: string): string | null {
  const raw = value.trim();
  if (/^\d{0,6}$/.test(raw)) return raw;
  if (/^\d{1,3}[.,]\d{3}$/.test(raw)) return raw.replace(/[.,]/g, '');
  return null;
}

export function parseMileage(value: unknown): number | null {
  if (typeof value === 'string' && /^[0-9]{1,6}$/.test(value.trim())) value = Number(value);
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999999
    ? value : null;
}
