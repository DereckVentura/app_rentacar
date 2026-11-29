import {localDay} from './availability';

const months='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const monthNames=months.join('|');
const writtenDate=`\\d{1,2}(?:\\s+(?:de\\s+)?(?:${monthNames})(?:\\s+(?:del?\\s+)?\\d{4})?)?`;
const endpoint=`(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{4})?|${writtenDate})`;
const rangePattern=new RegExp(`\\b(${endpoint})\\s*(?:al|hasta|hasra|a|y|[-–—])\\s*(?:el\\s+)?(${endpoint})\\b`);
const dayMs=86_400_000;

function readDay(value:string) {
  const iso=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(iso)return {year:Number(iso[1]),month:Number(iso[2]),day:Number(iso[3])};

  const numeric=value.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/);
  if(numeric)return {day:Number(numeric[1]),month:Number(numeric[2]),year:numeric[3]?Number(numeric[3]):undefined};

  const parts=value.split(' ');
  const month=months.findIndex(name=>parts.includes(name))+1;
  const year=parts.find(part=>/^\d{4}$/.test(part));
  return {day:Number(parts[0]),month:month||undefined,year:year?Number(year):undefined};
}

function dayStamp(year:number,month:number,day:number) {
  const date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
  return date.getTime();
}

type ChatDateRange =
  | {start:string; end:string; afterEnd:string}
  | {problem:string};

export function chatDateRange(message:string,now=Date.now()):ChatDateRange|null{
  const text=message.toLowerCase().replace(/\bsetiembre\b/g,'septiembre').replace(/\s+/g,' ');
  const found=text.match(rangePattern);
  if(!found)return null;
  const first=readDay(found[1]),last=readDay(found[2]);
  const startMonth=first.month??last.month,endMonth=last.month??first.month;
  if(startMonth===undefined||endMonth===undefined)return {problem:'¿De qué mes son esas fechas? Por ejemplo, del 10 al 21 de enero.'};
  if(/\b(?:a las|desde las|hasta las|\d{1,2}:\d{2})\b/.test(text))return {problem:'Para consultar horas específicas, usa el formulario de disponibilidad.'};

  const today=localDay(now),currentYear=Number(today.slice(0,4));
  const monthDay=startMonth*100+first.day;
  const todayMonthDay=Number(today.slice(5,7))*100+Number(today.slice(8,10));
  const crossesYear=endMonth<startMonth?1:0;
  const startYear=first.year??(last.year===undefined?currentYear+Number(monthDay<todayMonthDay):last.year-crossesYear);
  const endYear=last.year??startYear+crossesYear;
  const from=dayStamp(startYear,startMonth,first.day),to=dayStamp(endYear,endMonth,last.day);
  if(from===null||to===null||endYear>=9999)return {problem:'Alguna fecha no existe. Revisa el día, el mes y el año.'};
  if(to<from)return {problem:'La fecha de devolución debe ser el mismo día o después de la recogida.'};
  const asDate=(time:number)=>new Date(time).toISOString().slice(0,10);
  const start=asDate(from);
  if(start<today)return {problem:'La fecha de recogida ya pasó. Indícame fechas futuras.'};
  if(to-from>=90*dayMs)return {problem:'El alquiler puede durar hasta 90 días. Indícame un período más corto.'};
  return {start,end:asDate(to),afterEnd:asDate(to+dayMs)};
}
