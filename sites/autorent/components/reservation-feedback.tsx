'use client';
import {useState} from 'react';
import {MessageSquareText, X} from 'lucide-react';
import {reviewPresets} from '../lib/reservation-feedback';

type Row = Record<string, any>;

export function ReservationFeedback({reservation, admin, api, onSaved}: {
  reservation:Row; admin:boolean; api:(path:string, method:string, body:Row)=>Promise<Row>; onSaved:()=>void;
}) {
  const [open,setOpen] = useState(false), [comment,setComment] = useState('');
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  async function submit(skip:boolean) {
    setBusy(true);
    setError('');
    try {
      await api(`/reservations/${reservation.id}/review`, 'POST', skip?{omitir:true}:{comentario:comment.trim()});
      setOpen(false);
      onSaved();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (reservation.review_status === 'publicada') return <section className="feedback-card">
    <h4><MessageSquareText size={17}/>{admin?'Reseña del cliente':'Tu reseña'}</h4>
    <p>{reservation.review_message}</p>
  </section>;
  if (admin || reservation.review_status === 'omitida') return null;
  if (!open) return <button className="button outline small" type="button" onClick={()=>setOpen(true)}>
    <MessageSquareText size={17}/>Dejar una reseña
  </button>;
  return <form className="feedback-card" onSubmit={event=>{event.preventDefault();void submit(false);}}>
    <div className="row-between"><h4>¿Cómo estuvo tu alquiler?</h4>
      <button type="button" className="icon-button" aria-label="Cerrar reseña" disabled={busy} onClick={()=>setOpen(false)}><X size={17}/></button>
    </div>
    <div className="control-row" aria-label="Mensajes rápidos">
      {reviewPresets.map(preset=><button className="button outline small" disabled={busy} type="button"
        key={preset} aria-pressed={comment===preset} onClick={()=>setComment(preset)}>{preset}</button>)}
    </div>
    <label>Comentario<textarea value={comment} onChange={event=>setComment(event.target.value)} rows={3} maxLength={500} required disabled={busy}/></label>
    <div className="control-row">
      <button className="button gold small" disabled={busy||!comment.trim()}>Enviar reseña</button>
      <button type="button" className="text-button" disabled={busy} onClick={()=>void submit(true)}>No dejar reseña</button>
    </div>
    {error&&<p role="alert">{error}</p>}
  </form>;
}
