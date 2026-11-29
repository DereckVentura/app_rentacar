'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import {MessageCircle, X} from 'lucide-react';
import {chatWords, findChatAnswer, type KnowledgeEntry} from '../lib/chat-knowledge';
import type {VehicleReference} from '../lib/vehicle-specs';
import {chatDateRange} from '../lib/chat-dates';
import {helpAnswer} from '../lib/chat-help';
import {travelLink} from '../lib/chat-travel';
import {rangeIsReserved, localDay, type Period} from '../lib/availability';
import {dateLabel} from './reservation-review';

type Row = Record<string,any>;
type Api = (path:string,method?:string,body?:Row)=>Promise<Row>;
type LinkAction = 'crear'|'modificar'|'disponibilidad';
type Message = {from:'cliente'|'asistente'; text:string; action?:LinkAction; source?:string; sourceLabel?:string};
type ChangeInput = {inicio:string; fin:string; entrega_id:number; devolucion_id:number};
type ChangeQuote = {input:ChangeInput; revision:string; total:string; dias:number};

const starter:Message={from:'asistente',text:'Hola. Puedo ayudarte con el alquiler de vehículos, consultar disponibilidad o guiarte para crear y modificar una reserva.'};
const defaults:KnowledgeEntry[]=[
  {id:'licencia',pregunta:'¿Necesito licencia para alquilar?',respuesta:'Para solicitar una reserva, adjunta el frente y el reverso de tu licencia de conducir. Debe estar vigente durante todo el alquiler.',claves:'licencia documento requisitos fotos',publicada:true},
  {id:'pago',pregunta:'¿Dónde están los datos para el pago?',respuesta:'El formulario de reserva muestra los datos de pago configurados por Rent a Car Molina.',claves:'pago pagar banco transferencia',publicada:true},
];
const timeInput=(date:string)=>new Date(Date.parse(date)-6*3600000).toISOString().slice(0,16);
const title=(v:Row)=>[v.marca.nombre,v.modelo.nombre,v.ficha.color].filter(Boolean).join(' · ');
const calendarDate=new Intl.DateTimeFormat('es-SV',{dateStyle:'long',timeZone:'UTC'});

