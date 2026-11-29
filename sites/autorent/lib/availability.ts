export type Period = { inicio_utc: string; fin_utc: string };
export const reservedMessage = 'Las fechas seleccionadas ya están reservadas. Elige otras fechas.';
export const localDay = (time = Date.now()) => new Date(time - 6 * 3600000).toISOString().slice(0, 10);
const dayMillis = 86400000;
const minute = 60000;
const dayStart = (day:string) => Date.parse(day+'T00:00:00-06:00');
const wallTime = (instant:number) => new Date(instant-6*3600000).toISOString().slice(11,16);
export function bookingInstant(value:unknown) {
  if (typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  const day=value.slice(0,10), midnight=new Date(day+'T00:00:00Z');
  if (!Number.isFinite(midnight.getTime())||midnight.toISOString().slice(0,10)!==day) return NaN;
  return Date.parse(value);
}
export function dayIsReserved(day: string, periods: Period[]) {
  const start = dayStart(day);
  return periods.some(p => Date.parse(p.inicio_utc) < start + dayMillis && Date.parse(p.fin_utc) > start);
}
export function dayFullyReserved(day: string, periods: Period[]) {
  return freeWindows(day,periods).length===0;
}
export function freeWindows(day:string,periods:Period[]) {
  const start=dayStart(day), end=start+dayMillis;
  let cursor=start;
  const free:[number,number][]=[];
  const busy=periods.map(p=>[Date.parse(p.inicio_utc),Date.parse(p.fin_utc)])
    .filter(([from,to])=>from<end&&to>start&&to>from).sort(([a],[b])=>a-b);
  for(const [from,to] of busy){
    if(from>cursor)free.push([cursor,from]);
    cursor=Math.max(cursor,to);
    if(cursor>=end)break;
  }
  if(cursor<end)free.push([cursor,end]);
  return free;
}
export function freeWindowLabel(day:string,periods:Period[]) {
  if (!dayIsReserved(day,periods)) return '';
  const start=dayStart(day);
  const label=(time:number,from:boolean)=>{
    const value=(from?Math.ceil:Math.floor)((time-start)/60000);
    return `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
  };
  return freeWindows(day,periods).filter(([from,to])=>Math.ceil(from/60000)<Math.floor(to/60000))
    .map(([from,to])=>`${label(from,true)}–${label(to,false)}`).join(', ');
}
export function rangeIsReserved(start: string, end: string, periods: Period[]) {
  return periods.some(p => Date.parse(p.inicio_utc) < Date.parse(end) && Date.parse(p.fin_utc) > Date.parse(start));
}

export function pickupTime(day:string,periods:Period[],now=Date.now(),preferred='09:00') {
  const nextMinute = (Math.floor(now/minute)+1)*minute;
  const preferredTime = Date.parse(`${day}T${preferred}-06:00`);
  const windows = freeWindows(day,periods)
    .map(([from,to])=>[Math.max(Math.ceil(from/minute)*minute,nextMinute),Math.floor(to/minute)*minute])
    .filter(([from,to])=>from<to);
  if (windows.some(([from,to])=>preferredTime>=from&&preferredTime<to)) return preferred;
  const window = windows.find(([,to])=>to>preferredTime);
  if (window) return wallTime(Math.max(window[0],preferredTime));
  return windows.length ? wallTime(windows[0][0]) : '';
}

export function returnTime(day:string,pickup:string,periods:Period[],preferred='09:00') {
  const start = Date.parse(pickup+'-06:00');
  const midnight = dayStart(day);
  const earliest = Math.max(midnight,start+minute);
  const nextBooking = periods.reduce((limit,p)=>Date.parse(p.fin_utc)>start
    ? Math.min(limit,Date.parse(p.inicio_utc)) : limit,Infinity);
  const latest = Math.min(midnight+dayMillis-minute,Math.floor(nextBooking/minute)*minute);
  if (!Number.isFinite(start)||earliest>latest) return '';
  const preferredTime = Date.parse(`${day}T${preferred}-06:00`);
  const target = preferredTime<earliest && day===pickup.slice(0,10) ? start+60*minute : preferredTime;
  return wallTime(Math.min(latest,Math.max(earliest,target)));
}
