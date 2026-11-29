export const phoneCountries = [
  {code:'SV', name:'El Salvador', prefix:'+503', min:8, max:8},
  {code:'GT', name:'Guatemala', prefix:'+502', min:8, max:8},
  {code:'HN', name:'Honduras', prefix:'+504', min:8, max:8},
  {code:'NI', name:'Nicaragua', prefix:'+505', min:8, max:8},
  {code:'CR', name:'Costa Rica', prefix:'+506', min:8, max:8},
  {code:'PA', name:'Panamá', prefix:'+507', min:7, max:8},
  {code:'BZ', name:'Belice', prefix:'+501', min:7, max:7},
  {code:'MX', name:'México', prefix:'+52', min:10, max:10},
  {code:'US', name:'Estados Unidos y Canadá', prefix:'+1', min:10, max:10},
  {code:'ES', name:'España', prefix:'+34', min:9, max:9},
] as const;

export function normalizedPhone(input: unknown) {
  if (typeof input !== 'string') return null;
  const value = input.trim().replace(/[ ().-]/g, '');
  const international = /^\d{8}$/.test(value) ? '+503' + value : value;
  if (!/^\+[1-9]\d{7,14}$/.test(international)) return null;
  const country = phoneCountries.find(item => international.startsWith(item.prefix));
  if (country) {
    const length = international.length - country.prefix.length;
    if (length < country.min || length > country.max) return null;
  }
  return international;
}
