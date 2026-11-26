# ADR 0012 — Observamos los servicios con OpenTelemetry y Grafana Cloud

- **Estado:** aceptado
- **Fecha:** 2026-10-29
- **Participaron:** Kevin, Diego, Sebas

## Contexto

Hasta ahora cada servicio dejaba logs JSON en `docker compose logs` y un `GET /metricas` con el lag del event loop y la memoria. Eso alcanza para mirar un servicio, pero no para seguir un pedido que cruza `trips → location`, ver los tres servicios juntos ni enterarse de que uno se cayó. El otro profesor pidió métricas, trazas y logs vinculados por servicio, tiempo y `trace_id`, y una demostración con un servicio caído.

Restricciones: el clon limpio, `npm test` y el CI no pueden depender de internet ni de una cuenta; la cuenta de Grafana Cloud es gratuita pero de prueba (14 días), así que el sistema tiene que funcionar igual cuando se agote; y el dominio no puede importar nada de esto.

## Opciones consideradas

### Opción A — SDK de OpenTelemetry en cada servicio, exportando OTLP/HTTP directo a Grafana Cloud
- Ventajas:
  - Un solo estándar para métricas, trazas y logs, y la instrumentación automática de HTTP, Express, `pg` y `fetch` propaga `traceparent` entre `trips` y `location` sin código propio.
  - No suma contenedores: cada servicio exporta por su cuenta.
  - Si se cambia de destino, se cambia `OTEL_EXPORTER_OTLP_ENDPOINT` y nada más: es el mismo protocolo que habla cualquier backend.
  - Con `OTEL_SDK_DISABLED=true` no se abre ninguna conexión.
- Desventajas:
  - Cada servicio carga el SDK (memoria y tiempo de arranque) y las credenciales llegan a cada contenedor.
  - Con ESM hace falta registrar el hook de `import-in-the-middle` antes del código del servicio; sin él Express no se engancha. Está verificado en un test.
  - Si el destino no responde, el SDK reintenta y descarta: se pierden datos, no se rompe el servicio.

### Opción B — Prometheus, Loki y Tempo autoalojados en el compose
- Ventajas: sin cuenta externa ni vencimiento, funciona sin internet y los datos quedan en la máquina.
- Desventajas:
  - Tres servicios más (más Grafana) que configurar, dimensionar y mantener, para un proyecto de tres servicios.
  - Hay que escribir los archivos de scraping y de retención, y la máquina que ataca el grupo 1 carga con todo eso.

### Opción C — Un agente intermedio (OpenTelemetry Collector o Grafana Alloy)
- Ventajas: los servicios exportan a `localhost`, el agente reintenta, filtra y guarda las credenciales en un solo lugar.
- Desventajas: un contenedor más y otro archivo de configuración para un solo destino. No se justifica con tres procesos.

### Opción D — Dejar `/metricas` y los logs actuales
- Ventajas: cero dependencias nuevas.
- Desventajas: no cumple lo pedido (trazas y vínculo entre señales), no muestra los tres servicios juntos y no avisa cuando uno cae.

## Decisión

Opción A. `packages/shared/src/instrumentacion.js` se carga con `node --import` antes de `servidor.js`: registra el hook ESM e inicia el SDK con exportadores OTLP/HTTP. Está desactivado por defecto (`OTEL_SDK_DISABLED=true` en `.env.example`, sin endpoint ni token); el token real va solo en el `.env` de la máquina.

- **Métricas.** `pedidos_http_total`, `errores_http_total` (solo 5xx) y `pedidos_http_duracion_ms` salen de `crearRegistroDePedidos`, con las etiquetas `servicio`, `metodo`, `ruta` (el patrón de Express, nunca el id) y `estado`. Memoria y CPU del proceso son gauges cada 15 s y hacen de latido: si dejan de llegar, el servicio está caído. La caché de `trips` suma `cache_aciertos_total` y `cache_fallos_total` (ADR 0013).
- **Trazas.** Spans automáticos de HTTP, Express, `pg` y `fetch`. La traza de `POST /viajes` muestra `trips → location`.
- **Logs.** `crearLogger` usa `pino` con la misma interfaz y los mismos campos (`tiempo`, `nivel`, `mensaje`, `idPedido`), más `servicio`, `trace_id` y `span_id`. Sigue escribiendo en stdout y además emite cada línea al SDK de logs, que la manda con el mismo `trace_id`. La redacción se aplica antes de las dos salidas y ahora también cubre cookies, secretos y la clave interna.
- **Configuración.** Se valida con zod al arrancar: con el SDK activo y sin endpoint, el servicio no arranca y nombra `OTEL_EXPORTER_OTLP_ENDPOINT`. `OTEL_SERVICE_NAME` sale del compose; si falta, se deduce de la carpeta del servicio.

## Consecuencias

- Un log se encuentra por `trace_id` en la traza, y del tablero se llega al log y a la traza del mismo servicio.
- El tablero (`docs/observabilidad/tablero.json`) muestra los tres servicios y la alerta de "sin datos" detecta una caída en menos de un minuto.
- **Riesgos aceptados:**
  - Las credenciales de Grafana viven en el `.env` de la máquina y en el entorno de cada contenedor. No se versionan.
  - El plan de prueba vence a los 14 días: después, `OTEL_SDK_DISABLED=true` o un destino distinto. El sistema no cambia.
  - Los datos viajan por internet: no se mandan contraseñas, tokens ni la clave interna porque la redacción corre antes, pero sí los ids y las rutas.
- El rate de muestreo es el predeterminado (todo); con la carga de la simulación el costo es aceptable y no se probó con carga mayor.
- **Tests:** un receptor OTLP falso comprueba que un pedido deja spans de HTTP, Express, `pg` y `fetch` en una misma traza, métricas, y el log con el mismo `trace_id`; con el SDK desactivado no sale nada; el middleware suma al counter y al histograma contra un lector en memoria.

## Qué nos haría cambiar de decisión

- Que la cuenta gratuita deje de alcanzar y el equipo prefiera no depender de un tercero: Opción B, sin tocar el código de los servicios porque el protocolo es el mismo.
- Que haga falta filtrar, muestrear o reintentar con más cuidado: ahí conviene un Collector delante (Opción C).
