'use client';
import { useCallback, useEffect, useRef, useState, FormEvent } from 'react';
import { CalendarDays, MapPin, SlidersHorizontal, X, Check, CarFront, Download, ShieldCheck, Smartphone, Settings2, LogIn, LogOut, ChevronLeft, ChevronRight, Bell, UserRound } from 'lucide-react';
import { PaymentDetails, AdminSettings } from '../components/booking-settings';
import { FleetCarousel, VehicleEditor } from '../components/fleet-controls';
import { ReservationsList } from '../components/reservations-list';
import { bookingLabel, dateLabel, ReservationDecision } from '../components/reservation-review';
import { ReservationCalendar } from '../components/reservation-calendar';
import { PasswordField } from '../components/password-field';
import { PasswordRecovery } from '../components/password-recovery';
import { DriverLicense, PrivateLicense } from '../components/driver-license';
import { FooterFaq } from '../components/footer-faq';
import { AccountV3, GoogleButton } from '../components/account-v3';
import { NoticeCenter } from '../components/notice-center';
import { HeaderPopover } from '../components/header-popover';
import { PhoneField } from '../components/phone-field';
import { currentPushSubscription, refreshBrowserPush } from '../lib/browser-push';
import { normalizedPhone } from '../lib/phone';
import { pickupTime, rangeIsReserved, reservedMessage, returnTime, type Period } from '../lib/availability';
type J=Record<string,any>;

