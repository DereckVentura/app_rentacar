'use client';
import {useCallback,useEffect,useState} from 'react';
import {Bell,BellRing,Check,Maximize2,Trash2,X} from 'lucide-react';
import {disableBrowserPush,enableBrowserPush,refreshBrowserPush} from '../lib/browser-push';

type Row=Record<string,any>;
type Api=(path:string,method?:string,body?:Row)=>Promise<Row>;
const date=new Intl.DateTimeFormat('es-SV',{dateStyle:'medium',timeStyle:'short',timeZone:'America/El_Salvador'});

export function NoticeCenter({api,onOpen,onUnread,compact=false,onExpand,onClose}:{
  api:Api;onOpen:(code:string)=>void;onUnread:(count:number)=>void;
  compact?:boolean;onExpand?:()=>void;onClose?:()=>void;
}) {
  const [rows,setRows]=useState<Row[]>([]),[unread,setUnread]=useState(0),[filter,setFilter]=useState('todas');
  const [page,setPage]=useState(1), [pages,setPages]=useState(1);
  const [key,setKey]=useState<string|null>(null),[active,setActive]=useState(false);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[status,setStatus]=useState(''),[error,setError]=useState('');
  const listPath=`/notifications?limit=${compact?4:20}&page=${page}${filter==='todas'?'':'&filter='+filter}`;
  const update=useCallback((data:Row)=>{
    setRows(data.notifications);
    setPages(data.pagination.totalPages);
    setUnread(data.unread);
    onUnread(data.unread);
  },[onUnread]);
  useEffect(()=>{
    let live=true;
    const refresh=()=>api(listPath).then(data=>{if(live)update(data);}).catch(failure=>{if(live)setError(failure.message);})
      .finally(()=>{if(live)setLoading(false);});
    void refresh();
    const timer=setInterval(refresh,20000);
    return()=>{live=false;clearInterval(timer);};
  },[api,listPath,update]);
  useEffect(()=>{
    if(compact)return;
    let live=true;
    api('/notifications/push').then(data=>{if(live)setKey(data.publicKey);}).catch(()=>{});
    refreshBrowserPush(api).then(value=>{if(live)setActive(value);}).catch(()=>{});
    return()=>{live=false;};
  },[api,compact]);
  async function configure() {
    setBusy(true);setError('');setStatus('');
    try {
      if(active) await disableBrowserPush(api);
      else await enableBrowserPush(api,key);
      setStatus(active?'Avisos desactivados en este dispositivo.':'Avisos activados en este dispositivo.');
      setActive(!active);
    } catch(failure) {setError((failure as Error).message);}
    finally {setBusy(false);}
  }
  async function action(path:string,method='POST',reservation?:Row) {
    setError('');
    try {
      await api('/notifications'+path,method,method==='POST'?{}:undefined);
      if(reservation){onUnread(Math.max(0,unread-(reservation.read_at?0:1)));onOpen(reservation.codigo);return;}
      const data=await api(listPath);
      update(data);
      if(page>data.pagination.totalPages)setPage(data.pagination.totalPages);
    } catch(failure) {setError((failure as Error).message);}
  }
  const empty=filter==='todas'?'Aquí aparecerán los avisos de tus reservas.':'No hay avisos con este filtro.';
  return <section id={compact?'header-notices':undefined} aria-label="Notificaciones" className={compact?'header-panel notice-preview':'section interior notice-center'}>
    <div className="row-between notice-heading">
      {compact?<h2>Notificaciones</h2>:<h1 className="page-title">Notificaciones</h1>}
      {compact&&<button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar notificaciones"><X size={18}/></button>}
    </div>
    {!compact&&<div className="notice-settings">
      <BellRing size={22} aria-hidden="true"/>
      <div><h2>Avisos del dispositivo</h2><p>Recibe novedades aunque AutoRent esté cerrado.</p></div>
      <button className="button outline small" type="button" disabled={busy} onClick={()=>void configure()}>{active?'Desactivar':'Activar'}</button>
    </div>}
    {(!compact||unread>0)&&<div className="control-row notice-controls">
      {!compact&&<label>Mostrar<select value={filter} onChange={event=>{setFilter(event.target.value);setPage(1);setLoading(true);}}>
        <option value="todas">Todas</option><option value="nuevas">No leídas</option>
        <option value="reserva">Reservas</option><option value="deposito">Depósitos</option>
        <option value="recordatorio">Recordatorios</option>
      </select></label>}
      <button className="text-button" type="button" disabled={!unread} onClick={()=>void action('/read')}>Marcar todas como leídas</button>
    </div>}
    <div className="notice-list" aria-busy={loading}>
      {loading?<p role="status">Cargando avisos…</p>:rows.length===0?<p>{empty}</p>:rows.map(row=>
        <article className={`notice-item ${row.read_at?'':'notice-unread'}`} key={row.id}>
          <Bell size={17} aria-hidden="true"/>
          <div><h3>{row.titulo}</h3><p>{row.mensaje}</p><time dateTime={row.creado_en}>{date.format(new Date(row.creado_en))}</time></div>
          <div className="notice-item-actions">
            {row.reserva_id!=null&&<button className="text-button" type="button" onClick={()=>void action('/'+row.id+'/read','POST',row)}>Ver reserva</button>}
            {!row.read_at&&<button type="button" className="icon-button" aria-label={'Marcar como leído: '+row.titulo} onClick={()=>void action('/'+row.id+'/read')}><Check size={17}/></button>}
            {!compact&&<button type="button" className="icon-button" aria-label={'Quitar '+row.titulo} onClick={()=>void action('/'+row.id,'DELETE')}><Trash2 size={16}/></button>}
          </div>
        </article>)}
    </div>
    {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
    {compact?<button type="button" className="button outline small full" onClick={onExpand}><Maximize2 size={16}/>Ver todas las notificaciones</button>:
      <>
        {pages>1&&<div className="control-row reservation-pages">
          <button type="button" className="button outline small" disabled={page<=1||loading} onClick={()=>{setPage(page-1);setLoading(true);}}>Anterior</button>
          <span>Página {page} de {pages}</span>
          <button type="button" className="button outline small" disabled={page>=pages||loading} onClick={()=>{setPage(page+1);setLoading(true);}}>Siguiente</button>
        </div>}
        <details><summary>Instalar AutoRent</summary><p>En iPhone, abre AutoRent en Safari, pulsa Compartir y elige Agregar a pantalla de inicio. En Android, usa la opción de instalación del navegador.</p></details>
      </>}
  </section>;
}
