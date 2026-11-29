# AutoRent · Programación Orientada a Eventos

Proyecto de cátedra de la Universidad de Oriente (UNIVO), Ingeniería en Desarrollo de Software. Docente: Ing. Adolfo Herrera. Entrega: 27 de noviembre de 2026.

AutoRent centraliza la disponibilidad, las reservas y el seguimiento de alquileres de Rent a Car Molina. La web y Android comparten una API. El alta de una reserva genera avisos para administración, los cambios de estado quedan en el historial y un Worker programado revisa vencimientos y recordatorios.

## Código y documentación

| Ruta | Contenido |
|---|---|
| [sites/autorent](sites/autorent/) | Web y API de la defensa, importadas de la revisión Sites `1297690`. Incluye Worker, migraciones D1 y pruebas. |
| [mobile](mobile/) | Cliente Flutter de la entrega Android 0.4.4. |
| [backend](backend/) y [database](database/) | API académica Express, esquema y migraciones MySQL para ejecución local. |
| [docs/poe](docs/poe/README.md) | Guía de ejecución, arquitectura, catálogo de eventos y documentos de la entrega. |
| [Guía de eventos para la defensa](docs/poe/defensa-eventos.md) | Emisor, oyentes, tareas programadas y rutas de código con líneas. |

[Aplicación web](https://autorent-molina.lovosdavid.chatgpt.site/) · [APK Android 0.4.4](https://github.com/DereckVentura/app_rentacar/releases/tag/v0.4.4)

Para levantar el proyecto y repetir las pruebas, siga la [guía de reproducción](docs/poe/README.md#ejecutar-la-aplicación).
