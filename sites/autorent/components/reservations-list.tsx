'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Copy, Eye, MapPin, Trash2, Upload } from 'lucide-react';
import { PaymentDetails, ReservationCountdown } from './booking-settings';
import { bookingLabel, canReview, dateLabel, ReservationDecision } from './reservation-review';
import { ReservationRemoval } from './reservation-removal';
import { ReservationFeedback } from './reservation-feedback';
import { canvasPhoto, imageCanvas } from '../lib/browser-photos';
import { formatMileage, mileageIncreaseMessage, mileageInputDigits, mileageMessage, parseMileage } from '../lib/mileage';
import { MileageInput } from './mileage-input';

type Row = Record<string, any>;
type Api = (path:string,method?:string,body?:Row)=>Promise<Row>;
type VehicleOption = {id:number;marca:string;modelo:string;placa:string|null;color:string|null};

export function ReservationsList({admin,api,onReview,onReceipt,onNotice,revision,initialSearch='',initialVehicle=''}: {
  admin:boolean;api:Api;onReview:(row:Row)=>void;onReceipt:(row:Row)=>void;onNotice:(message:string)=>void;
  revision:number;initialSearch?:string;initialVehicle?:string;
}) {
  const [rows,setRows]=useState<Row[]>([]),[search,setSearch]=useState(initialSearch),[page,setPage]=useState(1),[pages,setPages]=useState(1);
  const [vehicle,setVehicle]=useState(initialVehicle),[vehicleOptions,setVehicleOptions]=useState<VehicleOption[]>([]),[vehicleError,setVehicleError]=useState('');
  const [expired,setExpired]=useState(false);
  const [onlyOpen,setOnlyOpen]=useState(false);
  const [history,setHistory]=useState(false);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
  const [uploadingReceipt,setUploadingReceipt]=useState<number|null>(null);
  const [mileageReservation,setMileageReservation]=useState<number|null>(null);
  const refresh=()=>setReload(n=>n+1);
  async function uploadReceipt(id:number,file:File){
    setUploadingReceipt(id);
    setBusy(true);
    try{
      const jpg=await canvasPhoto(await imageCanvas(file,1600),'comprobante.jpg');
      const response=await fetch('/api/v1/reservations/'+id+'/receipt',{method:'PUT',body:jpg});
      const result=await response.json() as Row;
      if(!response.ok)throw Error(result.error?.message||'No se pudo guardar el comprobante.');
      setRows(current=>current.map(row=>row.id===id?{...row,receipt_submitted_at:result.data.receipt_submitted_at,comprobante_vigente:true}:row));
      onNotice('Comprobante adjuntado correctamente. Administración revisará tu depósito.');refresh();
    }catch(e){onNotice((e as Error).message);}
    finally{setBusy(false);setUploadingReceipt(null);}
  }
  useEffect(()=>{
    let live=true;
    api('/reservations/vehicles').then(data=>{
      if(live){setVehicleOptions(data.vehicles);setVehicleError('');}
    }).catch(()=>{if(live)setVehicleError('No se pudo cargar el filtro de vehículos.');});
    return()=>{live=false;};
  },[api,revision,admin]);
  useEffect(()=>{
    let live=true;
    async function fetchRows(){
      const view=expired?'estado=vencida':history?'vista=historial':onlyOpen?'vista=activas':initialSearch?'':'vista=sin_vencidas';
      const vehicleQuery=vehicle?`&vehiculo_id=${encodeURIComponent(vehicle)}`:'';
      try{const result=await api(`/reservations?page=${page}&buscar=${encodeURIComponent(search)}&${view}${vehicleQuery}`);if(live){setRows(result.reservations);setPages(result.pagination.totalPages);setError('');if(result.pagination.totalPages<page)setPage(result.pagination.totalPages);}}
      catch(e){if(live)setError((e as Error).message);}finally{if(live)setLoading(false);}
    }
    const debounce=setTimeout(fetchRows,search?200:0),timer=setInterval(fetchRows,15000);
    return()=>{live=false;clearTimeout(debounce);clearInterval(timer);};
  },[api,search,vehicle,page,revision,reload,expired,onlyOpen,history,initialSearch]);

  function showView(view:'reservas'|'vencidas'|'historial') {
    setExpired(view==='vencidas');setHistory(view==='historial');setOnlyOpen(false);setPage(1);
  }

  async function action(r:Row, operation:'cancel'|'checkout'|'return', entry='') {
    let body:Row={};
    if(operation==='cancel') {if(!window.confirm(`¿Cancelar la reserva ${r.codigo}?`))return;}
    else {
      const km=parseMileage(mileageInputDigits(entry));
      if(km===null){onNotice(mileageMessage);return;}
      const previous=Math.max(r.kilometraje_actual??-1,r.km_salida??-1);
      if(km<=previous){onNotice(mileageIncreaseMessage);return;}
      const verified=operation==='checkout'&&r.documento?window.confirm('¿Confirmas que la licencia es válida?'):undefined;
      if(verified===false)return;
      body={kilometraje:km,ubicacion_id:operation==='checkout'?r.pickup:r.dropoff,
        licencia_valida:verified};
    }
    setBusy(true);
    try{await api(`${operation==='cancel'?'':'/admin'}/reservations/${r.id}/${operation}`,'POST',body);setMileageReservation(null);refresh();onNotice('Reserva actualizada.');}
    catch(e){onNotice((e as Error).message);refresh();}finally{setBusy(false);}
  }
  async function remove(r:Row) {
    const consequence=r.estado==='pagada'?' Se liberarán las fechas.':'';
    if(busy||!window.confirm(`¿Eliminar definitivamente la reserva ${r.codigo}?${consequence}`))return;
    setBusy(true);
    try{await api(`/admin/reservations/${r.id}`,'DELETE',{estado:r.estado});onNotice('Reserva eliminada.');}
    catch(e){onNotice((e as Error).message);}
    finally{refresh();setBusy(false);}
  }
  return <section className="section interior">
    <h1 className="page-title">{admin?'Reservas y alquileres':'Mis reservas'}</h1>
    {admin&&<ReservationRemoval api={api} onRemoved={refresh}/>}
    <div className="control-row" role="group" aria-label="Vista de reservas">
      <button type="button" className={`button ${!expired&&!history?'gold':'outline'} small`} aria-pressed={!expired&&!history} onClick={()=>showView('reservas')}>Reservas</button>
      <button type="button" className={`button ${expired?'gold':'outline'} small`} aria-pressed={expired} onClick={()=>showView('vencidas')}>Vencidas</button>
      <button type="button" className={`button ${history?'gold':'outline'} small`} aria-pressed={history} onClick={()=>showView('historial')}>Historial</button>
      {!expired&&!history&&<button type="button" className="button outline small" aria-pressed={onlyOpen} onClick={()=>{setOnlyOpen(!onlyOpen);setPage(1);setLoading(true);}}>{onlyOpen?'Mostrar cerradas':'Solo activas'}</button>}
    </div>
    <div className="reservation-filters">
      <label>Reservas por vehículo<select value={vehicle} onChange={e=>{setVehicle(e.target.value);setPage(1);setLoading(true);}}>
        <option value="">Todos los vehículos</option>
        {vehicle&&!vehicleOptions.some(unit=>String(unit.id)===vehicle)&&<option value={vehicle}>Unidad {vehicle}</option>}
        {vehicleOptions.map(unit=><option key={unit.id} value={unit.id}>{[unit.marca,unit.modelo].filter(Boolean).join(' ')} · {unit.placa||[unit.color,`Unidad ${unit.id}`].filter(Boolean).join(' · ')}</option>)}
      </select></label>
      <label>Buscar por {admin?'código o nombre del cliente':'código de reserva'}<input type="search" placeholder={admin?'Ej. AR-123 o María':'Ej. AR-123'} value={search} maxLength={120} onChange={e=>{setSearch(e.target.value);setPage(1);setLoading(true);}}/></label>
    </div>
    {vehicleError&&<p role="status">{vehicleError}</p>}
    {error&&<p role="alert">{error}</p>}
    {loading?<p role="status">Consultando reservas…</p>:rows.length===0&&!error?<div className="empty">{vehicle?'No hay reservas para este vehículo con los filtros seleccionados.':search?'No se encontraron reservas para esa búsqueda.':'Todavía no hay reservas.'}</div>:<div className="reservation-grid">{rows.map(r=><article className="reservation-card" key={r.id}>
      <div className="row-between"><span className={`status status-${r.estado}`}>{bookingLabel(r.estado)}</span><button type="button" className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(r.codigo);onNotice('Código copiado.');}catch{onNotice(r.codigo);}}}>{r.codigo}<Copy size={15}/></button></div>
      {admin&&<h2 className="reservation-customer">{r.cliente_nombre||'Cliente'}</h2>}
      <h3>{r.vehiculo_nombre} <small>{r.color}</small></h3>
      <h4 className="booked-days-title">Días reservados</h4>
      <div className="control-row booked-days"><span><CalendarDays size={16}/> {dateLabel(r.inicio_utc)}</span><span>{dateLabel(r.fin_utc)}</span></div>
      <p><MapPin size={16}/>{[r.entrega_nombre,r.devolucion_nombre].filter(Boolean).join(' → ')}</p>
      <div className="row-between"><b className="reservation-total">${r.total}</b><span>{r.unidades_cobradas} {r.unidades_cobradas===1?'día':'días'}</span></div>
      {r.review_note&&<p className="reservation-notice" role="status">{r.review_note}</p>}
      {r.estado==='completada'&&<ReservationFeedback reservation={r} admin={admin} api={api} onSaved={refresh}/>}
      {r.vence_en&&!r.comprobante_vigente&&<><ReservationCountdown deadline={r.vence_en} serverNow={r.servidor_utc} onExpire={refresh}/>{!admin&&<PaymentDetails api={api}/>}</>}
      {(r.receipt_submitted_at||(!admin&&r.estado==='confirmada'))&&<section className="reservation-receipt" aria-label="Comprobante del depósito">
        <h4>Comprobante del depósito</h4>
        {r.comprobante_vigente&&<p className="receipt-success"><CheckCircle2 size={18} aria-hidden="true"/>{r.estado==='confirmada'?'Comprobante adjuntado. Depósito pendiente de revisión.':'Comprobante adjuntado.'}</p>}
        {!admin&&r.estado==='confirmada'&&!r.comprobante_vigente&&<p>Adjunta una foto del comprobante. Es obligatorio para confirmar el pago.</p>}
        {r.receipt_submitted_at&&<button type="button" className="button outline small" onClick={()=>onReceipt(r)}><Eye size={18} aria-hidden="true"/>{r.comprobante_vigente?'Ver comprobante':'Ver comprobante anterior'}</button>}
        {!admin&&r.estado==='confirmada'&&(!r.deposit_due_at||Date.parse(r.deposit_due_at)>Date.parse(r.servidor_utc))&&<label className="button gold small receipt-upload">
          <Upload size={18} aria-hidden="true"/>
          {uploadingReceipt===r.id?'Adjuntando…':r.comprobante_vigente?'Reemplazar comprobante':'Adjuntar comprobante'}
          <input type="file" accept="image/*" disabled={busy} required={!r.comprobante_vigente} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadReceipt(r.id,file);e.target.value='';}}/>
        </label>}
      </section>}
      <div className="control-row">
        {r.documento&&<button type="button" className="button outline small" onClick={()=>onReview(r)}>{admin?'Revisar licencia':'Ver mi licencia'}</button>}
        {['pendiente','en_revision','confirmada','pagada'].includes(r.estado)&&<button type="button" className="button outline small" disabled={busy} onClick={()=>void action(r,'cancel')}>Cancelar reserva</button>}
      </div>
      {admin&&!r.documento&&canReview(r.estado)&&<ReservationDecision reservation={r} api={api} onSaved={async()=>{refresh();onNotice('Reserva actualizada.');}}/>}
      {admin&&r.documento&&r.estado==='confirmada'&&<ReservationDecision reservation={r} api={api} onSaved={async()=>{refresh();onNotice('Reserva actualizada.');}}/>}
      {admin&&['vencida','denegada','cancelada','pagada'].includes(r.estado)&&
       <button type="button" className="icon-button danger" disabled={busy}
        aria-label={`Eliminar reserva ${r.codigo}`} title="Eliminar reserva" onClick={()=>void remove(r)}>
        <Trash2 size={19} aria-hidden="true"/>
       </button>}
      {admin&&r.telefono&&<p><a href={'tel:'+r.telefono}>Llamar</a> · <a href={'https://wa.me/'+r.telefono.replace(/\D/g,'')} target="_blank" rel="noreferrer">WhatsApp</a></p>}
      {admin&&(['pagada','en_curso'].includes(r.estado)||(r.estado==='confirmada'&&!r.confirmed_at))&&(
        mileageReservation===r.id?<form onSubmit={event=>{
          event.preventDefault();
          const reading=String(new FormData(event.currentTarget).get('kilometraje')??'');
          void action(r,r.estado==='en_curso'?'return':'checkout',reading);
        }}>
          <label>Kilometraje {r.estado==='en_curso'?'de regreso':'de salida'} (máx. 999.999 km)
            {(r.kilometraje_actual??r.km_salida)!=null&&<small>Último registrado: {formatMileage(Math.max(r.kilometraje_actual??0,r.km_salida??0))} km</small>}
            <MileageInput required/>
          </label>
          <button type="submit" className="button gold small" disabled={busy}>Guardar kilometraje</button>
          <button type="button" className="button outline small" disabled={busy} onClick={()=>setMileageReservation(null)}>Volver</button>
        </form>:<button type="button" className="button outline small" disabled={busy} onClick={()=>setMileageReservation(r.id)}>
          {r.estado==='en_curso'?'Registrar devolución':'Registrar entrega'}
        </button>
      )}
    </article>)}</div>}
    {pages>1&&<div className="control-row reservation-pages"><button type="button" className="button outline small" disabled={page<=1||loading} onClick={()=>{setLoading(true);setPage(page-1);}}>Anterior</button><span>Página {page} de {pages}</span><button type="button" className="button outline small" disabled={page>=pages||loading} onClick={()=>{setLoading(true);setPage(page+1);}}>Siguiente</button></div>}
  </section>;
}
