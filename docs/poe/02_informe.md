# Introducción

AutoRent permite consultar y gestionar el alquiler de vehículos para el caso de Rent a Car Molina. El alcance geográfico incluye La Unión y San Miguel, puntos disponibles en el catálogo publicado. El trabajo estudia la respuesta de las interfaces, el servidor y los datos ante una solicitud, una decisión administrativa y el vencimiento de un depósito. Se documentan la web versión 25 y Android 0.4.4 al 27 de noviembre de 2026.

## Identificación y control de versiones

**Tabla 1**

*Control del documento*

| Versión | Fecha | Estado | Cambio |
|---|---|---|---|
| 1.0 | 27/11/2026 | Entrega académica | Informe de AutoRent, web 25 y Android 0.4.4. |

La revisión docente está pendiente. La revisión del código web es 1297690 y la del APK 0.4.4 es 5f104e5.

# Capítulo I. El problema

## 1.1 Planteamiento

Gestionar una flota requiere saber qué unidad se encuentra libre entre dos horas y qué solicitudes siguen activas. Si dos clientes consultan antes de confirmar, ambos pueden ver un horario que después resulte incompatible. Además, las decisiones administrativas cambian las acciones disponibles para el cliente. La pregunta de ingeniería es cómo mantener horarios y estados coherentes entre distintos usuarios y dispositivos.

## 1.2 Justificación

El catálogo compartido ofrece una referencia de horarios y tarifas. El servidor revisa las condiciones al recibir la solicitud y conserva el historial para que sea posible explicar por qué cambió una reserva. Los avisos orientan al cliente hacia el siguiente paso.

## 1.3 Objetivos

**General.** Documentar e implementar la coordinación de horarios, solicitudes y alquileres en una aplicación web y Android para el caso de Rent a Car Molina.

1. Validar el intervalo, el precio, los puntos de servicio y la vigencia de la licencia.
2. Registrar y comunicar cambios de estado, comprobantes y vencimientos.
3. Verificar las reglas críticas con pruebas repetibles y documentar su uso.

## 1.4 Alcance y delimitaciones

El alcance comprende catálogo, acceso, cotización, licencia, reserva, comprobante, decisión administrativa, entrega, devolución e historial. Se usa un caso local con puntos en La Unión y San Miguel. Las pruebas privadas se ejecutaron con datos ficticios. Quedan pendientes el estudio de campo, la validación con usuarios del negocio y la medición del efecto comercial.

# Capítulo II. Marco teórico

## 2.1 Programación orientada a eventos

Un evento es una ocurrencia que provoca una reacción. React permite asociar manejadores a acciones de la interfaz (React, s. f.). En Workers, una petición activa el manejador fetch y una invocación planificada, scheduled (Cloudflare, 2026b). En D1, una modificación de reservas puede activar un disparador SQL.

## 2.2 Observador y publicación-suscripción

El patrón observador establece una relación entre un productor y las funciones que reaccionan a un cambio. EventEmitter de Node.js ejemplifica el registro y la emisión en memoria (Node.js, s. f.). AutoRent registra efectos persistentes en D1. El centro de avisos lee los registros de la cuenta y los adaptadores de entrega buscan los destinados a suscripciones habilitadas. Esta persistencia permite que los consumidores externos procesen avisos después de la escritura original.

## 2.3 Elección de la tecnología

**Tabla 2**

*Comparación de alternativas*

| Alternativa | Curva y soporte de eventos | Comunidad y despliegue |
|---|---|---|
| React/Vinext, Workers y D1 | Aprovecha la interfaz existente y ofrece manejadores de interfaz, HTTP, calendario y disparadores SQL. | Dispone de documentación oficial y usa los enlaces administrados de Sites. |
| NestJS, EventEmitter2 y Socket.IO | Añade módulos, decoradores y un bus explícito. Requiere integrar conexiones y consumidores. | Tiene documentación oficial y necesita un entorno de ejecución compatible con su servidor y conexiones. |
| Express y MySQL | Reutiliza la API académica inicial. Las reacciones se organizan con transacciones, servicios y tareas. | El repositorio incluye los scripts. Requiere Node, MySQL y configuración propia. |

