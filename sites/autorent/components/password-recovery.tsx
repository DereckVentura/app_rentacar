'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { googleError, googleSignIn, prepareGoogle } from './firebase-google-signin';
import { PasswordField } from './password-field';

type Api = (path:string,method:string,body:Record<string,string>)=>Promise<unknown>;

export function PasswordRecovery({api,onRestored,onBack}:{
  api:Api;
  onRestored:(email:string)=>void;
  onBack:()=>void;
}) {
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  useEffect(()=>{
    let active=true;
    void prepareGoogle().then(()=>{if(active)setReady(true);})
      .catch(()=>{if(active)setError('Google no está disponible en este momento. Vuelve a intentar más tarde.');});
    return()=>{active=false;};
  },[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||!ready)return;
    const values=new FormData(event.currentTarget);
    const email=String(values.get('email')).trim().toLowerCase();
    const password=String(values.get('password'));
    if(!email.endsWith('@gmail.com')){setError('Ingresa el correo Gmail registrado en AutoRent.');return;}
    if(password!==values.get('confirmar')){setError('Las contraseñas no coinciden.');return;}
    if(new TextEncoder().encode(password).length>72){setError('La nueva contraseña debe tener un máximo de 72 bytes.');return;}
    setBusy(true);
    setError('');
    try{
      const credential=await googleSignIn();
      await api('/auth/password/reset','POST',{email,password,credential});
      onRestored(email);
    }catch(failure){
      const authCode=(failure as {code?:string})?.code;
      setError(authCode?.startsWith('auth/')?googleError(failure):(failure as Error).message);
    }finally{
      setBusy(false);
    }
  }

  return <>
    <h2 id="access-title">Restablecer contraseña</h2>
    <p>Ingresa el Gmail de tu cuenta de AutoRent y verifícalo con Google para guardar una nueva contraseña.</p>
    <form onSubmit={submit} aria-busy={busy}>
      <label>Correo Gmail<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
      <PasswordField register label="Nueva contraseña"/>
      <label>Confirma la nueva contraseña<input name="confirmar" type="password" minLength={8} maxLength={72} autoComplete="new-password" required/></label>
      <small>Al menos 8 caracteres.</small>
      {error&&<p role="alert">{error}</p>}
      <button className="button gold full" disabled={busy||!ready}>{busy?'Verificando con Google…':'Verificar con Google y restablecer'}</button>
    </form>
    <button type="button" className="text-button auth-switch" disabled={busy} onClick={onBack}>Volver a iniciar sesión</button>
  </>;
}
