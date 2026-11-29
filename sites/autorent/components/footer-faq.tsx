import { ChevronDown } from 'lucide-react';

const questions = [
  ['¿Cómo reservo un vehículo?', 'Abre la ficha del vehículo y elige las fechas, las horas y los puntos de entrega. Consulta la disponibilidad, adjunta tu licencia y envía la solicitud. Puedes seguir su estado en Mis reservas.'],
  ['¿Qué imágenes necesito para adjuntar mi licencia?', 'Sube una foto legible del frente y otra del reverso. Encuadra cada imagen, indica el vencimiento y pulsa Adjuntar licencia.'],
  ['¿Cuándo hago el depósito?', 'Espera a que administración confirme la solicitud. En Mis reservas aparecerán las instrucciones y el plazo para depositar y adjuntar el comprobante.'],
  ['¿Dónde veo el comprobante que envié?', 'En Mis reservas, abre el comprobante desde la tarjeta de tu reserva. AutoRent te avisa cuando se adjunta correctamente y administración puede consultarlo para revisar el depósito.'],
  ['¿Dónde puedo recoger y devolver el vehículo?', 'Consulta los puntos de atención en Ubicaciones. Al reservar puedes elegir entre los puntos habilitados para recogida y devolución.'],
];

export function FooterFaq() {
  return <section className="footer-faq" id="preguntas-frecuentes" aria-labelledby="footer-faq-title">
    <h2 id="footer-faq-title">Preguntas frecuentes</h2>
    <div className="faq-list">
      {questions.map(([question, answer]) => <details key={question}>
        <summary>{question}<ChevronDown size={18} aria-hidden="true"/></summary>
        <p>{answer}</p>
      </details>)}
    </div>
  </section>;
}
