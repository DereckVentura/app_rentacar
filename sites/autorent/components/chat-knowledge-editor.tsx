'use client';

import {useEffect, useState, type FormEvent} from 'react';
import type {KnowledgeEntry} from '../lib/chat-knowledge';

type Question={id:string;pregunta:string;fecha:string};
type Api = (path:string, method?:string, body?:Record<string,unknown>)=>Promise<Record<string,any>>;
const empty = {id:'',pregunta:'',respuesta:'',claves:'',publicada:true};

export function ChatKnowledgeEditor({api}: {api:Api}) {
  const [entries,setEntries]=useState<KnowledgeEntry[]>([]);
  const [editing,setEditing]=useState<KnowledgeEntry|null>(null);
  const [learned,setLearned]=useState<KnowledgeEntry|null>(null),[say,setSay]=useState(''),[question,setQuestion]=useState<Question|null>(null);
  const [questions,setQuestions]=useState<Question[]>([]),[search,setSearch]=useState('');
  const [travel,setTravel]=useState(false),[logs,setLogs]=useState<{fecha:string;destino:string;fuente:string}[]>([]);
  const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  async function load(){
    setError('');
    try{const [knowledge,inbox,web]=await Promise.all([api('/admin/chat/knowledge'),api('/admin/chat/unanswered'),api('/admin/chat/travel')]);
      setEntries(knowledge.entries??[]);setQuestions(inbox.questions);setTravel(web.enabled);setLogs(web.log);}
    catch(e){setError((e as Error).message);}
  }
  useEffect(()=>{void load();},[]);
  function teach(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError('');setStatus('');
    const line=say.trim();
    const example=line.match(/^(?:cuando (?:te )?pregunten|si (?:te )?preguntan|pregunta:)\s*(.+?)(?:,\s*(?:responde|di|contesta)\s+|\s+respuesta:\s*)([\s\S]{1,1600})$/i);
    if(question&&line){setLearned({...empty,pregunta:question.pregunta,respuesta:line});setSay('');return;}
    if(!example){setError('Indícame cuándo debo usar el dato. Por ejemplo: «Cuando te pregunten por el horario, responde que atendemos de lunes a sábado».');return;}
    if(/^(?:por\s+)?(?:precios?|tarifas?|disponibilidad)\b/i.test(example[1])){
      setError('Los precios y la disponibilidad se consultan en el catálogo.');return;
    }
    setLearned({...empty,pregunta:example[1].replace(/^por el\s+/i,'').slice(0,160),respuesta:example[2].replace(/^que\s+/i,'')});setSay('');
  }
  async function approve(){
    if(!learned||busy)return;
    setBusy(true);setError('');
    try{await api('/admin/chat/knowledge','POST',learned);
      if(question)await api('/admin/chat/unanswered','DELETE',{id:question.id});
      setQuestion(null);setLearned(null);setStatus('Aprendizaje guardado.');await load();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!editing||busy)return;
    const fields=new FormData(event.currentTarget);
    const {id,...original}=editing;
    setBusy(true);setStatus('');setError('');
    try{
      await api('/admin/chat/knowledge',id?'PUT':'POST',{
        id,original:JSON.stringify(original),pregunta:fields.get('pregunta'),respuesta:fields.get('respuesta'),
        claves:fields.get('claves'),publicada:fields.get('publicada')==='on',
      });
      setEditing(null);setStatus('Entrada guardada.');await load();
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }

  return <section className="chat-knowledge-editor">
    <h2>Entrenar chatbot</h2>
    <form onSubmit={teach}>
      <label>{question?'Cliente: '+question.pregunta:'Enséñame algo sobre AutoRent'}<textarea value={say} rows={3} maxLength={1500} onChange={e=>setSay(e.target.value)} required/></label>
      <button className="button gold small" disabled={busy}>Revisar aprendizaje</button>
    </form>
    {learned&&<article className="reservation-card"><h3>Esto aprendí</h3><p>{learned.pregunta}</p><p>{learned.respuesta}</p>
      <div className="control-row"><button type="button" className="button gold small" disabled={busy} onClick={()=>void approve()}>Guardar</button>
      <button type="button" className="button outline small" onClick={()=>{setEditing(learned);setLearned(null);}}>Editar</button>
      <button type="button" className="text-button" onClick={()=>setLearned(null)}>Descartar</button></div>
    </article>}
    <details><summary>Preguntas sin respuesta ({questions.length})</summary>{questions.map(item=><div key={item.id} className="admin-row"><p>{item.pregunta}</p>
      <button type="button" className="button outline small" onClick={()=>{setQuestion(item);setSay('');}}>Enseñar</button></div>)}</details>
    <details><summary>Turismo y combustible</summary>
      <label className="checkbox-label"><input type="checkbox" checked={travel} onChange={async e=>{
        try{const r=await api('/admin/chat/travel','PUT',{enabled:e.target.checked});setTravel(r.enabled);}
        catch(error){setError((error as Error).message);}
      }}/>Permitir consultas en Wikipedia en español</label>
      <form onSubmit={async e=>{
        e.preventDefault();const form=new FormData(e.currentTarget);
        try{await api('/admin/chat/fuel','PUT',{price:form.get('price')});setStatus('Precio de referencia guardado.');}
        catch(error){setError((error as Error).message);}
      }}><label>Precio de referencia USD por galón<input name="price" type="number" min=".01" max="100" step=".01" required/></label><button className="button outline small">Guardar precio</button></form>
      {logs.map(item=><p key={item.fecha+item.destino}>{item.fecha.slice(0,10)} · <a href={item.fuente} target="_blank" rel="noreferrer">{item.destino.replaceAll('_',' ')}</a></p>)}
    </details>
    <h3>Lo que sabe el bot</h3>
    <label>Buscar conocimientos<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div className="control-row">
      <button type="button" className="text-button" disabled={busy} onClick={()=>{setEditing(null);void load();}}>Recargar lista</button>
    </div>
    {entries.filter(entry=>(entry.pregunta+' '+entry.respuesta).toLowerCase().includes(search.toLowerCase())).map(entry=><div className="admin-row" key={entry.id}>
      <div><h3>{entry.pregunta}</h3><p>{entry.publicada?'Publicada':'Borrador'}</p></div>
      <button type="button" className="button outline small" disabled={busy} onClick={()=>setEditing(entry)}>Editar</button>
    </div>)}
    {editing&&<form key={editing.id||'new'} onSubmit={save}>
      <label>Pregunta o nombre de la política<input name="pregunta" defaultValue={editing.pregunta} maxLength={160} required/></label>
      <label>Respuesta<textarea name="respuesta" defaultValue={editing.respuesta} maxLength={1600} rows={4} required/></label>
      <label>Palabras clave<input name="claves" defaultValue={editing.claves} maxLength={300} placeholder="Ej. depósito, garantía, fianza"/></label>
      <label className="checkbox-label"><input type="checkbox" name="publicada" defaultChecked={editing.publicada}/>Mostrar a clientes</label>
      <div className="control-row">
        <button className="button gold small" disabled={busy}>Guardar entrada</button>
        <button type="button" className="text-button" disabled={busy} onClick={()=>setEditing(null)}>Cerrar edición</button>
      </div>
    </form>}
    {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
