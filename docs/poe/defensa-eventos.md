# Tercera parte de la defensa · Diseño orientado a eventos

Dereck Enrique Ventura Benítez · 5 minutos · Láminas 6, 7 y 8.

Abra la raíz del repositorio en VS Code. Use `Ctrl+P` y escriba la ruta completa relativa a esa raíz con su línea. Los enlaces corresponden a la revisión web de la defensa.

| Dónde buscar | Qué explicar |
|---|---|
| [sites/autorent/app/api/v1/[...path]/route.ts:433](../../sites/autorent/app/api/v1/%5B...path%5D/route.ts#L433) | El POST recibe la solicitud. En 450 prepara la inserción. En 452 la ejecuta. La clave de reintento permite recuperar la misma reserva. |
| [sites/autorent/lib/pending-reservations.ts:25](../../sites/autorent/lib/pending-reservations.ts#L25) | La escritura crea una reserva pendiente. En 32 verifica que ninguna reserva activa cruce el intervalo. Ambas comparaciones son estrictas, así que dos reservas pueden ser contiguas. |
| [sites/autorent/drizzle/0004_autorent_v3.sql:33](../../sites/autorent/drizzle/0004_autorent_v3.sql#L33) | `AFTER INSERT` escucha el alta y genera un aviso por administrador. |
| [Confirmación administrativa, route.ts:501](../../sites/autorent/app/api/v1/%5B...path%5D/route.ts#L501) | La API verifica el permiso y ejecuta `validateReservationSql` en 508. La escritura guarda el estado confirmado y el plazo. |
| [Historial y avisos, 0004_autorent_v3.sql:20](../../sites/autorent/drizzle/0004_autorent_v3.sql#L20) | `AFTER UPDATE` reacciona al cambio. En 22–23 guarda el historial y en 24–30 genera los avisos correspondientes. |
| [sites/autorent/worker/index.ts:23](../../sites/autorent/worker/index.ts#L23) | La ejecución programada revisa vencimientos y recordatorios. La línea 10 gestiona envíos Web Push y Firebase con `Promise.allSettled`. |
| [sites/autorent/lib/reservation-lifecycle.ts:4](../../sites/autorent/lib/reservation-lifecycle.ts#L4) | Guarda la evidencia del vencimiento. En 18–30 prepara recordatorios para depósitos y recogidas. |

**Emisor y oyente.** La petición origina la operación. El alta guardada es el hecho que escucha el disparador SQL. El disparador conserva el aviso, que el cliente o los adaptadores pueden consultar después.

**Fallo de un consumidor.** Un fallo SQL del trigger puede impedir que la escritura se complete. Un fallo posterior de Web Push o Firebase conserva el estado y el aviso ya escritos en D1. La entrega se comprobó con receptores simulados.

**Programación orientada a eventos.** La versión presentada usa disparadores D1, invocaciones programadas del Worker y consumidores de avisos persistentes. La equivalencia con un bus explícito depende del criterio de la cátedra.
