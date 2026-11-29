**Resumen—** Este trabajo presenta AutoRent para coordinar disponibilidad, reservas y alquileres de Rent a Car Molina en La Unión y San Miguel. Se describe cómo la interfaz, la API, los disparadores SQL y el Worker reaccionan a eventos. Se evaluaron la integridad de intervalos, la deduplicación, el kilometraje y la comunicación de cambios usando pruebas del repositorio, una integración D1 local y consultas públicas de lectura. En el caso de noviembre, el límite entre reservas permitió iniciar a las 22:13 y rechazó el intento a las 22:12.

**Palabras clave—** programación orientada a eventos, reservas, idempotencia, disponibilidad, D1, Flutter.

# I. Introducción

## A. Caso de estudio

Alquilar una unidad requiere coordinar la disponibilidad por vehículo, dos puntos de servicio y la tarifa vigente. Una consulta de catálogo es una fotografía temporal. Entre el inicio de la búsqueda y el envío de la solicitud pueden registrarse otras operaciones. El servidor debe resolver esta competencia a partir de los datos vigentes. Después, cada participante necesita conocer el estado que determina su siguiente acción.

AutoRent aplica este problema al catálogo de Rent a Car Molina con puntos de entrega en La Unión y San Miguel. La aplicación ofrece acceso por web y Android. La versión estudiada corresponde a la web 25 y al APK Android 0.4.4 [1]. El caso describe una necesidad del flujo de alquiler y la respuesta del software. No se cuantificaron frecuencia de conflictos, ingresos ni satisfacción de clientes.

## B. Pregunta y objetivo

¿Cómo conservar la disponibilidad por unidad y comunicar cambios de estado entre usuarios que operan en momentos y dispositivos diferentes? El objetivo fue describir y verificar las principales reacciones del sistema, con énfasis en la reserva contigua, el conflicto y la persistencia de avisos.

<!-- column -->

# II. Metodología

## A. Delimitación y evidencias

Se revisaron las rutas de reserva, las migraciones, los manejadores de interfaz y el Worker de la versión desplegada. Se identificaron los eventos observables y sus consumidores. Se ejecutaron tres conjuntos de pruebas y dos escenarios de integración local. Los datos personales usados en la integración fueron ficticios. Las consultas públicas solo leyeron salud, catálogo y descarga.

La verificación del intervalo usó una reserva previa que terminaba a las 22:13 del 30 de noviembre de 2026, en hora de El Salvador. Se consultó un horario contiguo y se comparó con otro que comenzaba un minuto antes. La escritura se evaluó en D1 local. La consulta pública comprobó la disponibilidad sin enviar una solicitud real.

## B. Criterios de aceptación

Se registró si la API aceptaba el límite exclusivo, rechazaba un solapamiento y resolvía un reintento con la misma clave. Para kilometraje se compararon el máximo permitido y valores fuera de rango. Se comprobó que el formulario Android permitiera seleccionar mes y año. La prueba de comunicación empleó proveedores simulados y verificó la preparación y recepción simulada de las solicitudes de envío.

<!-- page -->

# III. Diseño del sistema

## A. Niveles de reacción

React asocia eventos de interfaz con manejadores [2]. Flutter organiza la interfaz con widgets y separa la presentación del acceso a la API [3]. Ambos clientes delegan las decisiones de disponibilidad y permisos al mismo servicio público. La consulta inicial orienta al usuario y la comprobación en el servidor decide si una solicitud puede guardarse.

En el Worker, fetch recibe las peticiones y scheduled se ejecuta cuando se activa la programación [4]. D1 ofrece consultas preparadas y operaciones por lote [5]. El alta y el cambio de estado disparan reacciones SQL. La base guarda los avisos que el centro interno y las integraciones de entrega pueden consumir.

![Arquitectura de los clientes, Worker y almacenamiento](figuras/arquitectura.png)

## B. Alternativas de implementación

EventEmitter de Node.js define emisores y oyentes registrados en el proceso [6]. NestJS integra ese estilo mediante decoradores y la biblioteca EventEmitter2 [7]. Socket.IO es una alternativa para comunicación de baja latencia con conexiones mantenidas [8]. Estos mecanismos permitirían explicitar tipos y suscripciones internas, a cambio de integrar otro servidor o un canal de conexión persistente.

AutoRent conserva el despliegue Workers y registra efectos en D1. La versión evaluada combina disparadores, repositorio de avisos y adaptadores. Express/MySQL permanece disponible como alternativa académica con una instalación propia.

<!-- column -->

## C. Disponibilidad e idempotencia

AutoRent representa cada período con un inicio incluido y un fin excluido. Dos intervalos se cruzan si el inicio del primero es anterior al fin del segundo y el fin del primero es posterior al inicio del segundo. La igualdad en la frontera no constituye cruce. Las fechas se transportan con zona, se normalizan a UTC y se presentan en el horario de El Salvador.

Una cotización comprueba el estado operativo, la tarifa, los puntos de servicio y los cruces. El cliente adjunta su documentación y confirma la solicitud. Al escribir, una condición SQL verifica nuevamente el vehículo, la tarifa, los puntos y los demás intervalos activos. La comprobación y el alta forman una sola declaración. La clave de operación permite identificar la repetición de una solicitud cuando una respuesta se pierde. Una clave repetida con otro contenido produce un conflicto.

## D. Persistencia de eventos

El trigger de alta incorpora un aviso por destinatario de administración. Un trigger de cambio registra el estado previo, el estado nuevo, el actor cuando está disponible, la nota y el instante. Ese trigger incorpora avisos para la cuenta correspondiente y para administración en casos específicos. El archivo del comprobante se conserva en R2 y sus referencias se registran en D1.

