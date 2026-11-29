'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';

type Row = Record<string, any>;
type Api = (path:string,method?:string,body?:Row)=>Promise<Row>;

export function ReservationCountdown({deadline,serverNow,onExpire}: {deadline:string;serverNow:string;onExpire:()=>void}) {
  const [remaining,setRemaining]=useState(()=>Math.max(0,Date.parse(deadline)-Date.parse(serverNow)));
  const callback=useRef(onExpire);callback.current=onExpire;
  useEffect(()=>{
    const end=performance.now()+Math.max(0,Date.parse(deadline)-Date.parse(serverNow));
    let sent=false;
    const tick=()=>{const left=Math.max(0,end-performance.now());setRemaining(left);if(!left&&!sent){sent=true;callback.current();}};
    tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);
  },[deadline,serverNow]);
  const seconds=Math.ceil(remaining/1000);
  const clock=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  return <div className="booking-countdown" role="timer" aria-label="Tiempo restante para depositar"><span>Plazo para depositar</span><strong>{clock}</strong><small>{seconds?'Tiempo para hacer el depósito.':'Plazo vencido. Actualizando la reserva.'}</small></div>;
}

const paymentFields = [['banco','Banco',100],['titular','Titular de la cuenta',160],['numero_cuenta','Número de cuenta',80],['tipo_cuenta','Tipo de cuenta',80]] as const;

export function PaymentDetails({api}: {api:Api}) {
  const [payment,setPayment]=useState<Row|null>(null),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
  useEffect(()=>{let live=true;api('/payment-details').then(d=>{if(live){setPayment(d.payment);setLoaded(true);}}).catch(()=>{if(live)setError('No se pudieron cargar los datos de pago.');});return()=>{live=false;};},[]);
  return <div className="payment-details"><h3>Datos para el pago</h3>{error?<p role="alert">{error}</p>:payment?<><dl>{paymentFields.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{payment[key]}</dd></div>)}</dl>{payment.instrucciones&&<p>{payment.instrucciones}</p>}</>:<p>{loaded?'La empresa todavía no ha agregado su cuenta de pago.':'Consultando datos de pago…'}</p>}</div>;
}

