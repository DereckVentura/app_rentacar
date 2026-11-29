export const licenseHolderError = 'Escribe el nombre del titular usando solo letras y espacios.';

export function normalizedLicenseHolder(value: unknown) {
  if (typeof value !== 'string' || /[^\p{L}\p{M} ]/u.test(value)) return null;
  const name = value.normalize('NFC').trim();
  if (name.length > 180 || !/^(?:\p{L}\p{M}*)+(?: +(?:\p{L}\p{M}*)+)*$/u.test(name)) return null;
  return name;
}
