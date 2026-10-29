# Demostraciones de operación y observabilidad

Comandos exactos para las tres demos de los bloques 3 y 4 y para la del servicio caído. Los pedidos HTTP están en `09-bloques-de-operacion.http`; la web (`http://localhost:8080/observabilidad.html`) repite el guion en el navegador. Los comandos son de PowerShell y sirven igual en `cmd`.

Antes de empezar: `docker compose up -d --build`, esperar a que `docker compose ps` muestre `healthy` en los seis servicios con healthcheck y correr `npm run setup` (una sola vez).

## 1. Variable faltante (bloque 3)

Arrancar `identity` en el host con un `.env` al que le falta `JWT_SECRET`:

```powershell
Copy-Item .env .env.demo
(Get-Content .env.demo) | Where-Object { $_ -notmatch '^JWT_SECRET=' } | Set-Content .env.demo
Remove-Item Env:JWT_SECRET -ErrorAction SilentlyContinue
node --env-file=.env.demo services/identity/src/servidor.js
echo $LASTEXITCODE
Remove-Item .env.demo
```

Se ve una línea JSON con `"mensaje":"Variable de entorno faltante o inválida"`, `"variable":"JWT_SECRET"`, `"detalle":"falta"` y el código de salida `1`. El servicio no llega a abrir el puerto.

## 2. Apagado ordenado con un pedido lento (bloque 3)

1. En `.env` poner `COBRO_DEMORA_MS=5000` y recrear `trips`: `docker compose up -d trips`.
2. Dejar un viaje en curso con los pasos 1 a 11 de `01-ciclo-completo.http` y copiar su id.
3. En una terminal, lanzar `Finalizar` (`09-bloques-de-operacion.http`, con ese id). El pedido tarda 5 segundos.
4. En otra terminal, antes de que termine:

```powershell
docker compose stop trips
docker compose logs trips --tail 20
```

El log muestra, en este orden: `Apagado iniciado`, `Pedido terminado` del `finalizar` con estado `200`, `Proceso terminado` con `"codigo":0`. El pedido en curso se completó antes de salir.

5. Volver a `COBRO_DEMORA_MS=0` y `docker compose up -d trips`.

## 3. Error con correlación (bloque 4)

```powershell
docker compose stop postgres
```

Enviar `Pedir mis viajes` (`09-bloques-de-operacion.http`). La respuesta es un `500` genérico:

```json
{ "error": { "codigo": "ERROR_INTERNO", "mensaje": "Error interno", "idCorrelacion": "<uuid>" } }
```

Copiar el `idCorrelacion` y buscarlo en el log del servicio:

```powershell
docker compose logs trips | findstr <idCorrelacion>
```

La línea JSON trae el detalle que el cliente no recibió (el error de conexión de la base y la pila). Con la telemetría activa es la misma línea que aparece en Grafana. Para dejar todo como estaba: `docker compose start postgres`.

## 4. Preparar Grafana Cloud (una vez)

Sin esto el sistema funciona igual: `OTEL_SDK_DISABLED=true` es el valor por defecto y no se abre ninguna conexión.

1. Crear una cuenta gratuita en Grafana Cloud y un stack. El plan es de prueba por 14 días.
2. En el stack: **Connections → OpenTelemetry → Configure**. Anotar la URL del endpoint OTLP (termina en `/otlp`), el `Instance ID` y generar un token con permisos para métricas, trazas y logs.
3. Armar el valor en base64 de `Instance ID:token` (en PowerShell: `[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("<instancia>:<token>"))`).
4. En el `.env` de la máquina (nunca en `.env.example` ni en el repositorio):

```
OTEL_SDK_DISABLED=false
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-<zona>.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64>
```

5. `docker compose up -d` para recrear los tres servicios con las variables.
6. **Dashboards → New → Import** y subir `docs/observabilidad/tablero.json`. Elegir las fuentes de datos de métricas (`grafanacloud-…-prom`), logs (`…-logs`) y trazas (`…-traces`).
7. **Alerting → Alert rules → New**, una regla por servicio (`identity`, `trips`, `location`):
   - Consulta A: `count(last_over_time(proceso_memoria_bytes{tipo="rss", servicio="location"}[30s]))`
   - Si no hay datos (`No data`): **Alerting**. Carpeta `Rumbo`, grupo `servicios`, evaluar cada 10 s (el mínimo; tiene que ser múltiplo de 10) y pendiente 0 s. Nombre: `Sin datos de location`.
8. Si una consulta del tablero no devuelve nada, abrir **Explore** y buscar el nombre real de la métrica o de la etiqueta de logs (Grafana puede agregar sufijos); ajustar el panel.

## 5. Servicio caído

1. **Antes.** Dejar corriendo la carga suave: `npm run simular`. Abrir el tablero **Rumbo**: los tres servicios en "ACTIVO", pedidos por segundo, p95 y p99, errores en cero. Captura: `docs/observabilidad/antes.png`.
2. **Apagar `location`.**

```powershell
docker compose stop location
```

3. **Detectarlo en menos de un minuto.** Se ve en cinco lugares:
   - Tablero: "Servicios activos" de `location` pasa a **CAÍDO** y salta la alerta `Sin datos de location`.
   - Tablero, "Logs warn y error": `trips` registra `warn` por `location` sin respuesta.
   - Traza de una solicitud: en **Explore → Tempo** buscar `{ resource.service.name = "trips" && name =~ "POST.*" }`; el span del `fetch` a `location` sale con error (conexión rechazada porque el servicio está detenido; si estuviera colgado en vez de detenido, el span duraría hasta `UBICACIONES_TIMEOUT_MS`).
   - Del log a la traza: copiar el `trace_id` de la línea `warn` y pegarlo en Tempo.
   - `docker compose ps -a`: `location` figura detenido (`docker compose ps` solo lista los que corren).

   Captura: `docs/observabilidad/durante.png`.
4. **Solucionarlo.**

```powershell
docker compose start location
```

   Con `docker kill rumbo-app-location-1` en vez de `stop`, Docker lo levanta solo por `restart: unless-stopped`.
5. **Después.** `location` vuelve a figurar activo, los errores bajan y la traza vuelve a mostrar el tiempo de cada tramo. Captura: `docs/observabilidad/despues.png`.

Lo mismo vale para `identity` y `trips`: apagar cualquiera (`docker compose stop identity`) se ve igual en el tablero.

## 6. Qué mostrar de Redis

```powershell
docker compose exec redis redis-cli keys "rumbo:trips:*"
```

Después de una estimación aparecen `rumbo:trips:tarifa` y `rumbo:trips:zonas-activas`. En el tablero, el panel de la caché pasa de fallos a aciertos. `docker compose stop redis` no rompe nada: `trips` registra `warn` y lee de la base.
