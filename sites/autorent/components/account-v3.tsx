'use client';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {canvasPhoto,cropPhoto,imageCanvas} from '../lib/browser-photos';
import {Camera,Images,LogOut,UserRound} from 'lucide-react';
import {PhoneField} from './phone-field';

import {googleError,googleSignIn,prepareGoogle} from './firebase-google-signin';

type Row=Record<string,any>;
type Api=(path:string,method?:string,body?:Row)=>Promise<Row>;

export function AccountV3({user,api,onUser,onLogout}:{user:Row;api:Api;onUser:(user:Row)=>void;onLogout:()=>void}){
 const [feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false),[photo,setPhoto]=useState<HTMLCanvasElement|null>(null),[scale,setScale]=useState(1);
 const preview=useRef<HTMLCanvasElement>(null);
 const gallery=useRef<HTMLInputElement>(null),camera=useRef<HTMLInputElement>(null);
 const video=useRef<HTMLVideoElement>(null), cameraRequest=useRef(0);
 const [stream,setStream]=useState<MediaStream|null>(null);
 useEffect(()=>{if(photo)preview.current?.getContext('2d')?.drawImage(cropPhoto(photo,256,256,scale),0,0);},[photo,scale]);
 useEffect(()=>{
  if(stream&&video.current)video.current.srcObject=stream;
  return()=>stream?.getTracks().forEach(track=>track.stop());
 },[stream]);
 useEffect(()=>()=>{cameraRequest.current++;},[]);
 async function run(task:()=>Promise<void>){
  setBusy(true);setFeedback('');
  try{await task();}catch(e){setFeedback((e as Error).message);}finally{setBusy(false);}
 }
 function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const fields=new FormData(e.currentTarget);
  void run(async()=>{const r=await api('/account','PATCH',{nombres:fields.get('nombres'),apellidos:fields.get('apellidos'),telefono:fields.get('telefono'),
    avisos:Object.fromEntries(['reserva','deposito','recordatorio'].map(name=>[name,fields.has(name)]))});onUser(r.user);setFeedback('Cuenta guardada.');});
 }
 function changePassword(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));
  void run(async()=>{await api('/account/password','POST',fields);onLogout();});
 }
 function openCamera(){
  if(!navigator.mediaDevices?.getUserMedia||!window.matchMedia('(pointer: fine)').matches){
   camera.current?.click();return;
  }
  const request=++cameraRequest.current;
  setFeedback('');
  if(stream){setStream(null);return;}
  void navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280}},audio:false}).then(media=>{
   if(request===cameraRequest.current)setStream(media);
   else media.getTracks().forEach(track=>track.stop());
  }).catch(()=>{if(request===cameraRequest.current)setFeedback('Permite el acceso a la cámara o importa una foto de la galería.');});
 }
 function takePhoto(){
  const source=video.current;
  if(!source?.videoWidth){setFeedback('Espera a que la cámara esté lista.');return;}
  const taken=document.createElement('canvas');taken.width=source.videoWidth;taken.height=source.videoHeight;
  const ctx=taken.getContext('2d');
  if(!ctx){setFeedback('No se pudo tomar la foto.');return;}
  ctx.drawImage(source,0,0);setPhoto(taken);setScale(1);setStream(null);
 }
 return <section className="section interior account-v3">
   <div className="account-heading">
     <div><h1>Mi cuenta</h1><p>{user.email}</p></div>
     <button type="button" className="button outline small" onClick={onLogout}>
       <LogOut size={18} aria-hidden="true"/>Cerrar sesión
     </button>
   </div>
   <section><h2>Datos y avisos</h2>
    <form onSubmit={save}>
     <label>Nombres<input name="nombres" defaultValue={user.nombres} autoComplete="given-name" required maxLength={100}/></label>
     <label>Apellidos<input name="apellidos" defaultValue={user.apellidos} autoComplete="family-name" required maxLength={100}/></label>
     <PhoneField name="telefono" value={user.telefono??''}/>
     <details><summary>Preferencias de notificación</summary>
     {[['reserva','Reservas'],['deposito','Depósitos'],['recordatorio','Recordatorios']].map(([key,label])=><label className="checkbox-label" key={key}><input name={key} type="checkbox" defaultChecked={user.avisos?.[key]!==false}/>{label}</label>)}</details>
     <button className="button gold" disabled={busy}>Guardar mis datos</button>
    </form>
   </section>
   <section><h2>Foto de perfil</h2>
    <div className="account-photo-options">
     <span className="profile-avatar account-avatar">{user.foto?<img src={user.foto} alt="Tu foto de perfil"/>:<UserRound size={32} aria-hidden="true"/>}</span>
     <div className="control-row">
      <button className="button outline small" type="button" disabled={busy} onClick={()=>gallery.current?.click()}><Images size={18}/>Importar de galería</button>
      <button className="button outline small" type="button" disabled={busy} onClick={openCamera}><Camera size={18}/>{stream?'Cerrar cámara':'Usar cámara'}</button>
     </div>
    </div>
    {[gallery,camera].map(ref=><input key={ref===camera?'camera':'gallery'} ref={ref} type="file" accept="image/*" capture={ref===camera?'user':undefined} hidden onChange={e=>{
      const file=e.target.files?.[0];if(file)void run(async()=>{setPhoto(await imageCanvas(file));setScale(1);});e.target.value='';
    }}/>) }
    {stream&&<div className="profile-camera"><video ref={video} autoPlay muted playsInline/><button type="button" className="button gold small" onClick={takePhoto}>Tomar foto</button></div>}
    {photo&&<><canvas ref={preview} width={256} height={256} aria-label="Vista previa del recorte"/><label>Ampliar recorte<input type="range" min="1" max="3" step=".05" value={scale} onChange={e=>setScale(Number(e.target.value))}/></label>
     <button type="button" className="button gold" disabled={busy} onClick={()=>void run(async()=>{
      const jpg=await canvasPhoto(cropPhoto(photo,512,512,scale),'perfil.jpg');
      const response=await fetch('/api/v1/account/photo',{method:'PUT',headers:{'Content-Type':'image/jpeg'},body:jpg});
      const result=await response.json() as Row;
      if(!response.ok)throw Error(result.error?.message||'No se pudo guardar la foto.');
      onUser(result.data.user);setPhoto(null);setFeedback('Foto guardada.');
     })}>Guardar foto recortada</button></>}
   </section>
   <section><h2>Cambiar contraseña</h2>
    <form onSubmit={changePassword}><label>Contraseña actual<input type="password" name="actual" autoComplete="current-password" required/></label>
     <label>Nueva contraseña<input type="password" name="nueva" autoComplete="new-password" minLength={8} required/></label>
     <button className="button gold" disabled={busy}>Cambiar contraseña</button>
    </form>
   </section>
   {feedback&&<p role="status">{feedback}</p>}
 </section>;
}

