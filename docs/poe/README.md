# AutoRent · Reproducción y documentación POE

AutoRent coordina la disponibilidad por vehículo y comunica las transiciones de una reserva de Rent a Car Molina. La web versión 25 y Android 0.4.4 comparten una API HTTPS que publica el catálogo de La Unión y San Miguel. [Aplicación pública](https://autorent-molina.lovosdavid.chatgpt.site/) · [Código de Android y Express](https://github.com/DereckVentura/app_rentacar).

La defensa corresponde a Programación Orientada a Eventos, Universidad de Oriente, con el Ing. Adolfo Herrera. La fecha de entrega es 27 de noviembre de 2026.

![Catálogo público de AutoRent](figuras/captura-inicio.png)

## Entregables

- [Documento de investigación IEEE](pdf/01_documento_investigacion_ieee.pdf).
- [Informe de cátedra UNIVO](pdf/02_informe_catedra_univo.pdf).
- [Artículo IEEE](pdf/03_articulo_ieee.pdf).
- [Guion audiovisual](video_guion.md).
- [Diseño orientado a eventos para la defensa](defensa-eventos.md).

## Arquitectura y eventos

![Clientes, Worker y almacenamiento](figuras/arquitectura.png)

React/Vinext reutiliza la interfaz y despliega el Worker de la web. Flutter comparte el flujo de Android sin duplicar la API. D1 coordina horarios, historial y avisos mediante SQL. R2 conserva imágenes privadas. Un servidor NestJS con EventEmitter2 y Socket.IO permite usar oyentes explícitos y otra estrategia de conexión. La alternativa Express/MySQL existe en el repositorio y se ejecuta por separado.

| Evento de negocio | Origen | Reacción |
|---|---|---|
| reserva.solicitada | Alta condicionada de reserva | Trigger agrega aviso para administración. |
| reserva.confirmada | Administración confirma | Trigger registra transición y aviso al cliente. |
| comprobante.adjuntado | Cliente carga imagen | El flujo guarda referencia privada y genera avisos. |
| deposito.verificado | Administración marca pago | Trigger registra estado pagada. |
| reserva.vencida | Revisión del plazo | Se guarda la expiración y se libera el período. |
| recogida.proxima | Worker programado | Se deduplica un recordatorio por reserva y hora. |
| alquiler.devuelto | Administración registra devolución | La transición a completada genera historial y aviso. |

Los nombres de la tabla identifican los eventos en el informe. En el código web, los registros y prefijos de aviso viven en las migraciones y el ciclo de vida. Para agregar un evento, defina su condición, sus datos mínimos, el destinatario y una clave estable. Añada una nueva migración para el disparador o una regla en el manejador programado. Pruebe idempotencia y permisos con una base local. Para incorporar un oyente externo, lea avisos por destinatario y avance el cursor tras la confirmación de entrega. Conserve el comportamiento de los otros consumidores si el nuevo falla.

## Ejecutar la aplicación

### Versión publicada

Abra el sitio público. Para Android 7.0 o posterior, instale el [APK 0.4.4](https://autorent-molina.lovosdavid.chatgpt.site/downloads/AutoRent.apk). El APK se conecta al origen HTTPS publicado. El catálogo se puede explorar sin autenticación. Use un ambiente de prueba para registrar solicitudes o comprobantes de demostración.

### API académica local y Flutter

Requisitos: Git, Node.js 24, MySQL 8.4, Flutter 3.47.8 con Dart 3.13.7 y Microsoft Edge para el comando web. Para compilar Android se requiere además el entorno Android dispuesto por flutter doctor.

```powershell
git clone https://github.com/DereckVentura/app_rentacar.git
cd app_rentacar
Copy-Item backend/.env.example backend/.env
```

Prepare la base de prueba de acuerdo con los scripts de database y con la guía de configuración del repositorio. Complete en backend/.env las credenciales de ese entorno y el nombre de base. Desde la raíz:

```powershell
cd backend
npm ci
npm run auth:setup
npm run db:migrate
npm run dev
```

Desde una segunda terminal, en la raíz:

```powershell
cd mobile
flutter pub get
flutter run -d edge --web-port=8080 --dart-define=API_BASE_URL=http://127.0.0.1:3000/api/v1
```

### Versión web de Sites y D1 local

El repositorio incluye la revisión web de Sites 1297690 en [sites/autorent](../../sites/autorent). Ejecute desde la raíz del repositorio:

```powershell
cd sites/autorent
npm run install:ci
npm run build
node scripts/verify-autorent.mjs
```

La integración usa D1 y R2 locales y datos ficticios. Para abrir una vista local, cree .dev.vars con un AUTH_SECRET de prueba. Aplique cada migración pendiente de drizzle por orden y arranque el servidor:

```powershell
Get-ChildItem drizzle -Filter '*.sql' | Sort-Object Name | ForEach-Object {
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "No se pudo aplicar $($_.Name)" }
}
npm run start
```

DB y BUCKET son enlaces de D1 y R2. AUTH_SECRET firma sesiones. Los canales push, Google y la revisión automática necesitan sus propios valores si se configuran. Use únicamente valores de prueba locales.

## Ejecutar pruebas

```powershell
Push-Location backend
npm test
npm run typecheck
Pop-Location
Push-Location mobile
flutter test
flutter analyze
Pop-Location
```

Para las pruebas del sitio, compile primero la revisión web. Desde la raíz del repositorio ejecute:

```powershell
Push-Location sites/autorent
node --disable-warning=ExperimentalWarning --experimental-transform-types --import ../../scripts/loader_poe.mjs --test "lib/*.test.ts"
node ../../scripts/verificar_integracion_poe.mjs
Pop-Location
```
