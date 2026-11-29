'use client';
import {useState,type FormEvent} from 'react';
type Row=Record<string,any>;
type Api=(p:string,m?:string,b?:Row)=>Promise<Row>;
export function ReservationRemoval({api,onRemoved}:{api:Api;onRemoved:()=>void}){
 const [query,setQuery]=useState<Row|null>(null),[preview,setPreview]=useState<Row|null>(null);
 const [message,setMessage]=useState(''),[download,setDownload]=useState(false),[busy,setBusy]=useState(false);
 const [confirm,setConfirm]=useState(''),[reinforcement,setReinforcement]=useState('');
 const path='/admin/reservations/removal';
 async function calculate(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setBusy(true);setMessage('');setPreview(null);setDownload(false);setConfirm('');setReinforcement('');
  const filters=Object.fromEntries(new FormData(e.currentTarget));
  try{setPreview(await api(path,'POST',filters));setQuery(filters);}
  catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 }
 function exportCsv(){
  if(!preview?.count)return;
  const cell=(value:unknown)=>'"'+String(value??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
  const rows=preview.rows.map((r:Row)=>[r.id,r.codigo,r.inicio,r.fin,r.estado,r.total].map(cell).join(','));
  const url=URL.createObjectURL(new Blob(['\uFEFFid,codigo,inicio,fin,estado,total\r\n'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='autorent-respaldo-reservas.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);setDownload(true);
 }
 async function remove(){
  if(!query||!preview||busy)return;
  setBusy(true);setMessage('');
  try{const result=await api(path,'DELETE',{...query,proof:preview.proof,descarga:download,confirmacion:confirm,refuerzo:reinforcement});
   setPreview(null);setMessage('Reservas eliminadas: '+result.removed);onRemoved();}
  catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 }
 const phrase=preview?.december?'CONFIRMO ELIMINAR DESDE DICIEMBRE':'ELIMINAR';
 const paid=query?.estado==='pagada';
 return <details><summary>Limpiar reservas</summary>
  <form onSubmit={calculate}>
   <div className="form-grid">
    <label>Estado<select name="estado"><option value="vencida">Expiradas</option><option value="denegada">Denegadas</option><option value="cancelada">Canceladas</option><option value="pagada">Pagadas</option></select></label>
    <label>Desde<input type="date" name="desde"/></label><label>Hasta<input type="date" name="hasta"/></label>
   </div>
   <button className="button outline small" disabled={busy}>Ver vista previa</button>
  </form>
  {preview&&<p role="status">Se eliminarán {preview.count} reservas.</p>}
  {preview&&preview.count>0&&<div>
   <button type="button" className="button outline small" onClick={exportCsv}>Descargar respaldo CSV</button>
   <label>Escribe {phrase}<input value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
   {paid&&<label>Escribe ELIMINAR PAGADAS<input value={reinforcement} onChange={e=>setReinforcement(e.target.value)}/></label>}
   <button type="button" className="button outline danger small" disabled={busy||!download||confirm!==phrase||paid&&reinforcement!=='ELIMINAR PAGADAS'} onClick={()=>void remove()}>Eliminar {preview.count} reservas</button>
  </div>}
  {message&&<p role="status">{message}</p>}
 </details>;
}
