# ADR 0009 — Usamos SSE para el seguimiento en tiempo real

- **Estado:** propuesto
- **Fecha:** 2026-10-28
- **Participaron:** _(a completar por el equipo)_

## Contexto

El pasajero y el chofer tienen que ver el estado del viaje y la posición del chofer sin recargar (`docs/requisitos.md` 5.5). La cátedra pide WebSocket o SSE justificado, y que se defina qué pasa cuando la conexión se corta y se reconecta: el cliente tiene que recuperar el estado actual sin quedar desincronizado.

Restricciones:
- El flujo es de un solo sentido: el servidor avisa y el cliente actúa por la API REST (aceptar, cancelar, iniciar).
- Todo pedido pasa por `autenticar`, `requerirRol` y la autorización por recurso. El grupo atacante va a probar tokens ajenos y viajes de otros contra este endpoint.
- El front es HTML y JavaScript sin librerías. El `EventSource` del navegador no permite mandar el encabezado `Authorization`, así que el front lee el stream con `fetch`.
- `trips` corre en una sola instancia (`docs/arquitectura.md` 13), así que un emisor de eventos en memoria alcanza.

## Opciones consideradas

### Opción A — Server-Sent Events sobre HTTP, con snapshot al conectar
- Ventajas:
  - Es una respuesta HTTP más: pasa por el mismo `helmet`, CORS, `autenticar` y `requerirRol` que el resto, y la autorización por recurso se resuelve en un caso de uso antes de abrir el stream.
  - El token viaja en el encabezado, no en la URL, así que no queda en logs ni en el historial.
  - No hace falta ninguna librería nueva.
  - La reconexión es simple: al conectar, el servidor siempre manda primero un `estado` con el snapshot. No hay cola de eventos perdidos ni `Last-Event-ID` que mantener.
- Desventajas:
  - Solo va del servidor al cliente.
  - Con `fetch` el front tiene que reconectar él mismo y parsear el formato `text/event-stream`.
  - Cada stream abierto mantiene temporizadores y una conexión; el navegador limita las conexiones HTTP/1.1 por origen.

### Opción B — WebSocket
- Ventajas:
  - Es bidireccional, útil si el cliente tuviera que mandar mensajes por el mismo canal.
  - Permite mensajes binarios y menos sobrecarga por mensaje.
- Desventajas:
  - Requiere una librería (`ws`) que no está entre las aprobadas, o implementar el protocolo a mano.
  - El navegador no deja mandar `Authorization` en el apretón de manos: el token iría en la URL o en un subprotocolo, y quedaría en los logs.
  - No pasa por los middlewares de Express: validación, límite de tasa y autorización por recurso se tendrían que repetir en otra capa.
  - La reconexión y la recuperación del estado son todo trabajo propio.

### Opción C — Polling de `GET /viajes/:id/seguimiento` cada pocos segundos
- Ventajas:
  - Sin estado en el servidor y sin conexiones largas.
  - La autorización es la misma que ya existe.
- Desventajas:
  - Cada cliente genera un pedido por intervalo aunque no cambie nada.
  - Un cambio de estado tarda hasta un intervalo en verse, y bajar el intervalo sube la carga.

### Opción D — Long polling
- Ventajas: llega más rápido que el polling y funciona con cualquier proxy.
- Desventajas: complejidad parecida a SSE sin sus beneficios (reconexión estandarizada, formato de eventos), y cada respuesta reabre el pedido completo.

## Decisión

Usamos SSE en `GET /viajes/:id/eventos`. La autorización por recurso se resuelve antes de abrir el stream (un viaje ajeno responde 404 y nunca abre una conexión). Al conectar se manda siempre el snapshot del estado, la posición del chofer se consulta a `location` cada `SEGUIMIENTO_INTERVALO_S` mientras el viaje está activo, y el stream se cierra al llegar a un estado terminal y al apagar el servicio.

Detalles que la sostienen:
- **Orden de los eventos.** El `id` de cada evento es la `version` del viaje. El servidor se suscribe antes de leer el snapshot y descarta cualquier evento con una versión menor o igual a la última enviada, así una transición entre la lectura y la apertura no se pierde ni se duplica.
- **Cierre ordenado.** Cada stream se registra en el registro de `shared`; `detener()` los cierra antes de esperar los pedidos en curso.
- **Latido.** Un comentario cada 15 segundos mantiene viva la conexión frente a proxies.

## Consecuencias

- **Gana:** una sola ruta HTTP con la misma seguridad que las demás, sin dependencias nuevas y con reconexión trivial: el cliente vuelve a conectar y recibe el estado vigente.
- **Pierde:** el canal es de un solo sentido y cada stream consulta a `location` por su cuenta, así que N streams activos son N consultas cada `SEGUIMIENTO_INTERVALO_S`.
- **Queda más difícil:** escalar `trips` a más de una instancia, porque el emisor de eventos vive en el proceso. No hay un tope de streams por usuario; es un límite conocido (`docs/arquitectura.md` 13).

## Qué nos haría cambiar de decisión

- Que el cliente tenga que mandar mensajes por el mismo canal (un chat entre pasajero y chofer).
- Que `trips` pase a más de una instancia: habría que publicar los eventos en un bus externo, y ahí WebSocket o SSE dejarían de ser lo que decide.
- Que la consulta por stream a `location` se vuelva el cuello de botella con miles de streams: habría que consultar una vez por chofer y repartir.
