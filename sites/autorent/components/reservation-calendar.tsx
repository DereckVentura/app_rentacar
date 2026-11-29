'use client';
import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {dayFullyReserved,dayIsReserved,freeWindowLabel,localDay,pickupTime,returnTime,type Period} from '../lib/availability';

export function ReservationCalendar({periods,value,onChange,disabled=false,rangeStart='',rangeEnd='',returning=false,pickup=''}: {
  periods:Period[];value:string;onChange:(day:string)=>void;disabled?:boolean;rangeStart?:string;rangeEnd?:string;returning?:boolean;pickup?:string;
}) {
  const now = Date.now(), today = localDay(now), latest = localDay(now+730*86400000);
  const firstDay = returning && rangeStart > today ? rangeStart : today;
  const [month,setMonth] = useState(()=>(value||firstDay).slice(0,7));
  useEffect(()=>{setMonth((value||firstDay).slice(0,7));},[value,firstDay]);
  const first = new Date(month+'-01T12:00:00Z');
  const count = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const hours = value ? freeWindowLabel(value,periods) : '';
  function move(delta:number) {
    setMonth(new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+delta,1)).toISOString().slice(0,7));
  }
  return <div className="reservation-calendar">
    <div className="calendar-heading">
      <button type="button" aria-label="Mes anterior" disabled={month<=firstDay.slice(0,7)} onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
      <span aria-live="polite">{first.toLocaleDateString('es-SV',{month:'long',year:'numeric',timeZone:'UTC'})}</span>
      <button type="button" aria-label="Mes siguiente" disabled={month>=latest.slice(0,7)} onClick={()=>move(1)}><ChevronRight size={18}/></button>
    </div>
    <div className="calendar-days">
      {['D','L','M','M','J','V','S'].map((day,index)=><span key={'w'+index}>{day}</span>)}
      {Array.from({length:first.getUTCDay()},(_,index)=><span key={'s'+index}/>)}
      {Array.from({length:count},(_,index)=>{
        const day = month+'-'+String(index+1).padStart(2,'0');
        const full = dayFullyReserved(day,periods);
        const midnight = Date.parse(day+'T00:00:00-06:00');
        const checkoutAtMidnight = returning && !periods.some(p=>Date.parse(p.inicio_utc)<midnight&&Date.parse(p.fin_utc)>midnight);
        const blocked = full&&!checkoutAtMidnight;
        const timeUnavailable = returning ? pickup && !returnTime(day,pickup,periods) : !pickupTime(day,periods,now);
        const partial = !blocked&&dayIsReserved(day,periods);
        const selected = value===day;
        const classes = [blocked?'booked':'',partial?'partial':'',rangeStart&&rangeEnd&&rangeStart<=day&&day<=rangeEnd?'in-range':'',selected?'chosen':''].join(' ');
        return <button type="button" key={day} disabled={disabled||blocked||Boolean(timeUnavailable)||day<firstDay||day>latest}
          aria-label={day+(blocked?' · Reservado':partial?' · Disponibilidad por horas':'')} aria-pressed={selected}
          className={classes} onClick={()=>onChange(day)}>{index+1}</button>;
      })}
    </div>
    <small>{hours?`Horarios libres: ${hours}`:'Los días con un punto tienen horarios ocupados.'}</small>
  </div>;
}
