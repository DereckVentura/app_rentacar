# Guion de demostración · AutoRent

**Duración:** 4 minutos. **Ritmo:** aproximadamente 130 palabras por minuto. **Formato:** 1080p horizontal con subtítulos en español.

| Tiempo | Imagen o acción | Edición |
|---|---|---|
| 0:00–0:20 | Mostrar el catálogo en dos ventanas y resaltar la misma unidad. | Gancho con título y subtítulo. |
| 0:20–0:50 | Mostrar web y Android 0.4.4. Abrir la ficha y el calendario. | Destacar el vehículo y las horas. |
| 0:50–1:34 | Cliente y administrador lado a lado. Cotizar y solicitar en la base de ensayo. | Marcar código y aviso administrativo. |
| 1:34–2:18 | Confirmar la solicitud. Mostrar el estado del cliente y la carga de comprobante ficticio. | Resaltar el plazo y el cambio a pagada. |
| 2:18–3:03 | Mostrar la expiración preparada y volver a consultar el intervalo. | Usar un registro de prueba con plazo cumplido. Anotar si se fuerza una ejecución local. |
| 3:03–3:35 | Presentar el diagrama y los resultados del límite de noviembre. | Superponer las horas 22:13 y 22:12. |
| 3:35–4:00 | Mostrar título, equipo y acceso público. | Pantalla final con enlace y subtítulos. |

## Narración

### 0:00–0:20

Dos personas consultan el mismo vehículo y ambas ven disponible el horario que necesitan. Si una confirma primero, la segunda pantalla ya muestra información atrasada. En un alquiler también importa saber cuándo la administración confirma la solicitud y cuándo se libera una unidad.

### 0:20–0:50

AutoRent organiza ese proceso para Rent a Car Molina en La Unión y San Miguel. Desde la web o Android, el cliente abre el catálogo, consulta una ficha y elige el día y la hora de recogida y devolución. Si solo queda libre una parte del día, el sistema propone una hora que puede utilizar. Al calcular el total, la API comprueba otra vez el período y la tarifa.

### 0:50–1:34

En la ventana izquierda está nuestro cliente ficticio y en la derecha está la administración. Primero elegimos el vehículo y consultamos el precio. Después adjuntamos ambas caras de una licencia de prueba. En Android el formulario pide únicamente mes y año de vencimiento. Cuando solicitamos la reserva, el servidor vuelve a revisar los cruces en la misma escritura. La solicitud queda pendiente y la administración recibe un aviso. El código que aparece en la pantalla sirve para buscarla en ambas cuentas.

### 1:34–2:18

Ahora la administración revisa la solicitud y confirma. El cliente actualiza la vista para consultar el estado y el plazo de depósito. En esta demostración adjuntamos un comprobante ficticio en una base de ensayo. El sistema registra su recepción y permite consultar el estado. Al verificar el pago, la administración deja constancia de su decisión. El historial registra la transición y el centro de avisos la muestra. El envío por Web Push o Firebase depende del canal configurado y de la suscripción.

### 2:18–3:03

En este tercer caso preparamos una solicitud confirmada con el plazo cumplido y sin comprobante oportuno. Cuando el proceso revisa el vencimiento, el estado cambia, queda un registro y ese intervalo se vuelve a calcular como disponible. En la pantalla del cliente se puede revisar lo ocurrido. También verificamos una unidad con una reserva que terminaba a las diez y trece de la noche. El sistema aceptó empezar a esa hora y rechazó empezar un minuto antes. Así se distingue un cruce de dos reservas consecutivas.

### 3:03–3:35

React atiende las acciones de la web y Flutter presenta las pantallas de Android. Ambos consultan la misma API. El Worker recibe las peticiones y también ejecuta la revisión programada. Cuando cambia la reserva, D1 guarda el historial y puede generar un aviso. El envío externo ocurre después de esa escritura. Las pruebas locales reprodujeron la reserva contigua y comprobaron el límite de novecientos noventa y nueve mil novecientos noventa y nueve kilómetros.

### 3:35–4:00

AutoRent reúne el catálogo, la disponibilidad y los pasos de un alquiler en un mismo flujo. Este trabajo fue preparado por Dereck Enrique Ventura Benítez, David Francisco Lovos Argueta, Andersson Wilfredo Vargas Reyes, Edwin David Díaz Acosta y Luis Román Lino Merino para Programación Orientada a Eventos. El sitio de AutoRent permite consultar la flota pública y descargar el APK.

## Preparación de la grabación

- Configure captura horizontal a 1920 × 1080 y revise el nivel de micrófono.
- Abra dos sesiones independientes con cuentas ficticias en el entorno de ensayo.
- Prepare licencia y comprobante ficticios y una reserva de expiración.
- Active los subtítulos y revise nombres, horas y términos antes de exportar.
- Deje a mano las capturas públicas y el diagrama si la conexión falla.
- Suba el video a un medio autorizado y pruebe su enlace con una sesión invitada. **Pendiente:** grabación y enlace del video.
