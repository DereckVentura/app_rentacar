'use client';
import { FormEvent, useState } from 'react';

type Row = Record<string, any>;
const labels:Record<string,string> = {
  pendiente:'Pendiente',en_revision:'En revisión',lista_para_aprobar:'En revisión',confirmada:'Confirmada',pagada:'Pagada',
  en_curso:'En curso',completada:'Alquiler finalizado',denegada:'Denegada',denegada_automatica:'Denegada automáticamente',
  vencida:'Expirada',cancelada:'Cancelada',
};
export const bookingLabel = (value:string) => labels[value] ?? value.replaceAll('_',' ');
export const canReview = (value:string) => ['pendiente','en_revision','confirmada','denegada_automatica'].includes(value);
export const dateLabel = (value:string) => new Intl.DateTimeFormat('es-SV',{dateStyle:'medium',timeZone:'America/El_Salvador'}).format(new Date(value));

export function ReservationDecision({reservation,api,onSaved}: {reservation:Row;api:(p:string,m?:string,b?:Row)=>Promise<Row>;onSaved:()=>Promise<void>}) {
  const [denying,setDenying]=useState(false),[reason,setReason]=useState(''),[working,setWorking]=useState(false),[error,setError]=useState('');
  const [verified,setVerified]=useState(false);
  async function save(action:'validate'|'deny'|'review'|'paid'|'extend',e?:FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if(action==='deny'&&!reason.trim()){setError('Escribe el motivo de la denegación.');return;}
    if(!window.confirm('¿Aplicar el cambio a '+reservation.codigo+'?'))return;
    const extra=action==='extend'?window.prompt('Minutos adicionales'):null;
    if(action==='extend'&&!extra)return;
    setWorking(true);setError('');
    try{await api(`/admin/reservations/${reservation.id}/${action}`,'POST',{motivo:reason.trim(),datos_verificados:verified,minutos:Number(extra)});await onSaved();}
    catch(e){setError((e as Error).message);}finally{setWorking(false);}
  }
  if(!canReview(reservation.estado))return null;
  if(reservation.estado==='confirmada')return <div className="reservation-decision">
   {!reservation.comprobante_vigente&&<p>En espera del comprobante del cliente.</p>}
   <div className="control-row">
    <button type="button" className="button gold small" disabled={working||!reservation.comprobante_vigente} onClick={()=>void save('paid')}>Marcar pagada</button>
    {reservation.vence_en&&Date.parse(reservation.vence_en)>Date.parse(reservation.servidor_utc)&&<button type="button" className="button outline small" disabled={working} onClick={()=>void save('extend')}>Ampliar plazo</button>}
   </div>
   {error&&<p role="alert">{error}</p>}
  </div>;
  return <div className="reservation-decision">
    <label className="checkbox-label"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/>Datos verificados</label>
    <div className="control-row">
      {reservation.estado==='pendiente'&&<button type="button" className="button outline small" disabled={working} onClick={()=>void save('review')}>Iniciar revisión</button>}
      <button type="button" className="button gold small" disabled={working||!verified} onClick={()=>void save('validate')}>Confirmar reserva</button>
      <button type="button" className="button outline danger small" disabled={working} onClick={()=>setDenying(!denying)} aria-expanded={denying}>Denegar reserva</button>
    </div>
    {denying&&<form className="deny-reservation" onSubmit={e=>void save('deny',e)}>
      <div className="control-row">{['Documento inválido','Licencia vencida','Foto borrosa'].map(preset=><button type="button" key={preset} className="button outline small" onClick={()=>setReason(preset)}>{preset}</button>)}</div>
      <label>Motivo de denegación<textarea autoFocus rows={3} maxLength={400} value={reason} onChange={e=>setReason(e.target.value)} required/></label>
      <button className="button outline danger small" disabled={working}>Confirmar denegación</button>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