export function GoogleButton({api,consent,legalChecks,onUser}:{
 api:Api;consent:()=>Row;legalChecks:()=>ReactNode;onUser:(u:Row)=>void;
}){
 const [token,setToken]=useState(''),[error,setError]=useState('');
 const [step,setStep]=useState<'link'|'register'|null>(null);
 const [busy,setBusy]=useState(false),[ready,setReady]=useState(false);
 useEffect(()=>{
  let live=true;
  void prepareGoogle().then(()=>{if(live)setReady(true);})
   .catch(()=>{if(live)setError('Google no está disponible ahora.');});
  return()=>{live=false;};
 },[]);
 async function authenticate(credential:string,fields:Row={}){
  try{
   const result=await api('/auth/google','POST',{...fields,credential,web:true,aceptacion:consent()});
   onUser(result.user);
  }catch(e){
   const failure=e as Error&{code?:string};
   setStep(failure.code==='GOOGLE_LINK_REQUIRED'?'link':
    ['GOOGLE_REGISTER_REQUIRED','CONSENT_REQUIRED'].includes(failure.code??'')?'register':null);
   setError(failure.message);
  }
 }
 async function start(){
  setBusy(true);setError('');setStep(null);
  try{const credential=await googleSignIn();setToken(credential);await authenticate(credential);}
  catch(e){setError(googleError(e));}
  finally{setBusy(false);}
 }
 return <div className="google-entry">
  <button type="button" className="button outline full" disabled={!ready||busy} onClick={()=>void start()}>
   Continuar con Google
  </button>
  {error&&<p role="alert">{error}</p>}
  {step&&<form onSubmit={async e=>{
   e.preventDefault();setBusy(true);setError('');
   try{await authenticate(token,Object.fromEntries(new FormData(e.currentTarget)));}
   finally{setBusy(false);}
  }}>
   {step==='register'?<><PhoneField name="telefono"/>{legalChecks()}</>:
    <label>Contraseña de AutoRent<input name="password" type="password" autoComplete="current-password" required/></label>}
   <button className="button gold small" disabled={busy}>Completar acceso con Google</button>
  </form>}
 </div>;
}
