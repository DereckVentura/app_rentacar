**Resumen—** AutoRent coordina la disponibilidad, las reservas y la entrega de vehículos de Rent a Car Molina en La Unión y San Miguel. Una aplicación web React/Vinext y un cliente Android Flutter usan una API en Cloudflare Workers. Una escritura condicionada protege los horarios y las transiciones persistidas generan avisos.

**Palabras clave—** alquiler de vehículos, disponibilidad, programación orientada a eventos, persistencia, notificaciones.

# I. Planteamiento del problema

El alquiler exige relacionar una unidad, un intervalo, una tarifa y dos puntos de servicio. Si dos personas consultan la misma unidad, ambas pueden ver un horario que cambia antes de enviar su solicitud. Una vez reservada, el cliente también necesita saber cuándo la administración confirma o cuándo vence el plazo de depósito.

El caso toma como referencia a Rent a Car Molina y los puntos de La Unión y San Miguel que ofrece AutoRent. El estudio analiza la coordinación desde el software. La operación comercial y la satisfacción de clientes quedan por evaluar.

# II. Justificación y objetivos

**Objetivo general.** Diseñar una aplicación web y Android para reservar vehículos por horario y comunicar transiciones a clientes y administración.

**Objetivos específicos.** Comprobar disponibilidad, tarifa y vigencia de la licencia al solicitar. Registrar y comunicar los cambios del alquiler. Verificar las reglas de horario y kilometraje mediante pruebas repetibles.

# III. Marco teórico

Un evento representa una ocurrencia que activa una reacción. En React, una interacción activa un manejador [1]. En Workers, una invocación programada puede activar scheduled [2]. Los cambios persistidos también pueden originar reacciones mediante disparadores SQL. Estos mecanismos sustentan la propuesta.

# IV. Metodología y diseño

Se identificaron actores y reglas de disponibilidad. Se revisó la implementación publicada [3] y se seleccionaron pruebas locales con datos ficticios. Las consultas a la web se limitaron a la lectura.

<!-- column -->

El intervalo [inicio, fin) admite que un alquiler empiece cuando termina otro. Una inserción condicionada comprueba los cruces en la misma escritura. Al confirmar una reserva, el cambio de estado agrega un registro al historial y un aviso. El centro de avisos consulta ese registro y los adaptadores Web Push y FCM pueden distribuirlo a suscripciones activas.

![Reacciones a la confirmación de una reserva](figuras/eventos.png)

# V. Resultados esperados

Se espera aceptar horarios contiguos, impedir la asignación simultánea de períodos incompatibles y mostrar al cliente el estado de su solicitud. Los avisos y el historial deben facilitar el seguimiento. La rentabilidad y los tiempos de entrega de avisos con tráfico real quedan fuera de estas pruebas.

# VI. Conclusiones

La propuesta combina un control de disponibilidad compartido con reacciones a acciones de interfaz, cambios de datos e invocaciones programadas. Esta estructura permite demostrar las reglas de la reserva y la comunicación de sus transiciones mediante casos verificables.

# Referencias

[1] React, “Responding to Events.” [Documentación oficial](https://react.dev/learn/responding-to-events).

[2] Cloudflare, “Scheduled Handler.” [Documentación oficial](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/).

[3] DereckVentura, “AutoRent,” código y release 0.4.4. [Repositorio](https://github.com/DereckVentura/app_rentacar).