const money=(v:any)=>v==null?'Tarifa por confirmar':`$${v} / día`;
const title=(v:J)=>`${v.marca.nombre} ${v.modelo.nombre}`;
async function api(path:string,method='GET',body?:J,key?:string){try{const r=await fetch('/api/v1'+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json() as J;if(!r.ok)throw Object.assign(Error(d.error?.message||'No se pudo completar la operación.'),{code:d.error?.code});return d.data;}catch(e){if(e instanceof TypeError)throw Error('No hay conexión con AutoRent. Revisa tu red e intenta nuevamente.');throw e;}}

export default function AutoRent(){
 const bookingAfterLogin=useRef<J|null>(null);
 const availabilityRequest=useRef(0);
 const [recover,setRecover]=useState(false),[loginEmail,setLoginEmail]=useState('');
 const mainContent=useRef<HTMLElement>(null);
 const [receipt,setReceipt]=useState<J|null>(null),[receiptError,setReceiptError]=useState(false);
 const [selectedVehicle,setSelectedVehicle]=useState('');
 const [headerPanel,setHeaderPanel]=useState<'avisos'|'perfil'|null>(null);
 const closeHeaderPanel=useCallback(()=>setHeaderPanel(null),[]);
 const [phone,setPhone]=useState(''),[phoneConfirmed,setPhoneConfirmed]=useState(false),[searchCode,setSearchCode]=useState(''),[unread,setUnread]=useState(0);
 const [periods,setPeriods]=useState<Period[]>([]),[availabilityReady,setAvailabilityReady]=useState(false),[availabilityError,setAvailabilityError]=useState(''),[driverDocument,setDriverDocument]=useState<J|null>(null),[review,setReview]=useState<J|null>(null);
 const [page,setPage]=useState('flota'),[vehicles,setVehicles]=useState<J[]>([]),[places,setPlaces]=useState<J[]>([]),[user,setUser]=useState<J|null>(null),[login,setLogin]=useState(false),[register,setRegister]=useState(false),[detail,setDetail]=useState<J|null>(null),[photo,setPhoto]=useState(0),[reserve,setReserve]=useState<J|null>(null),[quote,setQuote]=useState<J|null>(null),[reservationRevision,setReservationRevision]=useState(0),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[brand,setBrand]=useState(''),[color,setColor]=useState(''),[tariff,setTariff]=useState(''),[point,setPoint]=useState(0),[content,setContent]=useState<J|null>(null),[acceptedPrivacy,setAP]=useState(false),[acceptedTerms,setAT]=useState(false),[legal,setLegal]=useState<J|null>(null),[dates,setDates]=useState({inicio:'',fin:'',entrega_id:'1',devolucion_id:'1'}),[editing,setEditing]=useState<J|null>(null);

 async function load(role=user?.rol){try{const path=role==='administrador'?'/admin/vehicles':'/vehicles';const [first,l,c]=await Promise.all([api(path+'?limit=100'),api('/locations'),api('/content')]);const rest=await Promise.all(Array.from({length:first.pagination.totalPages-1},(_,i)=>api(path+'?limit=100&page='+(i+2))));setVehicles([first,...rest].flatMap(b=>b.vehicles));setPlaces(l.locations);setPoint(p=>Math.min(p,Math.max(0,l.locations.length-1)));setContent(c);}catch(e){setNotice((e as Error).message);}}
 useEffect(()=>{localStorage.removeItem('autorent-session');api('/auth/me').then(r=>{setUser(r.user);return load(r.user.rol);}).catch(()=>load());},[]);
 useEffect(()=>{if(notice){const id=setTimeout(()=>setNotice(''),7000);return()=>clearTimeout(id);}},[notice]);
 useEffect(()=>{if(!login){bookingAfterLogin.current=null;setRecover(false);setLoginEmail('');}},[login]);

 useEffect(()=>{
  if(!login&&!detail&&!reserve&&!editing&&!legal&&!review&&!receipt)return;
  const previous=document.activeElement as HTMLElement|null;
  const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
  const dialogs=document.querySelectorAll<HTMLElement>('[role="dialog"]'),dialog=dialogs[dialogs.length-1];
  const focusable=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button:enabled,input:enabled:not([hidden]):not([type=hidden]),select:enabled,textarea:enabled,a[href],summary')||[]).filter(el=>el.getClientRects().length>0);
  focusable()[0]?.focus({preventScroll:true});
  function keydown(e:KeyboardEvent){
   if(e.key==='Escape'){if(receipt)setReceipt(null);else if(legal)setLegal(null);else if(editing)setEditing(null);else if(review)setReview(null);else if(reserve)setReserve(null);else if(detail)setDetail(null);else if(recover)setRecover(false);else setLogin(false);}
   if(e.key==='Tab'){const elements=focusable(),first=elements[0],last=elements[elements.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}
  }
  document.addEventListener('keydown',keydown);return()=>{document.removeEventListener('keydown',keydown);document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[login,detail,reserve,editing,legal,review,receipt,recover]);
 useEffect(()=>{if("serviceWorker" in navigator)void navigator.serviceWorker.register("/sw.js").catch(()=>{});},[]);
 useEffect(()=>{
  if(!user?.id){setUnread(0);return;}
  let live=true;
  const refresh=()=>api('/notifications?limit=1').then(data=>{if(live)setUnread(data.unread);}).catch(()=>{});
  void refresh();
  void refreshBrowserPush(api).catch(()=>{});
  window.addEventListener('focus',refresh);
  const timer=setInterval(refresh,20000);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[user?.id]);
 useEffect(()=>{
  const badge=navigator as Navigator&{setAppBadge?:(count:number)=>Promise<void>;clearAppBadge?:()=>Promise<void>};
  if(unread>0)void badge.setAppBadge?.(unread).catch(()=>{});
  else void badge.clearAppBadge?.().catch(()=>{});
 },[unread]);
 useEffect(()=>{if(user?.id){const params=new URLSearchParams(window.location.search);if(params.has('avisos')){const code=params.get('reserva');if(code)setSearchCode(code);setPage(code?'reservas':'avisos');window.history.replaceState(null,'',window.location.pathname);}}},[user?.id]);
 function reservations(code='',vehicle=''){setSearchCode(code);setSelectedVehicle(vehicle);setHeaderPanel(null);if(!user){setRegister(false);setLogin(true);return;}setReservationRevision(n=>n+1);setPage('reservas');window.scrollTo({top:0});}
 function openReserve(v:J,account=user){if(!account){bookingAfterLogin.current=v;setDetail(null);setRegister(false);setLogin(true);return;}if(account.rol==='administrador'){setNotice('Usa una cuenta Cliente para reservar.');return;}setPhone(account.telefono||"");setPhoneConfirmed(false);setReserve(v);setQuote(null);setDriverDocument(null);setAvailabilityReady(false);setAvailabilityError('');setDates({inicio:'',fin:'',entrega_id:String(places[0]?.id||''),devolucion_id:String(places[0]?.id||'')});setAP(false);setAT(false);setDetail(null);}
 async function refreshAvailability(id:number){
  const request=++availabilityRequest.current;
  try{
   const data=await api(`/vehicles/${id}/availability`);
   if(request!==availabilityRequest.current)return;
   setPeriods(data.periods);setAvailabilityReady(true);setAvailabilityError('');
  }catch(e){
   if(request!==availabilityRequest.current)return;
   setAvailabilityError((e as Error).message);
  }
 }
 useEffect(()=>{if(reserve){void refreshAvailability(reserve.id);const timer=setInterval(()=>refreshAvailability(reserve.id),30000);return()=>{availabilityRequest.current++;clearInterval(timer);};}},[reserve?.id]);
 function changePage(p:string){setHeaderPanel(null);if(p==='reservas'){reservations();return;}setPage(p);window.scrollTo({top:0});}
 function openAccountPage(p:'avisos'|'cuenta'){changePage(p);mainContent.current?.focus({preventScroll:true});}
 function openReceipt(row:J){setReceiptError(false);setReceipt(row);}
 const published=vehicles.filter(v=>v.publicado!==false);
 const brands=Array.from(new Set(published.map(v=>v.marca.nombre))).sort();
 const colors=Array.from(new Set(published.map(v=>v.ficha.color).filter(Boolean))).sort();
 const filtered=published.filter(v=>(!brand||v.marca.nombre===brand)&&(!color||v.ficha.color===color)&&(!tariff||(tariff==='reservable'?v.reservable:!v.reservable)));
 const consent=()=>({version:content?.version,privacidad:acceptedPrivacy,terminos:acceptedTerms});
 function legalChecks(){return <div className="consents"><p>Lee los documentos antes de confirmar. </p><div className="legal-links">{content?.documents.map((d:J)=><button type="button" key={d.id} onClick={()=>setLegal(d)}>{d.titulo}</button>)}</div><label><input type="checkbox" checked={acceptedPrivacy} onChange={e=>setAP(e.target.checked)} required/>He leído el aviso de privacidad</label><label><input type="checkbox" checked={acceptedTerms} onChange={e=>setAT(e.target.checked)} required/>Acepto las condiciones de uso</label></div>;}
 function selectBookingDay(day:string,returning:boolean){
  setDates(current=>{
   const preferred=(returning?current.fin:current.inicio).slice(11)||'09:00';
   if(returning){
    const time=current.inicio?returnTime(day,current.inicio,periods,preferred):preferred;
    return {...current,fin:time?day+'T'+time:''};
   }
   const time=pickupTime(day,periods,Date.now(),preferred);
   if(!time)return current;
   const inicio=day+'T'+time;
   if(!current.fin)return {...current,inicio};
   const endDay=current.fin.slice(0,10);
   const endTime=returnTime(endDay,inicio,periods,current.fin.slice(11));
   return {...current,inicio,fin:endTime?endDay+'T'+endTime:''};
  });
  setQuote(null);
 }
 async function authenticate(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));setBusy(true);try{if(register)await api('/auth/register','POST',{...data,aceptacion:consent()});const r=await api('/auth/login','POST',{email:data.email,password:data.password,web:true,recordar:data.recordar==='on'});setUser(r.user);await load(r.user.rol);setLogin(false);setNotice('Sesión iniciada. Tus reservas se guardan online.');if(bookingAfterLogin.current)openReserve(bookingAfterLogin.current,r.user);}catch(e){setNotice(String(e));}finally{setBusy(false);}}
 async function getQuote(e:FormEvent){e.preventDefault();setBusy(true);setQuote(null);setDriverDocument(null);setAP(false);setAT(false);try{if(!availabilityReady)throw Error('Espera a que cargue la disponibilidad.');
  const start=Date.parse(dates.inicio+'-06:00'),end=Date.parse(dates.fin+'-06:00');
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<=Date.now()||end<=start||end-start>90*86400000)
   throw Error('Elige una recogida futura y una devolución posterior, con un máximo de 90 días.');
  if(rangeIsReserved(dates.inicio+'-06:00',dates.fin+'-06:00',periods))throw Error(reservedMessage);const input={vehiculo_id:reserve!.id,inicio:dates.inicio+'-06:00',fin:dates.fin+'-06:00',entrega_id:Number(dates.entrega_id),devolucion_id:Number(dates.devolucion_id)};const q=await api('/reservations/quote','POST',input);setQuote({...q,input,key:crypto.randomUUID()});}catch(e){setNotice(String(e));}finally{setBusy(false);}}
 async function confirmReserve(){if(!quote||!acceptedPrivacy||!acceptedTerms||!phoneConfirmed||!normalizedPhone(phone))return;if(!driverDocument){setNotice('Adjunta ambas caras de tu licencia de conducir antes de confirmar.');return;}setBusy(true);try{const r=await api('/reservations','POST',{...quote.input,precio_confirmado:quote.precio_dia,aceptacion:consent(),documento_id:driverDocument.id,celular:phone},quote.key);setReserve(null);setNotice('Reserva '+r.reservation.codigo+' · '+bookingLabel(r.reservation.estado)+'. '+(r.reservation.review_note||''));reservations();}catch(e){setNotice(String(e));}finally{setBusy(false);}}
 async function logout(){
  try{
   const push=await currentPushSubscription().catch(()=>null);
   await api('/auth/logout','POST',push?{pushEndpoint:push.endpoint}:{});
   void push?.unsubscribe().catch(()=>{});
   setUser(null);setPage('flota');setHeaderPanel(null);setUnread(0);await load('cliente');
  }catch(e){setNotice((e as Error).message);}
 }

 return <div>
 <header className="site-header">
   <a className="brand" href="#" onClick={e=>{e.preventDefault();changePage('flota');}}><img src="/brand/logo.png" alt=""/><div>Rent a Car Molina<small>AutoRent · El Salvador</small></div></a>
   <nav aria-label="Navegación principal">
     {[{id:'flota',label:'Flota',Icon:CarFront},{id:'reservas',label:'Mis reservas',Icon:CalendarDays},{id:'mapa',label:'Ubicaciones',Icon:MapPin},{id:'descargas',label:'La app',Icon:Smartphone},...(user?.rol==='administrador'?[{id:'admin',label:'Administración',Icon:Settings2}]:[])].map(({id,label,Icon})=>
       <button type="button" className={page===id?'nav-active':''} aria-current={page===id?'page':undefined} key={id} onClick={()=>changePage(id)}><Icon aria-hidden="true"/>{label}</button>
     )}
   </nav>
   <div className="account-actions">{user?<>
     <div className="mobile-account-actions">
       <button type="button" className="icon-button header-bell" aria-label={unread?`Notificaciones, ${unread} sin leer`:'Notificaciones'} onClick={()=>openAccountPage('avisos')}>
         <Bell size={22} aria-hidden="true"/>{unread>0&&<span className="header-count" aria-hidden="true">{unread>99?'99+':unread}</span>}
       </button>
       <button type="button" className="profile-avatar" aria-label="Mi cuenta" onClick={()=>openAccountPage('cuenta')}>
         {user.foto?<img src={user.foto} alt=""/>:<UserRound size={21} aria-hidden="true"/>}
       </button>
     </div>
     <div className="desktop-account-actions">
     <HeaderPopover open={headerPanel==='avisos'} onClose={closeHeaderPanel} trigger={
       <button type="button" className="icon-button header-bell" aria-expanded={headerPanel==='avisos'}
         aria-controls={headerPanel==='avisos'?'header-notices':undefined} aria-label={unread?`Notificaciones, ${unread} sin leer`:'Notificaciones'}
         onClick={()=>setHeaderPanel(headerPanel==='avisos'?null:'avisos')}>
         <Bell size={22} aria-hidden="true"/>{unread>0&&<span className="header-count" aria-hidden="true">{unread>99?'99+':unread}</span>}
       </button>}>
       <NoticeCenter key={user.id} api={api} compact onUnread={setUnread} onOpen={reservations}
         onExpand={()=>openAccountPage('avisos')} onClose={closeHeaderPanel}/>
     </HeaderPopover>
     <HeaderPopover open={headerPanel==='perfil'} onClose={closeHeaderPanel} trigger={
       <button type="button" className="profile-avatar" aria-label="Abrir perfil" aria-expanded={headerPanel==='perfil'}
         aria-controls={headerPanel==='perfil'?'header-profile':undefined} onClick={()=>setHeaderPanel(headerPanel==='perfil'?null:'perfil')}>
         {user.foto?<img src={user.foto} alt=""/>:<UserRound size={21} aria-hidden="true"/>}
       </button>}>
       <section className="header-panel profile-panel" id="header-profile" aria-label="Opciones de perfil">
         <div className="profile-panel-name"><strong>{user.nombres} {user.apellidos}</strong><small>{user.email}</small></div>
         <button type="button" onClick={()=>openAccountPage('cuenta')}><UserRound size={18}/>Mi cuenta</button>
         <button type="button" onClick={()=>void logout()}><LogOut size={18}/>Cerrar sesión</button>
       </section>
     </HeaderPopover>
     </div>
   </>:<button type="button" className="button outline small" onClick={()=>{setRegister(false);setLogin(true);}}><LogIn size={17} aria-hidden="true"/>Ingresar</button>}</div>
 </header>
 <main ref={mainContent} tabIndex={-1}>
 {page==='flota'&&<>
 <section className="hero">
   <div className="hero-copy">
     <p className="eyebrow">Alquiler de vehículos · La Unión y San Miguel</p>
     <h1>Tu próximo viaje <em>empieza aquí.</em></h1>
     <p>Elige un vehículo, consulta las fechas disponibles y coordina tu entrega.</p>
     <a className="button gold" href="#catalogo">Explorar la flota</a>
     <div className="hero-facts"><div><b>{published.length}</b><span>{published.length===1?'Vehículo en la flota':'Vehículos en la flota'}</span></div><div><b>{places.length}</b><span>{places.length===1?'Punto de entrega':'Puntos de entrega'}</span></div></div>
   </div>
   <FleetCarousel vehicles={published} onOpen={car=>{setDetail(car);setPhoto(0);}}/>
 </section>
 <section className="trust-strip" aria-label="Información de alquiler"><div><CalendarDays aria-hidden="true"/><span>Reserva en línea<small>Consulta la disponibilidad antes de solicitar</small></span></div><div><MapPin aria-hidden="true"/><span>Puntos de entrega<small>Elige dónde recoger y devolver tu vehículo</small></span></div><div><ShieldCheck aria-hidden="true"/><span>Revisión de licencia<small>Requerida para confirmar tu reserva</small></span></div></section>
 <section className="catalog section" id="catalogo"><div className="section-heading"><h2>Encuentra tu vehículo</h2></div><div className="filters"><div className="filter-caption"><SlidersHorizontal size={17}/> Filtrar flota</div><label><span>Marca</span><select value={brand} onChange={e=>setBrand(e.target.value)}><option value="">Todas las marcas</option>{brands.map(name=><option key={name}>{name}</option>)}</select></label><label><span>Color</span><select value={color} onChange={e=>setColor(e.target.value)}><option value="">Todos los colores</option>{colors.map(name=><option key={name}>{name}</option>)}</select></label><label><span>Disponibilidad</span><select value={tariff} onChange={e=>setTariff(e.target.value)}><option value="">Todas las unidades</option><option value="reservable">Habilitadas para reservar</option><option value="pending">Datos por confirmar</option></select></label>{(brand||color||tariff)&&<button className="text-button" onClick={()=>{setBrand('');setColor('');setTariff('');}}><X size={15} aria-hidden="true"/>Limpiar filtros</button>}<span className="result-count" role="status">{filtered.length} vehículos</span></div><div className="vehicle-grid">{filtered.map(v=><article className="vehicle-card" key={v.id}><button className="vehicle-image" onClick={()=>{setDetail(v);setPhoto(0);}} aria-label={'Ver '+title(v)}>{v.imagen_url?<img src={v.imagen_url} alt={title(v)+' '+v.ficha.color} loading="lazy"/>:<span className="fleet-slide-placeholder"><CarFront size={48}/></span>}<span className={'badge '+(!v.reservable?'pending':'')}><span/>{v.reservable?'Reservas habilitadas':'Por confirmar'}</span>{v.ficha.fotos.length>1&&<span className="card-photo-count">{v.ficha.fotos.length} fotos</span>}</button><div className="vehicle-info"><div className="vehicle-meta"><span>{v.categoria.nombre} · {v.anio}</span></div><h3>{title(v)}</h3><p>{v.ficha.color} · {v.ficha.traccion||'Tracción por confirmar'} · {v.ubicacion?.nombre||'Entrega en punto a elegir'}</p><div className="card-bottom"><div className={v.precio_dia?'price':'price pending-price'}>{v.precio_dia?<><b>${v.precio_dia}</b><span> / día</span></>:'Tarifa por confirmar'}</div><button type="button" className="button outline small" aria-label={'Ver detalles de '+title(v)} onClick={()=>{setDetail(v);setPhoto(0);}}>Ver detalles</button></div></div></article>)}</div>{filtered.length===0&&<p className="empty">No hay vehículos con estos filtros. Pulsa Limpiar para ver toda la flota.</p>}</section>
 <section className="app-promo"><div><h2>Lleva AutoRent contigo</h2><p>Consulta la flota y tus reservas desde Android o iPhone.</p><button type="button" className="button outline" onClick={()=>changePage('descargas')}><Smartphone size={18} aria-hidden="true"/>Ver opciones de instalación</button></div><img src="/brand/logo.png" alt=""/></section></>}
 {page==='reservas'&&user&&<ReservationsList admin={user.rol==='administrador'} api={api} onReview={setReview} onReceipt={openReceipt} onNotice={setNotice} revision={reservationRevision} initialSearch={searchCode} initialVehicle={selectedVehicle} key={searchCode+'|'+selectedVehicle}/>
}
 {page==='mapa'&&<section className="section interior"><h1 className="page-title">Puntos de entrega</h1><p>Consulta nuestros puntos de atención y confirma el lugar de entrega.</p><div className="map-layout"><div>{places.map((l,i)=><button className={'location-card '+(point===i?'selected':'')} key={l.id} aria-pressed={point===i} onClick={()=>setPoint(i)}><MapPin/><div><h3>{l.nombre}</h3><p>{l.direccion}</p><span>{point===i?'Ubicación seleccionada':'Ver en el mapa'}</span></div></button>)}</div>{places[point]&&<div className="map-container"><iframe title={'Mapa interactivo de '+places[point].nombre} src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(places[point].longitud)-.04}%2C${Number(places[point].latitud)-.03}%2C${Number(places[point].longitud)+.04}%2C${Number(places[point].latitud)+.03}&layer=mapnik&marker=${places[point].latitud}%2C${places[point].longitud}`}/><a target="_blank" rel="noopener noreferrer" className="button outline small" href={`https://www.google.com/maps/search/?api=1&query=${places[point].latitud},${places[point].longitud}`}>Abrir en Google Maps</a></div>}</div></section>}
 {page==='descargas'&&<section className="section interior"><h1 className="page-title">Instala AutoRent</h1><p>Elige tu dispositivo. Todas las versiones online usan la misma base de reservas.</p><div className="download-grid"><article><Download/><h2>Android</h2><p>Descarga la aplicación Android. Autoriza la instalación desde el navegador cuando Android lo solicite.</p><a className="button gold" href="/downloads/AutoRent.apk" download><Download size={18} aria-hidden="true"/>Descargar para Android</a><small>Instalador para Android.</small></article><article><img src="/brand/logo.png" alt="Ícono AutoRent"/><h2>iPhone & iPad</h2><p>Abre esta web en Safari en tu iPhone o iPad. AutoRent funciona como acceso web y requiere internet.</p><h3>Opción sencilla: sin descargar archivos</h3><ol className="install-steps"><li>En Safari, toca Compartir (cuadrado con flecha hacia arriba).</li><li>Elige Añadir a pantalla de inicio.</li><li>Si aparece Abrir como app web, actívalo. Escribe AutoRent y pulsa Añadir.</li><li>Vuelve al inicio y toca el icono AutoRent. Ingresa con tu cuenta.</li></ol><h3>Opción alternativa: perfil iOS</h3><p>Descarga el perfil con el botón siguiente y acepta Permitir. Abre Ajustes → Perfil descargado → Instalar, introduce el código de tu iPhone y confirma. El perfil agrega únicamente el acceso AutoRent.</p><a className="button outline" href="/downloads/AutoRent-iOS-Installer.mobileconfig"><Download size={18} aria-hidden="true"/>Descargar perfil iOS</a><small>Acceso web, no es una aplicación nativa firmada. También puedes usar Safari → Compartir → Añadir a inicio.</small></article></div></section>}
 {page==='admin'&&user?.rol==='administrador'&&<section className="section interior"><h1 className="page-title">Administración</h1><p>Gestiona tus unidades, tarifas y reservas.</p><div className="admin-stats"><div><b>{vehicles.length}</b>Unidades en catálogo</div><div><b>{vehicles.filter(v=>v.reservable).length}</b>Habilitadas para reservar</div><button className="button outline" onClick={()=>reservations()}><CalendarDays size={18} aria-hidden="true"/>Ver reservas</button></div><div className="admin-fleet-heading"><h2>Vehículos</h2><button type="button" className="button gold" onClick={()=>setEditing({})}>Agregar vehículo</button></div><div className="admin-table">{vehicles.map(v=><div className="admin-row" key={v.id}>{v.imagen_url?<img src={v.imagen_url} alt={title(v)}/>:<CarFront size={40}/>}<div><h3>{title(v)}</h3><p>{v.ficha.color} · {v.placa||'Placa pendiente'}</p></div><span>{money(v.precio_dia)}</span><div className="admin-vehicle-actions"><button type="button" className="button outline small" onClick={()=>reservations('',String(v.id))}>Ver reservas</button><button type="button" className="button outline small" onClick={()=>setEditing(v)}>Editar unidad</button></div></div>)}</div><div className="admin-fleet-heading"><h2>Configuración</h2></div><AdminSettings api={api} onSaved={async()=>{await load();setNotice('Cambios guardados.');}}/></section>}
 {page==="cuenta"&&user&&<AccountV3 user={user} api={api} onUser={setUser} onLogout={()=>void logout()}/>}
 {page==="avisos"&&user&&<NoticeCenter key={user.id} api={api} onUnread={setUnread} onOpen={reservations}/>}
 </main>
 <footer><div className="footer-top"><a className="brand" href="#" onClick={e=>{e.preventDefault();changePage('flota');}}><img src="/brand/logo.png" alt="AutoRent"/><div>Rent a Car Molina<small>AUTORENT · EL SALVADOR</small></div></a><p>Alquiler de vehículos en La Unión y San Miguel.</p><div><span>EXPLORA</span><button onClick={()=>changePage('flota')}>Nuestra flota</button><button onClick={()=>changePage('mapa')}>Ubicaciones</button><button onClick={()=>changePage('descargas')}>Descargas móviles</button></div><div><span>INFORMACIÓN</span><a href="#preguntas-frecuentes">Preguntas frecuentes</a>{content?.documents.map((d:J)=><button key={d.id} onClick={()=>setLegal(d)}>{d.id==='privacidad'?'Aviso de privacidad':'Condiciones de uso'}</button>)}</div></div><FooterFaq/><div className="footer-bottom"><span>© 2026 AutoRent · Rent a Car Molina</span><span>El Salvador</span></div></footer>
 {notice&&<div className="toast" role="status">{notice.replace(/^Error: /,'')}<button aria-label="Cerrar aviso" onClick={()=>setNotice('')}><X size={18}/></button></div>}
 {receipt&&<div className="modal-backdrop receipt-backdrop" onClick={()=>setReceipt(null)}>
   <section className="modal receipt-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-title" onClick={e=>e.stopPropagation()}>
     <button className="modal-close" aria-label="Cerrar comprobante" onClick={()=>setReceipt(null)}><X/></button>
     <h2 id="receipt-title">Comprobante del depósito</h2>
     <p>Reserva {receipt.codigo}</p>
     {receiptError?<p role="alert">No se pudo abrir el comprobante. Cierra esta ventana y vuelve a intentar.</p>:
       <img src={`/api/v1/reservations/${receipt.id}/receipt?v=${encodeURIComponent(receipt.receipt_submitted_at)}`} alt={`Comprobante del depósito de la reserva ${receipt.codigo}`} onError={()=>setReceiptError(true)}/>}
   </section>
 </div>}
 {login&&<div className="modal-backdrop" onClick={()=>setLogin(false)}><section className="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="access-title" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="Cerrar acceso" onClick={()=>setLogin(false)}><X/></button><img className="auth-logo" src="/brand/logo.png" alt="AutoRent"/>{recover?<PasswordRecovery api={api} onBack={()=>setRecover(false)} onRestored={email=>{setLoginEmail(email);setRecover(false);setNotice('Contraseña restablecida. Ingresa con tu nueva contraseña.');}}/>:<><h2 id="access-title">{register?'Crea tu cuenta':'Inicia sesión'}</h2><p>Consulta y gestiona tus reservas.</p><form onSubmit={authenticate}>{register&&<div className="form-grid"><label>Nombres<input name="nombres" maxLength={100} required autoComplete="given-name"/></label><label>Apellidos<input name="apellidos" maxLength={100} required autoComplete="family-name"/></label></div>}{register&&<PhoneField name="telefono"/>}<label>Correo electrónico<input name="email" type="email" maxLength={254} defaultValue={loginEmail} required autoComplete="email"/></label><PasswordField key={register ? 'register' : 'login'} register={register}/>{!register&&<label className="checkbox-label remember-session"><input type="checkbox" name="recordar"/>Recordar sesión</label>}{register&&<><small>Al menos 8 caracteres, máximo 72 bytes.</small>{legalChecks()}</>}<button className="button gold full" disabled={busy}>{busy?'Un momento…':register?'Crear cuenta e ingresar':'Ingresar'}</button></form><GoogleButton api={api} consent={consent} legalChecks={legalChecks} onUser={account=>{setUser(account);void load(account.rol);setLogin(false);if(bookingAfterLogin.current)openReserve(bookingAfterLogin.current,account);}}/><div className="auth-links">{!register&&<button type="button" className="text-button" onClick={()=>setRecover(true)}>Restablecer contraseña</button>}<button type="button" className="text-button" onClick={()=>{setRegister(!register);setAP(false);setAT(false);}}>{register?'Ya tengo una cuenta':'Crear una cuenta'}</button></div></>}</section></div>}
 {detail&&<div className="modal-backdrop" onClick={()=>setDetail(null)}><section className="modal detail-modal" role="dialog" aria-modal="true" aria-label="Ficha del vehículo" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="Cerrar ficha" onClick={()=>setDetail(null)}><X/></button><div className="detail-photo">{detail.ficha.fotos[photo]?<img src={detail.ficha.fotos[photo].url} alt={detail.ficha.fotos[photo].alt}/>:<span className="fleet-slide-placeholder"><CarFront size={60}/></span>}{detail.ficha.fotos.length>1&&<><button className="photo-prev" aria-label="Foto anterior" onClick={()=>setPhoto((photo+detail.ficha.fotos.length-1)%detail.ficha.fotos.length)}><ChevronLeft/></button><button className="photo-next" aria-label="Foto siguiente" onClick={()=>setPhoto((photo+1)%detail.ficha.fotos.length)}><ChevronRight/></button><span>{photo+1} / {detail.ficha.fotos.length}</span></>}</div><div className="detail-body"><div className="eyebrow">{detail.categoria.nombre} · {detail.anio} · {detail.ficha.color}</div><h2>{title(detail)}</h2><p>{detail.descripcion}</p><dl><div><dt>Placa</dt><dd>{detail.placa||'Por confirmar'}</dd></div><div><dt>Tracción</dt><dd>{detail.ficha.traccion||'Por confirmar'}</dd></div><div><dt>Kilometraje</dt><dd>{detail.kilometraje??'Por confirmar'}</dd></div><div><dt>Ubicación</dt><dd>{detail.ubicacion?.nombre||'Por confirmar'}</dd></div></dl><p className="small-muted">Año informado por el propietario; verificación documental pendiente.</p><div className="row-between"><b className="detail-price">{money(detail.precio_dia)}</b><button className="button gold" disabled={!detail.reservable} onClick={()=>openReserve(detail)}><CalendarDays size={18} aria-hidden="true"/>Elegir fechas</button></div></div></section></div>}
 {reserve&&<div className="modal-backdrop"><section className="modal reservation-modal" role="dialog" aria-modal="true" aria-label="Reserva de vehículo"><button className="modal-close" aria-label="Cerrar reserva" onClick={()=>setReserve(null)}><X/></button><h2>Reserva tu {reserve.modelo.nombre}</h2><p>Horas de El Salvador (UTC−6). Máximo 90 días.</p>{(!availabilityReady||availabilityError)&&<p role="status">{availabilityError||'Consultando fechas disponibles…'}</p>}{availabilityError&&<button className="text-button" onClick={()=>refreshAvailability(reserve.id)}>Reintentar</button>}<form onSubmit={getQuote}><div className="form-grid">{[['inicio','Recogida'],['fin','Devolución']].map(([k,label])=><fieldset className="booking-date-group" key={k}><legend>{label}</legend><label>Fecha<input aria-label={'Fecha de '+label.toLowerCase()} readOnly required value={(dates as any)[k]?.slice(0,10)||''} placeholder="Elige un día en el calendario"/></label><ReservationCalendar returning={k==='fin'} rangeStart={dates.inicio.slice(0,10)} rangeEnd={dates.fin.slice(0,10)} periods={periods} pickup={dates.inicio} disabled={!availabilityReady||busy} value={(dates as any)[k]?.slice(0,10)||''} onChange={day=>selectBookingDay(day,k==='fin')}/><label>Hora de {label.toLowerCase()}<input type="time" required value={(dates as any)[k]?.slice(11)||'09:00'} onChange={e=>{if((dates as any)[k]){setDates({...dates,[k]:(dates as any)[k].slice(0,10)+'T'+e.target.value});setQuote(null);}}}/></label></fieldset>)}{[['entrega_id','Punto de entrega'],['devolucion_id','Punto de devolución']].map(([k,label])=><label key={k}>{label}<select value={(dates as any)[k]} onChange={e=>{setDates({...dates,[k]:e.target.value});setQuote(null);}}>{places.map(l=><option key={l.id} value={l.id}>{l.nombre}</option>)}</select></label>)}</div>{dates.inicio&&dates.fin&&dates.fin>dates.inicio&&<p className="booking-range">Del {dateLabel(dates.inicio+'-06:00')} al {dateLabel(dates.fin+'-06:00')} · {Math.ceil((Date.parse(dates.fin+'-06:00')-Date.parse(dates.inicio+'-06:00'))/86400000)} días</p>}<button className="button outline full" disabled={busy||!availabilityReady||!dates.inicio||!dates.fin}>Consultar disponibilidad</button></form>{quote&&<><div className="quote"><span>{quote.dias_cobrados} días × ${quote.precio_dia}</span><b>${quote.total}</b><small>Total de la reserva</small></div><p>Administración revisará tu solicitud. Cuando se confirme, podrás depositar y adjuntar el comprobante obligatorio en Mis reservas.</p><PaymentDetails api={api}/><DriverLicense token="" onSaved={setDriverDocument}/><fieldset className="license-fields"><legend>Celular de contacto</legend><PhoneField label="Número para esta reserva" value={phone} onChange={value=>{setPhone(value);setPhoneConfirmed(false);}}/><label className="checkbox-label"><input type="checkbox" checked={phoneConfirmed} onChange={e=>setPhoneConfirmed(e.target.checked)}/>Sí, sigo usando este número</label></fieldset>{legalChecks()}<button className="button gold full" disabled={busy||!acceptedPrivacy||!acceptedTerms||!driverDocument||!phoneConfirmed||!normalizedPhone(phone)} onClick={confirmReserve}>{busy?'Guardando…':'Solicitar reserva'}<Check size={18}/></button></>}</section></div>}
 {review&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="Revisar licencia"><button className="modal-close" aria-label="Cerrar licencia" onClick={()=>setReview(null)}><X/></button><p className="eyebrow">{review.codigo}</p><h2>{user?.rol==='administrador'?review.cliente_nombre:'Mi licencia'}</h2><PrivateLicense document={review.documento} token=""/>{user?.rol==='administrador'&&<ReservationDecision reservation={review} api={api} onSaved={async()=>{setReview(null);setReservationRevision(n=>n+1);setNotice('Reserva actualizada.');}}/>}</section></div>}
 {editing&&<div className="modal-backdrop"><section className="modal vehicle-editor-modal" role="dialog" aria-modal="true" aria-label={editing.id?'Editar vehículo':'Agregar vehículo'}><button className="modal-close" aria-label="Cerrar edición" onClick={()=>setEditing(null)}><X/></button><h2>{editing.id?title(editing):'Agregar vehículo'}</h2><VehicleEditor vehicle={editing} api={api} close={()=>setEditing(null)} onSaved={async()=>{await load();setNotice('Flota actualizada.');}}/></section></div>}
 {legal&&<div className="modal-backdrop" onClick={()=>setLegal(null)}><section className="modal legal-modal" role="dialog" aria-modal="true" aria-label={legal.titulo} onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="Cerrar documento" onClick={()=>setLegal(null)}><X/></button><h2>{legal.titulo}</h2><p>{legal.texto}</p><small>Versión {content?.version}</small><button className="button outline full" onClick={()=>setLegal(null)}>Volver</button></section></div>}
 </div>;
}