export function AdminSettings({api,onSaved}: {api:Api;onSaved:()=>Promise<void>}) {
  const [locations,setLocations]=useState<Row[]>([]),[payment,setPayment]=useState<Row|null>(null);
  const [minutes,setMinutes]=useState<number|null>(null),[editing,setEditing]=useState<Row|null>(null);
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [expired,setExpired]=useState<Row[]|null>(null);
  async function refresh(){const [l,p,s]=await Promise.all([api('/admin/locations'),api('/payment-details'),api('/reservation-settings')]);setLocations(l.locations);setPayment(p.payment??{});setMinutes(s.minutos);}
  useEffect(()=>{refresh().catch(e=>setMessage(e.message));},[]);
  useEffect(()=>{
    let live=true;
    api('/admin/expired-reservations').then(result=>{if(live)setExpired(result.reservations);}).catch(()=>{});
    return()=>{live=false;};
  },[]);
  async function change(path:string,method:string,fields?:Row){
    setBusy(true);setMessage('');
    try{await api(path,method,fields);await refresh();await onSaved();setMessage('Cambios guardados.');return true;}
    catch(e){setMessage((e as Error).message);return false;}finally{setBusy(false);}
  }
  async function save(e:FormEvent<HTMLFormElement>,section:'location'|'payment'|'settings'){
    e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));
    if(section==='location'){
      const path=editing?.id?`/admin/locations/${editing.id}`:'/admin/locations';
      const coords=String(fields.punto).match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
            if(!coords){setMessage('Pega la latitud y longitud separadas por una coma.');return;}
            if(await change(path,editing?.id?'PUT':'POST',{...fields,latitud:coords[1],longitud:coords[2],activo:fields.activo==='si'}))setEditing(null);
    }else await change(section==='payment'?'/admin/payment-details':'/admin/reservation-settings','PUT',fields);
  }
  return <div className="admin-settings">
    <section><h2>Plazo para depositar</h2><p>El plazo nuevo se aplica a las próximas confirmaciones.</p>
      {minutes!==null&&<form key={minutes} onSubmit={e=>void save(e,'settings')}><label>Minutos para depositar<input name="minutos" defaultValue={minutes} type="number" min={1} max={1440} required/></label><button className="button gold small" disabled={busy}>Guardar plazo</button></form>}
    </section>
    {expired&&<section><details><summary>Reservas expiradas ({expired.length})</summary>{expired.map(row=><div className="admin-row" key={row.codigo}><div><h3>{row.codigo} · {row.cliente}</h3><p>{row.vehiculo} · {new Date(row.inicio).toLocaleDateString('es-SV',{timeZone:'America/El_Salvador'})} a {new Date(row.fin).toLocaleDateString('es-SV',{timeZone:'America/El_Salvador'})}</p></div></div>)}</details></section>}
    <section><h2>Datos de pago</h2>
      {payment&&<form key={JSON.stringify(payment)} onSubmit={e=>void save(e,'payment')}><div className="form-grid">{paymentFields.map(([key,label,max])=><label key={key}>{label}<input name={key} defaultValue={payment[key]} maxLength={max} required/></label>)}</div><label>Instrucciones de pago<textarea name="instrucciones" maxLength={1000} rows={3} defaultValue={payment.instrucciones||''}/></label><button className="button gold small" disabled={busy}>Guardar datos de pago</button></form>}
    </section>
    <section><h2>Puntos de entrega</h2>
      {locations.map(l=><div className="admin-row" key={l.id}><div><h3>{l.nombre}</h3><p>{l.direccion} · {l.activo?'Activo':'Inactivo'}</p></div><div className="control-row"><button type="button" className="button outline small" disabled={busy} onClick={()=>setEditing(l)}>Editar</button><button type="button" className="text-button" disabled={busy} onClick={async()=>{if(window.confirm(`¿Eliminar el punto ${l.nombre}?`)&&await change(`/admin/locations/${l.id}`,'DELETE')&&editing?.id===l.id)setEditing(null);}}>Eliminar</button></div></div>)}
      <button type="button" className="button outline small" onClick={()=>setEditing({tipo:'punto_autorizado',activo:true})}>Agregar punto</button>
      {editing&&<form key={editing.id||"new"} onSubmit={e=>void save(e,"location")}>
      <label>Nombre<input name="nombre" defaultValue={editing.nombre||""} maxLength={120} required/></label>
      <p>Elige un punto en <a href="https://www.google.com/maps/@?api=1&map_action=map&center=13.3369%2C-87.8439" target="_blank" rel="noreferrer">Google Maps</a> y copia sus coordenadas.</p>
      <label>Punto del mapa<input name="punto" placeholder="13.3369, -87.8439" defaultValue={editing.latitud==null?"":[editing.latitud,editing.longitud].join(", ")} required/></label>
      <label>Estado<select name="activo" defaultValue={editing.activo?"si":"no"}><option value="si">Activo</option><option value="no">Inactivo</option></select></label>
      <details><summary>Más opciones</summary><label>Ciudad<input name="ciudad" defaultValue={editing.ciudad||""} maxLength={120}/></label>
      <label>Tipo<select name="tipo" defaultValue={editing.tipo}><option value="sucursal">Sucursal</option><option value="punto_autorizado">Punto autorizado</option></select></label>
      <label>Dirección<input name="direccion" defaultValue={editing.direccion||""} maxLength={300}/></label>
      <label>Indicaciones<textarea name="indicaciones" defaultValue={editing.indicaciones??""} maxLength={600}/></label></details>
      <button className="button gold small" disabled={busy}>Guardar ubicación</button> <button type="button" className="text-button" onClick={()=>setEditing(null)}>Cerrar edición</button></form>}
    </section>{message&&<p role="status">{message}</p>}
  </div>;
}