La versión publicada conserva la interfaz React y dispone de almacenamiento compartido para web y Android. NestJS (s. f.) documenta un bus en proceso. Socket.IO (s. f.) describe una opción de conexión de tiempo real.

# Capítulo III. Desarrollo del sistema

## 3.1 Requisitos

**Tabla 3**

*Requisitos funcionales y de calidad*

| ID | Requisito | Criterio |
|---|---|---|
| RF-01 | Consultar catálogo y horarios. | Se muestran unidades y se proponen franjas libres. |
| RF-02 | Cotizar, adjuntar licencia y solicitar. | La API revalida licencia, precio, puntos e intervalo. |
| RF-03 | Revisar solicitud y depósito. | Administración toma una decisión y registra la verificación. |
| RF-04 | Registrar entrega y devolución. | El kilometraje es entero de 0 a 999.999 km y la lectura de regreso conserva el orden. |
| RF-05 | Consultar historial y avisos propios. | La consulta comprueba sesión y propiedad. |
| RNF-01 | Mantener integridad entre solicitudes. | Se impiden cruces y se admiten reintentos idempotentes. |
| RNF-02 | Proteger la documentación. | Las imágenes privadas exigen acceso autorizado. |
| RNF-03 | Aislar efectos externos. | Se registra un fallo de envío sin revertir la respuesta previa. |

## 3.2 Componentes y arquitectura

React/Vinext y Flutter consumen una API HTTPS común. El Worker atiende las peticiones y la revisión programada. D1 guarda estados, historial y avisos. R2 conserva las imágenes privadas. La figura presenta las fronteras entre clientes, reglas, datos y adaptadores.

![Arquitectura de la versión publicada](figuras/arquitectura.png)

## 3.3 Catálogo de eventos

Los nombres con punto identifican eventos en esta documentación. Los prefijos new:, status:, deposit-warning: y pickup: corresponden a claves persistidas. Los identificadores son números y los instantes se guardan como cadenas ISO 8601.

**Tabla 4**

*Eventos y consumidores implementados*

| Evento documentado | Emisor y datos mínimos | Consumidor y efecto |
|---|---|---|
| reserva.solicitada | INSERT de reserva. ID, código, cliente y fecha. | Trigger de alta. Genera un aviso por administrador. |
| reserva.confirmada | Decisión administrativa. ID, estado, nota y plazo. | Trigger de cambio. Agrega historial y aviso al cliente. |
| comprobante.adjuntado | Carga privada. Reserva, clave de imagen y fecha. | Actualización y avisos de recepción. R2 conserva la imagen. |
| deposito.verificado | Registro de pago. Reserva, actor y estado. | Trigger de cambio. Registra estado pagada y aviso. |
| reserva.vencida | Revisión del plazo. ID, límite y comprobante tardío o ausente. | Lote D1 y trigger. Registra vencimiento, avisa y libera intervalo. |
| recogida.proxima | Manejador programado. ID, cliente y hora de inicio. | Aviso pickup: deduplicado y procesado por los consumidores. |
| alquiler.devuelto | Devolución. ID, actor y kilometraje de regreso. | Actualiza a completada. Trigger agrega historial y aviso. |

## 3.4 Flujos y secuencia

**Flujo 1. Solicitud.** El cliente obtiene una cotización, adjunta la licencia y solicita. La API registra la reserva si el intervalo sigue libre. El trigger agrega el aviso administrativo. Una vez respondida la petición, el Worker puede activar los adaptadores de entrega.

**Flujo 2. Confirmación y comprobante.** Administración confirma y el cliente consulta el plazo. Al adjuntar el comprobante, se registra su recepción. Administración comprueba el depósito y marca el pago. El cliente ve el estado actualizado.