El Worker separa el envío de avisos del resultado de la consulta o mutación. Después de una respuesta satisfactoria puede continuar el trabajo asociado al envío. Cada adaptador consulta avisos posteriores al cursor de la suscripción. FCM es un canal de mensajería para aplicaciones cliente [9]. Una suscripción vencida puede retirarse cuando el proveedor la identifica como inválida. El aviso en D1 conserva una evidencia consultable.

<!-- page -->

## E. Tres flujos de negocio

**Solicitud.** El cliente selecciona vehículo, horas y puntos, revisa el total y adjunta una licencia. Si la inserción es válida, el trigger genera el aviso administrativo. La respuesta identifica la reserva que quedó pendiente.

**Confirmación y comprobante.** Administración confirma y fija el plazo. El cambio genera historial y aviso. El cliente adjunta el comprobante. El registro de recepción y la verificación del depósito permiten que administración deje constancia del cambio a pagada.

**Vencimiento.** Una comprobación del plazo identifica la reserva confirmada sin comprobante oportuno. Se registra la expiración y cambia el estado. El bloque activo deja de impedir nuevos horarios. El historial conserva la decisión y el centro de avisos presenta el resultado.

![Efectos de una confirmación en D1 y el Worker](figuras/eventos.png)

## F. Fallos y recuperación

Una clave única reduce duplicados en los recordatorios y avisos. El envío externo se ejecuta en paralelo por canal con gestión de resultados independientes. Si se produce un error, el Worker registra el problema. El estado de reserva confirmado permanece consultable porque se escribió antes de iniciar el envío. El cursor avanza cuando el proveedor acepta el aviso. La aplicación puede revisar el canal en una invocación posterior.

<!-- column -->

# IV. Resultados

## A. Ejecución

La Tabla I resume los resultados de las ejecuciones del 27 de noviembre de 2026. Los conjuntos tienen alcances distintos. Express/MySQL corresponde a la API académica. La lógica del sitio y la integración D1 se corresponden con la web publicada. Flutter cubre pantallas y lógica de aplicación.

**TABLA I**

*Verificaciones por entorno*

| Conjunto | Evidencia |
|---|---|
| API Express | 95 pruebas aprobadas. |
| Lógica del sitio | 15 pruebas aprobadas. |
| Flutter | 8 pruebas aprobadas y análisis estático sin incidencias. |
| D1 local | Reserva contigua, conflicto e idempotencia comprobados. |
| Canales de aviso | Web Push y FCM comprobados con receptores simulados. |
| Público | Salud, catálogo y descarga 0.4.4 comprobados. |

## B. Interpretación

La prueba D1 aceptó la solicitud que empezaba a las 22:13. El intento de iniciar a las 22:12 devolvió HTTP 409. Al reenviar la petición válida con la misma clave, se recuperó la reserva previa. La consulta pública reprodujo el límite de disponibilidad de la unidad sin efectuar una escritura.

El servicio aceptó el kilometraje 999999 y rechazó 1000000, fracciones y negativos. Flutter verificó la selección de mes y año. Android normaliza el vencimiento al último día del mes para mantener compatibilidad con la API de fechas.

<!-- page -->

## C. Alcances de la evidencia

Los conteos prueban los escenarios enumerados. Las pruebas simuladas confirman el contrato de entrega de avisos y dejan pendiente el comportamiento en dispositivos físicos. Las consultas públicas muestran que el sitio y el instalador respondieron en el momento de la comprobación. Se requiere una evaluación aparte para medir retrasos bajo carga, fallos reales de proveedores, tasas de uso y experiencia de usuarios.

La arquitectura documentada presenta reacciones por eventos y persistencia de avisos. Queda pendiente la aceptación del criterio académico que pide un bus explícito y múltiples oyentes tipados. Si la cátedra requiere ese mecanismo adicional, una extensión podría extraer un catálogo de tipos y procesadores, con pruebas de fallos y reenvíos.

# V. Conclusiones

El control de intervalos con fin exclusivo permitió registrar una reserva contigua e impidió el cruce de un minuto. La idempotencia redujo el riesgo de duplicar una solicitud por reintento. Los disparadores guardaron efectos de negocio que el Worker puede entregar por más de un canal. Android y web comparten las validaciones de la API.

La evaluación sustenta la integridad de las operaciones probadas y la existencia de un mecanismo de reacción observable. Permanecen como trabajo posterior la validación en teléfono físico, la entrega de avisos reales y la medición de rendimiento. Un siguiente estudio puede observar a clientes y administradores en un entorno de prueba y medir desde la creación del aviso hasta su recepción con la misma clave de correlación.

<!-- column -->

# Referencias

[1] DereckVentura, “AutoRent para Android 0.4.4,” GitHub, 2026. [Release y código](https://github.com/DereckVentura/app_rentacar/releases/tag/v0.4.4).

[2] React, “Responding to Events.” [Documentación oficial](https://react.dev/learn/responding-to-events).

[3] Flutter, “Flutter architectural overview.” [Documentación oficial](https://docs.flutter.dev/resources/architectural-overview).

[4] Cloudflare, “Scheduled Handler,” 2026. [Documentación oficial](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/).

[5] Cloudflare, “D1 Database,” 2026. [Documentación oficial](https://developers.cloudflare.com/d1/worker-api/d1-database/).

[6] Node.js, “Events.” [Documentación oficial](https://nodejs.org/api/events.html).

[7] NestJS, “Events.” [Documentación oficial](https://docs.nestjs.com/techniques/events).

[8] Socket.IO, “Introduction.” [Documentación oficial](https://socket.io/docs/v4/).

[9] Google, “Firebase Cloud Messaging.” [Documentación oficial](https://firebase.google.com/docs/cloud-messaging).

Fecha de consulta de las referencias web: 27 de noviembre de 2026.
