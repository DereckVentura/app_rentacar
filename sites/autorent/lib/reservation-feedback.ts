export const reviewPresets = [
  'Excelente servicio',
  'Entrega puntual',
  'Vehículo limpio y en buen estado',
  'La entrega podría mejorar',
] as const;

export function reservationFeedback(input: Record<string,unknown>) {
  if (input.omitir === true && input.comentario === undefined) {
    return {status:'omitida', message:null};
  }
  if (input.omitir !== undefined || typeof input.comentario !== 'string') return null;
  const message = input.comentario.trim();
  if (!message || message.length > 500 || /[\u0000-\u0009\u000b-\u000c\u000e-\u001f\u007f]/.test(message)) return null;
  return {status:'publicada', message};
}