**Flujo 3. Vencimiento.** El manejador de revisión detecta una reserva confirmada cuyo plazo terminó sin comprobante oportuno. D1 registra el vencimiento y el cambio de estado. La disponibilidad vuelve a calcularse considerando los estados que bloquean.

![Secuencia de solicitud y confirmación](figuras/secuencia.png)

## 3.5 Modelo de datos

Una reserva relaciona cliente, vehículo, puntos de servicio y licencia. El historial registra transiciones. Cada aviso pertenece a una cuenta. Las referencias a imágenes apuntan al almacenamiento privado.

![Entidades principales y sus relaciones](figuras/datos.png)

# Capítulo IV. Implementación

## 4.1 Tecnologías y versiones

**Tabla 5**

*Configuración documentada*

| Componente | Versión o evidencia |
|---|---|
| Web | React 19.2.6, Next 16.3.4 como compatibilidad de API, Vinext 1.0.0-beta.5 y TypeScript 5.9.3. |
| Worker y datos | Cloudflare Workers, D1, R2, Drizzle ORM 0.45.2 y migraciones SQL. |
| Android | Flutter 3.47.8, Dart 3.13.7, APK 0.4.4+9, Android 7.0 o posterior. |
| Pruebas | Node 24.22.1, Miniflare con D1 y R2 locales y proveedores push simulados. |
| API académica alternativa | Express 5.3.0, TypeScript 7.0.2 y MySQL 8.4. |

## 4.2 Organización y configuración

mobile/lib contiene Flutter y mobile/test sus pruebas. backend y database conservan la API académica y el esquema MySQL. El checkout de Sites contiene app, components, worker, lib y drizzle. La revisión de la web 25 proviene del repositorio de Sites. El repositorio GitHub contiene Android y la API académica alternativa.

En la web, AUTH_SECRET firma sesiones. DB y BUCKET son enlaces del entorno. La autenticación de Google y los canales de entrega requieren configuraciones propias. Se preserva la privacidad de licencias y comprobantes usando datos ficticios en pruebas.

## 4.3 Decisiones técnicas

Los intervalos se guardan en UTC y se muestran en la zona de El Salvador. El final exclusivo permite períodos contiguos. El cliente propone una hora libre, la API comprueba el intervalo y la inserción condicionada protege la escritura concurrente. Una clave de idempotencia distingue el reintento de una solicitud distinta.

El aviso se registra antes del envío externo. Una clave única deduplica recordatorios y un cursor por suscripción limita reenvíos ya confirmados. Promise.allSettled aísla los adaptadores. La latencia, la entrega en dispositivos y la frecuencia de reenvíos con proveedores reales quedan por medir.

# Capítulo V. Guía de instalación y uso

## 5.1 Acceso a la versión publicada