export function CustomerChat({api,vehicles,places,account,phone,legalVersion,onLegal,onLogin,onBook,onChanged}:{
  api:Api; vehicles:Row[]; places:Row[]; account?:string; phone?:string; legalVersion?:string; onLegal:(id:string)=>void;
  onLogin:()=>void; onBook:(v:Row)=>void; onChanged:(r:Row)=>void;
}){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const [thread,setThread]=useState<Message[]>([starter]),[draft,setDraft]=useState('');
  const [action,setAction]=useState<LinkAction|null>(null),[rows,setRows]=useState<Row[]>([]);
  const [edit,setEdit]=useState<Row|null>(null),[proposal,setProposal]=useState<ChangeQuote|null>(null);
  const [error,setError]=useState(''),[status,setStatus]=useState('');
  const end=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
  const activeVehicles=vehicles.filter(v=>v.reservable&&v.publicado!==false&&v.estado_operativo==='disponible');
  useEffect(()=>{
    if(open)input.current?.focus();
  },[open]);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[thread,busy]);
  function close(){setOpen(false);setAction(null);setError('');setStatus('');setEdit(null);setProposal(null);}
  const answer=(text:string,action?:LinkAction,source?:string,sourceLabel?:string)=>setThread(items=>[...items,{from:'asistente',text,action,source,sourceLabel}]);

  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const text=draft.trim();
    if(!text||busy)return;
    const asksAvailability=action==='disponibilidad'||thread.at(-1)?.action==='disponibilidad';
    setDraft('');setAction(null);setError('');setStatus('');setThread(items=>[...items,{from:'cliente',text}]);setBusy(true);
    const words=new Set(chatWords(text));
    const has=(pattern:RegExp)=>[...words].some(word=>pattern.test(word));
    try{
      if(has(/^reprogram/)||has(/^(modific|edit|cambi)/)&&has(/^(reserv|fecha)/)){
        answer('Puedes cambiar las fechas y los puntos de una reserva futura. Los cambios se envían a administración para validarlos.','modificar');return;
      }
      const travel=travelLink(text);
      if(travel&&!has(/^(disponib|reserv|alquil|combustible|gasolina)/)){
        answer(travel.text,undefined,travel.url,travel.label);return;
      }
      const range=chatDateRange(text);
      const availabilityIntent=has(/^(disponib|libre|fecha|ocupad)/);
      if(availabilityIntent||(range&&(asksAvailability||has(/^(vehicul|carro|auto|camioneta|alquil|reserv)/)||/\b(del|desde|entre)\s/i.test(text)))){
        if(!range){
          answer('Dime el rango de fechas, por ejemplo «del 10 al 21 de enero», o consulta horas específicas.','disponibilidad');return;
        }
        if('problem' in range){answer(range.problem,'disponibilidad');return;}
        const query=new URLSearchParams({
          inicio:range.start+'T00:00:00-06:00',fin:range.afterEnd+'T00:00:00-06:00',limit:'100',
        });
        const first=await api('/vehicles?'+query.toString());
        const rest=await Promise.all(Array.from({length:first.pagination.totalPages-1},(_,i)=>api('/vehicles?'+query.toString()+'&page='+(i+2))));
        const available=[first,...rest].flatMap(page=>page.vehicles as Row[])
          .filter(v=>v.reservable&&v.estado_operativo==='disponible'&&Number(v.precio_dia)>0);
        const start=calendarDate.format(new Date(range.start)),end=calendarDate.format(new Date(range.end));
        const period=range.start===range.end?`Para el ${start}`:`Del ${start} al ${end}, ambos incluidos`;
        answer(available.length
          ? `${period}, estos vehículos están libres durante todo el período:\n${available.map(v=>`• ${title(v)} — $${v.precio_dia} por día`).join('\n')}`
          : `${period}, ningún vehículo está libre durante todo el período. Puedes preguntarme por otras fechas.`);
        return;
      }
      if(has(/^reservar$/)||has(/^(crea|agend|apart|solicitar)/)&&has(/^(reserv|auto|carro|vehicul)/)){
        answer('Elige un vehículo para abrir el formulario de reserva.','crear');return;
      }
      const asksFuel=has(/^(gasolina|combustible|rendimiento|consum|galon)/);
      const asksSpecs=has(/^(ficha|especificacion|caracteristica|motor|cilindr|traccion)/);
      if(asksFuel||asksSpecs){
        const line=' '+chatWords(text).join(' ')+' ';
        const mentions=(label:string)=>Boolean(label)&&line.includes(' '+chatWords(label).join(' ')+' ');
        const matching=vehicles.filter(v=>v.publicado!==false&&mentions(v.modelo.nombre));
        const specific=matching.filter(v=>mentions(v.ficha.color??''));
        const ride=specific[0]??matching.find(v=>activeVehicles.includes(v))??matching[0];
        if(!ride){answer('Indica el modelo de la flota para consultar su ficha o consumo.');return;}
        if(specific.length>1||!specific.length&&new Set(matching.map(v=>v.modelo.nombre+' '+v.anio)).size>1){
          answer('¿De cuál vehículo necesitas los datos? '+matching.map(v=>title(v)+' '+v.anio).join(', ')+'.');return;
        }
        const measured=Number(ride.ficha.km_por_galon);
        const distance=Number(text.match(/(\d{1,5}(?:[.,]\d+)?)\s*km\b/i)?.[1]?.replace(',','.'));
        const {references}=asksFuel&&distance>0&&measured>0
          ?{references:[] as VehicleReference[]}
          :await api('/chat/vehicles/'+ride.id) as {references:VehicleReference[]};
        const link=references[0]?'https://www.fueleconomy.gov/feg/Find.do?action=sbs&'+
          references.slice(0,4).map((ref,i)=>'id'+(i+1)+'='+encodeURIComponent(ref.id)).join('&'):undefined;
        const label='FuelEconomy.gov · EPA y DOE';
        const model=title(ride)+' '+ride.anio;
        const rates=references.filter(ref=>/gasoline|diesel/i.test(ref.fuel)&&ref.mpg>0).map(ref=>ref.mpg*1.609344);
        if(asksFuel&&distance>0&&(measured>0||rates.length)){
          const counts=measured>0?[distance/measured]:rates.map(rate=>distance/rate);
          const min=Math.min(...counts),max=Math.max(...counts);
          const range=(low:number,high:number,decimals:number)=>low.toFixed(decimals)===high.toFixed(decimals)
            ?low.toFixed(decimals):low.toFixed(decimals)+'–'+high.toFixed(decimals);
          const {fuel}=await api('/chat/fuel');
          const price=fuel&&Number(fuel.price)>0?' y USD '+range(min*fuel.price,max*fuel.price,2):'';
          answer(`Para ${distance} km en ${model}, estima ${range(min,max,1)} galones${price}. `+
            (measured>0?'Cálculo con el rendimiento registrado para la unidad.':'Referencia combinada para versiones de EE. UU. El consumo real puede variar.'),
            undefined,link,label);
          return;
        }
        if(!references.length){answer('No encontré una ficha compatible en FuelEconomy.gov para '+model+'.');return;}
        const drives:Record<string,string>={'Front-Wheel Drive':'delantera','Rear-Wheel Drive':'trasera',
          'All-Wheel Drive':'integral','4-Wheel Drive':'4×4','Part-time 4-Wheel Drive':'4×4 conectable'};
        const fuels:Record<string,string>={'Regular Gasoline':'gasolina regular','Premium Gasoline':'gasolina premium','Diesel':'diésel'};
        const specs=[...new Set(references.map(ref=>`${ref.liters} L, ${ref.cylinders} cilindros, ${fuels[ref.fuel]??ref.fuel}, tracción ${drives[ref.drive]??ref.drive}`))].join(' · ');
        const consumption=rates.length?` Rendimiento combinado de referencia: ${Math.round(Math.min(...rates))}`+
          (Math.round(Math.min(...rates))===Math.round(Math.max(...rates))?'':`–${Math.round(Math.max(...rates))}`)+
          ' km/galón.':'';
        answer(`${model}. Versiones de referencia para EE. UU.: ${specs}.${consumption}`+
          (asksFuel?' Indica cuántos kilómetros recorrerás para estimar los galones.':''),undefined,link,label);
        return;
      }
      if(has(/^(precio|tarifa|catalogo|vehiculo|autos?).*/)){
        answer(activeVehicles.length?activeVehicles.map(v=>`${title(v)} — $${v.precio_dia} por día`).join('\n'):'No hay vehículos habilitados para reservar en este momento.','crear');return;
      }
      if(has(/^(ubicacion|sucursal|oficina).*/)){
        answer(places.length?places.map(p=>`${p.nombre} — ${p.direccion}`).join('\n'):'Consulta con Rent a Car Molina para coordinar el punto de entrega.');return;
      }
      const managed=await api('/chat/knowledge');
      const match=findChatAnswer(text,managed.entries)??findChatAnswer(text,defaults);
      if(match){answer(match.respuesta);return;}
      const help=helpAnswer(text);
      if(help){answer(help);return;}
      const inScope=has(/^(alquil|autorent|reserv|deposit|licencia|vehicul|ubicacion|notific|cuenta|viaj|turis|paseo|visitar|conocer|playa|destino|clima|pronostico|llover|lluvia|ruta|manejo)/);
      if(!inScope){answer('Puedo ayudarte con AutoRent y viajes en carro por El Salvador.');return;}
      if(has(/^(visitar|turis|playa|destino|viaj|conocer|paseo)/)){
        const {result}=await api('/chat/travel','POST',{pregunta:text});
        if(result){answer(result.text,undefined,result.url);return;}
      }
      void api('/chat/unanswered','POST',{pregunta:text}).catch(()=>{});
      answer(phone?`No encontré esa información. Puedes consultar con Rent a Car Molina al ${phone}.`:'No encontré esa información. Consulta con Rent a Car Molina.');
    }catch(e){answer((e as Error).message);}
    finally{setBusy(false);}
  }

  async function choose(next:LinkAction){
    setAction(next);setError('');setStatus('');setEdit(null);setProposal(null);
    if(next!=='modificar'||account!=='cliente')return;
    setBusy(true);
    try{
      const first=await api('/reservations?vista=activas&limit=100');
      const rest=await Promise.all(Array.from({length:first.pagination.totalPages-1},(_,i)=>api('/reservations?vista=activas&limit=100&page='+(i+2))));
      setRows([first,...rest].flatMap(data=>data.reservations)
        .filter(r=>['pendiente','lista_para_aprobar','confirmada'].includes(r.estado)&&Date.parse(r.inicio_utc)>Date.now()));
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }

  async function checkAvailability(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setStatus('');setError('');
    const fields=new FormData(event.currentTarget),v=activeVehicles.find(row=>String(row.id)===fields.get('vehiculo'));
    const start=fields.get('inicio')+'-06:00',endTime=fields.get('fin')+'-06:00';
    try{
      if(!v||!(Date.parse(start)>Date.now()&&Date.parse(endTime)>Date.parse(start)))throw Error('Ingresa dos fechas futuras en orden.');
      if(Date.parse(endTime)-Date.parse(start)>90*86400000)throw Error('El alquiler puede durar hasta 90 días.');
      const {periods}=await api('/vehicles/'+v.id+'/availability');
      setStatus(rangeIsReserved(start,endTime,periods as Period[])
        ? 'El vehículo ya está reservado en parte de ese período.'
        : 'El vehículo está disponible en ese período. Puedes iniciar una reserva para confirmar el precio.');
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }

  async function quoteChange(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!edit)return;
    setBusy(true);setProposal(null);setError('');
    const fields=new FormData(event.currentTarget);
    const input={inicio:fields.get('inicio')+'-06:00',fin:fields.get('fin')+'-06:00',
      entrega_id:Number(fields.get('entrega')),devolucion_id:Number(fields.get('devolucion'))};
    try{
      const data=await api('/reservations/'+edit.id+'/change-quote','POST',input);
      setProposal({input,revision:data.revision,total:data.total,dias:data.dias_cobrados});
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }

  async function confirmChange(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!edit||!proposal||busy)return;
    const fields=new FormData(event.currentTarget);
    setBusy(true);setError('');
    try{
      const {reservation}=await api('/reservations/'+edit.id+'/change','PATCH',{
        ...proposal.input,revision:proposal.revision,total:proposal.total,
        aceptacion:{version:legalVersion,privacidad:fields.get('privacidad')==='on',terminos:fields.get('terminos')==='on'},
      });
      setAction(null);setEdit(null);setProposal(null);
      answer(`La reserva ${reservation.codigo} se actualizó y quedó pendiente de validación.`);
      onChanged(reservation);
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }

  return <div className="customer-chat">
    {!open?<button type="button" className="button gold chat-launch" onClick={()=>setOpen(true)}><MessageCircle size={19} aria-hidden="true"/>Chat de AutoRent</button>:
      <section className="chat-panel" aria-label="Chat de AutoRent">
        <header className="chat-header"><h2>Chat de AutoRent</h2><button type="button" className="icon-button" aria-label="Cerrar chat" onClick={close}><X size={18} aria-hidden="true"/></button></header>
        <div className="chat-thread" role="log" aria-label="Conversación">
          {thread.map((m,i)=><div className={`chat-message chat-message-${m.from}`} key={i}>
            <span>{m.text}</span>
            {m.source&&<p><a href={m.source} rel="noreferrer" target="_blank">{m.sourceLabel??'Wikipedia'}</a>
              {!m.sourceLabel&&<> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noreferrer" target="_blank">CC BY-SA</a></>}
            </p>}
            {m.action&&<button type="button" className="text-button" disabled={busy} onClick={()=>void choose(m.action!)}>Continuar</button>}
          </div>)}
          <div ref={end}/>
        </div>
        <div className="chat-tools">
          <div className="chat-actions">
            <button type="button" className="button outline small" disabled={busy} onClick={()=>void choose('disponibilidad')}>Disponibilidad</button>
            <button type="button" className="button outline small" disabled={busy} onClick={()=>void choose('crear')}>Crear reserva</button>
            <button type="button" className="button outline small" disabled={busy} onClick={()=>void choose('modificar')}>Modificar reserva</button>
          </div>
          {action==='crear'&&<div className="chat-reservations">
            {activeVehicles.length?activeVehicles.map(v=><button type="button" className="button outline small" key={v.id} onClick={()=>{close();onBook(v);}}>{title(v)} · ${v.precio_dia}/día</button>):<p>No hay vehículos habilitados para reservar.</p>}
          </div>}
          {action==='disponibilidad'&&(activeVehicles.length?<form onSubmit={checkAvailability}>
            <label>Vehículo<select name="vehiculo" required>{activeVehicles.map(v=><option value={v.id} key={v.id}>{title(v)}</option>)}</select></label>
            <div className="form-grid"><label>Recogida<input name="inicio" type="datetime-local" min={localDay()+'T00:00'} required/></label>
              <label>Devolución<input name="fin" type="datetime-local" min={localDay()+'T00:00'} required/></label></div>
            <p>Horas de El Salvador</p><button className="button gold small" disabled={busy}>Consultar fechas</button>
          </form>:<p>No hay vehículos habilitados para reservar.</p>)}
          {action==='modificar'&&(account!=='cliente'?
            <p>{account?'Usa una cuenta cliente para modificar tus reservas.':<button type="button" className="button outline small" onClick={()=>{close();onLogin();}}>Ingresar para modificar</button>}</p>
            :edit?<div>
              <p><strong>{edit.codigo}</strong> · {edit.vehiculo_nombre}</p>
              <form key={edit.id} onSubmit={quoteChange} onChange={()=>setProposal(null)} aria-busy={busy}>
                <fieldset className="chat-change-fields" disabled={busy}>
                <div className="form-grid"><label>Recogida<input name="inicio" type="datetime-local" defaultValue={timeInput(edit.inicio_utc)} required/></label>
                  <label>Devolución<input name="fin" type="datetime-local" defaultValue={timeInput(edit.fin_utc)} required/></label>
                  <label>Punto de entrega<select name="entrega" defaultValue={edit.pickup} required>{places.map(p=><option value={p.id} key={p.id}>{p.nombre}</option>)}</select></label>
                  <label>Punto de devolución<select name="devolucion" defaultValue={edit.dropoff} required>{places.map(p=><option value={p.id} key={p.id}>{p.nombre}</option>)}</select></label></div>
                <button className="button outline small">Cotizar cambios</button>
                </fieldset>
              </form>
              {proposal&&<form className="chat-confirm" onSubmit={confirmChange}>
                <p><strong>Total actualizado ${proposal.total}</strong> · {proposal.dias} día(s). La reserva volverá a revisión.</p>
                <div className="control-row">
                  <button type="button" className="text-button" onClick={()=>onLegal('privacidad')}>Aviso de privacidad</button>
                  <button type="button" className="text-button" onClick={()=>onLegal('terminos')}>Condiciones de uso</button>
                </div>
                <label className="checkbox-label"><input type="checkbox" name="privacidad" required/>He leído el aviso de privacidad</label>
                <label className="checkbox-label"><input type="checkbox" name="terminos" required/>Acepto las condiciones de uso</label>
                <button className="button gold small" disabled={busy}>Confirmar cambios</button>
              </form>}
            </div>:<div className="chat-reservations">
              {busy?<p role="status">Consultando tus reservas…</p>:rows.length?rows.map(row=>
                <button type="button" className="button outline small" key={row.id} onClick={()=>{setEdit(row);setProposal(null);setError('');}}>{row.codigo} · {row.vehiculo_nombre} · {dateLabel(row.inicio_utc)}</button>
              ):<p>No tienes reservas futuras que se puedan modificar.</p>}
            </div>)}
          {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
        </div>
        <form className="chat-compose" onSubmit={send}>
          <input ref={input} aria-label="Mensaje para AutoRent" placeholder="Escribe tu pregunta" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={500}/>
          <button className="button gold small" disabled={!draft.trim()||busy}>Enviar</button>
        </form>
      </section>}
  </div>;
}