1. Abra el [sitio AutoRent](https://autorent-molina.lovosdavid.chatgpt.site/) en un navegador actualizado.
2. Para Android, abra **Descargas**.
3. Descargue AutoRent 0.4.4.
4. Abra el APK en un dispositivo con Android 7.0 o posterior.
5. Siga las indicaciones del sistema para instalarlo.
6. Abra AutoRent y compruebe que carga el catálogo.

Se comprobó la respuesta pública y se verificó la firma del APK. Queda pendiente una instalación en un teléfono físico.

## 5.2 Reproducción local

Clone el repositorio y prepare MySQL de prueba con la guía del README. Copie backend/.env.example a backend/.env y complete la conexión y la firma local. Desde la raíz ejecute:

```powershell
cd backend
npm ci
npm run db:migrate
npm run dev
```

Desde otra terminal, en la raíz:

```powershell
cd mobile
flutter pub get
flutter run -d edge --web-port=8080 --dart-define=API_BASE_URL=http://127.0.0.1:3000/api/v1
```

La guía de reproducción incluye la preparación de D1 y los comandos de prueba. Express/MySQL y la web desplegada son entornos distintos.

# Capítulo VI. Pruebas realizadas

## 6.1 Método y resultados

Las pruebas se repitieron el 27 de noviembre. La integración empleó D1 local y simuló los proveedores de avisos. Las consultas públicas se limitaron a rutas de lectura.

**Tabla 6**

*Resultados de la verificación*

| ID | Caso o conjunto | Resultado |
|---|---|---|
| CP-01 | Express y validaciones de API | 95 pruebas aprobadas. |
| CP-02 | Lógica del sitio | 15 pruebas aprobadas. Incluye límites y fin exclusivo. |
| CP-03 | Flutter | 8 pruebas aprobadas. Análisis estático sin incidencias. |
| CP-04 | Reserva contigua en D1 | Inicio 22:13 del 30/11 aceptado. A las 22:12, HTTP 409. La misma clave devolvió la reserva existente. |
| CP-05 | Kilometraje en D1 | 999999 aceptado. 1000000, negativos y fracciones rechazados. |
| CP-06 | Web Push y FCM | Integración aprobada con receptores simulados. |
| CP-07 | Web y descarga | Salud, catálogo por horario e instalador público 0.4.4 comprobados. |
| CP-08 | Ciclo de vida con D1 y R2 locales | Revisión, confirmación, comprobante, pago, historial, avisos y programación comprobados. |

## 6.2 Pendientes de evaluación

Se requiere instalación en un aparato Android, verificación de avisos reales y una prueba de uso con una persona externa al equipo. También queda por confirmar con el docente si acepta los disparadores y consumidores persistentes como equivalentes al bus dedicado descrito en la guía.

# Capítulo VII. Manual de usuario

## 7.1 Destinatarios y concepto de operaciones

El manual se dirige a clientes con cuenta y responsables de administración. Su estructura de operaciones, procedimientos, mensajes y glosario se adapta a IEEE 1063-2001 (IEEE, 2001). El proceso empieza al consultar una unidad. El cliente solicita, administración toma una decisión y se gestiona el depósito cuando corresponde. Las horas se muestran en el horario de El Salvador.

## 7.2 Cliente: consultar y solicitar

1. Abra el catálogo.
2. Seleccione una unidad.
3. Presione **Elegir fechas**.
4. Elija día y hora de recogida y devolución.
5. Seleccione los puntos de servicio.
6. Presione **Consultar disponibilidad**.
7. Adjunte ambas caras de su licencia.
8. En Android, seleccione mes y año de vencimiento.
9. Confirme su celular de contacto.
10. Lea y acepte los documentos requeridos.
11. Presione **Solicitar reserva**.
12. Consulte el código y el estado en **Mis reservas**.

**Resultado esperado.** La solicitud aparece pendiente de revisión. Android envía el último día del mes seleccionado por compatibilidad con la API.

## 7.3 Cliente: adjuntar un comprobante

1. Abra **Mis reservas**.
2. Seleccione la solicitud confirmada.
3. Consulte los datos y el plazo.
4. Adjunte una foto legible del comprobante.
5. Consulte los cambios de estado en los avisos.

## 7.4 Administración: revisar y cerrar

1. Ingrese con una cuenta de administración.
2. Abra **Reservas y alquileres**.
3. Busque el código de la solicitud.
4. Revise la licencia adjunta.
5. Registre la decisión.
6. Revise el comprobante cuando esté disponible.
7. Registre el pago tras comprobarlo.
8. Registre la entrega y el kilometraje de salida.
9. Registre la devolución y el kilometraje de regreso.

En el editor de flota, escriba el kilometraje en dígitos, sin separador de miles, y guarde.

## 7.5 Mensajes y resolución

**Tabla 7**

*Mensajes, causas y acción*

| Mensaje o condición | Causa y acción |
|---|---|
| Las fechas seleccionadas ya están reservadas. Elige otras fechas. | Hay cruce. Revise otra franja o unidad. |
| Ingresa un kilometraje entero de 0 a 999.999 km. | El valor es inválido. Escriba de uno a seis dígitos. |
| La licencia está vencida. | El vencimiento es previo a la fecha actual. Revise una licencia vigente. |
| Inicia sesión nuevamente. | La sesión requiere renovación. Acceda y repita la operación. |

## 7.6 Glosario

- **Cotización.** Importe calculado para un vehículo y período.
- **Solapamiento.** Dos intervalos comparten tiempo para la misma unidad.
- **Vencimiento.** Cierre de una reserva tras agotarse su plazo.
- **Aviso.** Mensaje persistente de una cuenta.
- **Comprobante.** Imagen de un documento de depósito para revisión.

# Conclusiones y recomendaciones

AutoRent protege la disponibilidad mediante una validación al momento de reservar y conserva los cambios que interesan a clientes y administración. La prueba del 30 de noviembre confirmó que el sistema admite un horario contiguo y rechaza el cruce. También se verificó el límite de kilometraje y la selección de mes y año en Android.

Para ampliar la evaluación, se propone observar un uso completo con cuentas de prueba, medir el envío de avisos en dispositivos reales y confirmar el criterio docente sobre la arquitectura. Un bus con contratos tipados puede evaluarse si la rúbrica lo exige.

# Referencias

Cloudflare. (2026a). *D1 Database*. [Documentación oficial](https://developers.cloudflare.com/d1/worker-api/d1-database/).

Cloudflare. (2026b). *Scheduled handler*. [Documentación oficial](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/).

DereckVentura. (2026). *AutoRent: Release Android 0.4.4* [Software]. GitHub. [Versión publicada](https://github.com/DereckVentura/app_rentacar/releases/tag/v0.4.4).

Firebase. (s. f.). *Firebase Cloud Messaging*. Google. [Documentación oficial](https://firebase.google.com/docs/cloud-messaging).

Flutter. (s. f.). *Flutter architectural overview*. [Documentación oficial](https://docs.flutter.dev/resources/architectural-overview).

IEEE. (2001). *IEEE standard for software user documentation* (IEEE Std 1063-2001). [Ficha del estándar](https://standards.ieee.org/ieee/1063/1554/).

NestJS. (s. f.). *Events*. [Documentación oficial](https://docs.nestjs.com/techniques/events).

Node.js. (s. f.). *Events*. [Documentación oficial](https://nodejs.org/api/events.html).

React. (s. f.). *Responding to events*. [Documentación oficial](https://react.dev/learn/responding-to-events).

Socket.IO. (s. f.). *Introduction*. [Documentación oficial](https://socket.io/docs/v4/).

# Anexos

## A. Capturas de la web

Las figuras muestran la portada del catálogo y una ficha pública. La secuencia de la figura 2 y el capítulo VII explican las operaciones privadas.

![Inicio y carrusel del catálogo publicado](figuras/captura-inicio.png)

![Ficha pública de un vehículo](figuras/captura-ficha.png)

## B. Trazabilidad

**Tabla 8**

*Trazabilidad de requisitos, implementación y pruebas*

| Requisito | Implementación | Prueba | Manual |
|---|---|---|---|
| RF-01, RNF-01 | availability.ts y SQL condicionado | CP-02, CP-04, CP-07 | 7.2 |
| RF-02, RNF-02 | driver-document-service.ts y controles de acceso | CP-03, CP-04 | 7.2 |
| RF-03, RF-05 | reservation_v3_status y recepción de comprobante | CP-06, CP-08 | 7.3, 7.4 |
| RF-04 | mileage.ts y formularios | CP-01, CP-02, CP-05 | 7.4 |
| RNF-03 | worker/index.ts y adaptadores Web Push y FCM | CP-06 | 7.3 |

## C. Formato y revisión

La portada usa la referencia suministrada. Área, línea y módulo son denominaciones temáticas para esta entrega y quedan sujetas a la nomenclatura oficial que indique la cátedra. El documento de investigación tiene un máximo de dos páginas según la guía adjunta.
