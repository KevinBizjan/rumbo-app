# 5. Qué tener, qué correr y qué mostrar

> **El guion paso a paso de la presentación está en [`00-guion-de-presentacion.md`](00-guion-de-presentacion.md).** Este documento es la referencia técnica: la lista de la máquina de la defensa, el detalle de cada demo con todos sus comandos y el plan B. Para saber exactamente qué clics y qué comandos hacer en cada momento, usá el 00.

## Lo que la cátedra va a hacer (`docs/requisitos.md` 2.3)

En una máquina limpia, sin intervención ni preguntas:

1. Copiar `.env.example` a `.env`.
2. `docker compose up`.
3. `npm run setup` (crea el esquema y carga los datos de prueba).
4. `npm test` y que pasen.
5. Levantar el servidor y ejecutar la colección de requests de la demo.

Si falla algo de esto, **se desaprueba**. Lo verificamos con un clon limpio: clonar la rama, `.env.example` a `.env`, `docker compose up -d --build --wait`, `npm ci`, `npm run setup`, lint, audit y `npm test`. En la prueba de este módulo pasó todo en 4 min 18 s: **1128 tests, 0 fallas**, y `/health` y `/ready` respondieron 200 en los tres servicios.

## Qué tener en la máquina de la defensa (`requisitos.md` 8.3)

Probarlo **con la red desconectada**, una semana antes y otra vez el día anterior.

| Qué | Cómo se comprueba |
|---|---|
| Node 22 o superior, Docker Desktop abierto, Git | `node -v`, `docker info` |
| Un clon del tag `entrega-final` | `git describe --tags` |
| Dependencias instaladas | `npm ci` ya ejecutado |
| Imágenes de Docker ya descargadas y construidas | `docker compose build` y `docker compose pull` hechos con internet **antes** |
| El sistema levantado con datos | `docker compose up -d --wait` y `npm run setup`; `docker compose ps` con los seis en `healthy` |
| Tests | `npm test` verde (unos 3 a 4 minutos) |
| El generador de carga | `npm run simular` y `npm run medir:solicitud` corren (autocannon queda instalado con `npm ci`) |
| La colección de requests | VS Code con la extensión **REST Client**, y `demo/.env` creado a partir de `demo/.env.example` con las contraseñas de los usuarios de prueba |
| El front | `http://localhost:8080` abre |
| Documentación sin internet | `docs/` y esta guía se leen sin conexión (los diagramas mermaid: extensión del editor o exportados antes) |
| Un editor con el repositorio abierto | Para mostrar el código y el SQL (`infra/db/*-pg.js`) |

**Puertos que usa Rumbo:** 3001, 3002, 3003, 8080, 6379 y Postgres (5432 por defecto). Si la máquina ya tiene un Postgres en el 5432, hay que mover el de Rumbo (ver `02-base-de-datos.md`). Conviene cerrar todo lo demás.

**`demo/.env`:** copiar `demo/.env.example` a `demo/.env` y completar `DEMO_PASSWORD_ADMIN`, `DEMO_PASSWORD_OPERADOR`, `DEMO_PASSWORD_PASAJERO` y `DEMO_PASSWORD_CHOFER` con las contraseñas del README. No se versiona. Los archivos `.http` las leen con `{{$dotenv ...}}`.

**Telemetría:** con `OTEL_SDK_DISABLED=true` (el valor por defecto) todo funciona sin Grafana y sin internet. Para mostrar el tablero hace falta la cuenta y `OTEL_SDK_DISABLED=false` (ver `demo/observabilidad.md`).

## Cómo levantar todo (y bajarlo)

```bash
docker compose up -d --build --wait   # postgres, redis, identity, trips, location, web
npm run setup                         # migra y carga datos de prueba (idempotente)
docker compose ps                     # los seis en "healthy"
```

```bash
docker compose stop                   # apaga sin borrar datos
docker compose down -v                # apaga y BORRA los datos (volver a correr setup)
```

Servicios en el host con recarga (para mostrar cambios de código): `npm run dev:identity`, `dev:trips`, `dev:location`. Para ver los logs de un servicio: `docker compose logs -f trips`.

---

## El guion de la demo

La cátedra pide siete demostraciones (5.8) más las de los bloques. Orden recomendado, con lo que se **muestra**, el **comando** y lo que se **dice**. Cada una está también en `demo/` o en la web.

> Los logins están limitados a 5 por minuto por IP (`LOGIN_LIMITE`). Si hacés muchos seguidos, un `429 LIMITE_EXCEDIDO` es el rate limit funcionando, no un error: esperá un minuto.

### 1. Ciclo completo de un viaje con seguimiento en tiempo real

- **Archivo:** `demo/01-ciclo-completo.http`, o la web (`pasajero.html` en una pestaña y `chofer.html` en otra).
- **Pasos:** login del pasajero y del chofer → el chofer se declara disponible (`PUT /choferes/yo/disponibilidad`) y manda su ubicación (`POST /ubicaciones` en `location`) → el pasajero estima y pide el viaje → el chofer ve la oferta (`GET /choferes/yo/ofertas`) y acepta → en camino → iniciar → finalizar.
- **Seguimiento en tiempo real:** el pasajero abre `GET /viajes/:id/eventos` (SSE). En `curl`: `curl -N -H "Authorization: Bearer <token>" http://localhost:3002/viajes/<id>/eventos`. Se ve el snapshot inicial y cada cambio de estado.
- **Qué decir:** el pedido pasa por tres servicios; `trips` pide candidatos a `location`; la aceptación toma los bloqueos en orden; el cobro y el estado final se guardan en la misma transacción.

### 2. Cincuenta aceptaciones simultáneas sobre el mismo viaje

```bash
node --env-file=.env --test services/trips/tests/concurrencia/aceptar-50.test.js
```

- **Desde la web:** `escenario.html`, botón "Aceptar a la vez". `demo/02-aceptaciones-simultaneas.http` solo muestra lo que ve el perdedor (`409`), porque un cliente `.http` envía de a un pedido.
- **Resultado esperado del test:** pasa (1 respuesta `200` y 49 `409 VIAJE_NO_DISPONIBLE`) y verifica en la base que quedó **una sola** oferta aceptada.
- **Predicción en vivo:** ¿qué pasa con `BLOQUEO_VIAJES=off`? Decirlo **antes** y ejecutar:

```bash
BLOQUEO_VIAJES=off node --env-file=.env --test services/trips/tests/concurrencia/aceptar-50.test.js
```

  Falla ("ronda 1: 10 respuestas 200 para un solo viaje"): 10 choferes se llevan el mismo viaje, y **10 es el tamaño del pool de conexiones**. En Windows PowerShell la variable se pone antes: `$env:BLOQUEO_VIAJES='off'; node ...`.
- **Para mostrar el dato en la base:** la consulta de `02-base-de-datos.md` "¿algún viaje con más de una oferta aceptada?".

### 3. Cancelación simultánea a la aceptación

```bash
node --env-file=.env --test services/trips/tests/concurrencia/cancelar-vs-aceptar.test.js
```

- **Desde la web:** `escenario.html`, botón "Cancelar y aceptar a la vez" (los dos pedidos salen juntos). `demo/03-cancelacion-simultanea.http` muestra cada respuesta por separado.
- **Qué decir:** las dos operaciones toman primero el bloqueo del viaje, así que se ejecutan una detrás de otra. Hay **exactamente dos resultados definidos**: gana la cancelación (el viaje queda `cancelado_pasajero` sin chofer y la aceptación recibe `409`) o gana la aceptación (el viaje queda `asignado` y enseguida la cancelación lo cierra conservando el chofer como historia). Nunca un viaje asignado sin pasajero ni un chofer bloqueado sin viaje.

### 4. Oferta que vence y pasa al siguiente chofer, con la app del chofer cerrada

- **Preparación:** en `.env`, `OLEADA_TAMANO=1` y `OFERTA_TTL_S=10`, y `docker compose up -d trips`. Con `OLEADA_TAMANO=1` la oferta sale de a un chofer: el más cercano la recibe primero.
- **Archivo:** `demo/04-oferta-vence.http`, o `escenario.html` con el botón "Cerrar app".
- **Qué mostrar:** se pide un viaje con varios choferes disponibles; el chofer 1 "cierra la app" (no consulta ni acepta); a los `OFERTA_TTL_S` la oferta vence **sin que ningún chofer llame a la API** y el worker promueve la siguiente oleada. Si se agotan los candidatos, el viaje pasa a `sin_choferes_disponibles` y el pasajero recibe una notificación.
- **Qué decir:** el vencimiento es un **dato** (`ofertas.vence_en`) que lee un worker con `SKIP LOCKED`; sobrevive a un reinicio de `trips` (ADR 0011). No hay un `setTimeout` por oferta.

### 5. Intento de ver un viaje ajeno

- **Archivo:** `demo/05-viaje-ajeno.http`. El pasajero B pide el viaje o el seguimiento del pasajero A.
- **Resultado:** `404 NO_ENCONTRADO`, **no** 403: no se revela que el viaje existe. Un rol equivocado sí da `403 PROHIBIDO`.
- **Tests de respaldo:** `services/trips/tests/seguridad/acceso-ajeno.test.js` y `matriz-de-roles.test.js`.

### 6. Carga de 500 choferes, antes y después de la solución

- **Archivo:** `demo/10-carga-500-choferes.http` (explica los comandos).
- **Medición completa (3 corridas por escenario):** con `location` y `trips` del compose **detenidos** (la herramienta levanta los suyos):

```bash
docker compose stop location trips
npm run medir:solicitud -- --escenario base --corridas 3 --duracion-s 60 --salida docs/mediciones-datos/tarea-pesada-base.json
npm run medir:solicitud -- --escenario ingenuo --corridas 3 --duracion-s 60 --choferes 500 --salida docs/mediciones-datos/tarea-pesada-ingenua.json
npm run medir:solicitud -- --escenario optimizado --corridas 3 --duracion-s 60 --choferes 500 --salida docs/mediciones-datos/tarea-pesada-final.json
```

- **Demo corta en vivo:** servicios de compose arriba, `UBICACIONES_MODO` elegido en `.env` (`ingenuo` u `optimizado`; reiniciar `location` al cambiarlo) y `npm run simular -- --choferes 500 --intervalo-ms 2000 --duracion-s 180 --viajes-por-min 20`. Mirar `GET /metricas` (con `X-Internal-Key`) antes y después: lag del event loop y memoria. La página `mediciones.html` de la web grafica los resultados guardados.
- **Los números que hay que saber** (`docs/mediciones.md` sección 1): `POST /viajes` p95 de ~54 a 59 ms sin carga; con la versión **ingenua** y 500 choferes sube a 1,3 a 8,8 **segundos**; con la **final**, 105 a 276 ms. Lag p99 de `location`: ~15 ms sin carga, 86 a 186 ms ingenua, 15 a 20 ms final.
- **Honestidad:** una hipótesis (`POST /viajes` base ≈ 30 ms) **no se cumplió** (dio el doble); está escrito así a propósito.

### 7. Variante B con su condición de carrera

- **En minutos:** con `PROGRAMADO_ANTELACION_MIN=2` y `PROGRAMADO_MIN_ANTICIPACION_MIN=4` en `.env` y `trips` reiniciado (`docker compose up -d trips`). `demo/06-variante-b-programados.http`: agendar un viaje a más de 4 minutos, ver que el operador lo ve `programado`, esperar que el worker lo ofrezca (2 minutos antes de la hora) y completar el ciclo. En la prueba completa tardó **2 min 21 s**. Después volver a los valores normales.
- **La carrera propia:**

```bash
node --env-file=.env --test services/trips/tests/concurrencia/programados-solapados.test.js
node --env-file=.env --test services/trips/tests/concurrencia/programado-vs-inmediato.test.js
```

- **Qué decir:** dos programados con ventanas solapadas aceptados a la vez por el mismo chofer: uno se asigna y el otro responde `CHOFER_OCUPADO`; el `EXCLUDE` de la base es la red de seguridad (ADR 0006).

---

## Demostraciones de los bloques

### B3: variable faltante

```powershell
Copy-Item .env .env.demo
(Get-Content .env.demo) | Where-Object { $_ -notmatch '^JWT_SECRET=' } | Set-Content .env.demo
Remove-Item Env:JWT_SECRET -ErrorAction SilentlyContinue
node --env-file=.env.demo services/identity/src/servidor.js
echo $LASTEXITCODE
Remove-Item .env.demo
```

Se ve una línea JSON con `"variable":"JWT_SECRET"`, `"detalle":"falta"` y el código de salida `1`.

### B3: apagado ordenado con un pedido lento (SIGTERM)

1. En `.env`: `COBRO_DEMORA_MS=5000`, y `docker compose up -d trips`.
2. Dejar un viaje `en_curso` (pasos 1 a 11 de `01-ciclo-completo.http`).
3. Lanzar `Finalizar` (tarda 5 segundos) y, mientras corre: `docker compose stop trips` y después `docker compose logs trips --tail 20`.
4. El log muestra, en este orden: **`Apagado iniciado`** → **`Pedido terminado`** del `finalizar` con estado `200` → **`Proceso terminado`** con `codigo 0`. Es decir: el servicio dejó terminar el pedido en vuelo antes de salir.
5. Volver `COBRO_DEMORA_MS=0`.

### B4: error con correlación

```bash
docker compose stop postgres
```

`GET /viajes` (`demo/09-bloques-de-operacion.http`, "Pedir mis viajes") devuelve un `500` **genérico**: `{"error":{"codigo":"ERROR_INTERNO","mensaje":"Error interno","idCorrelacion":"<uuid>"}}`. Copiar el `idCorrelacion` y buscarlo:

```bash
docker compose logs trips | findstr <idCorrelacion>
```

La línea JSON trae el detalle que el cliente no recibió (el error de conexión), con el mismo `idPedido` y el `trace_id`. Para dejar todo como estaba: `docker compose start postgres`.

### B5: rate limit (429)

`demo/08-limite-429.http`: enviar el login con contraseña incorrecta 6 veces seguidas; el sexto responde `429 LIMITE_EXCEDIDO` con `Retry-After` y `RateLimit-*` (5 por minuto por IP y por email). También en `observabilidad.html`, "Ráfaga de logins". El login queda bloqueado hasta que pasa la ventana. Test: `services/identity/tests/seguridad/` (login y registro) y `services/trips/tests/seguridad/limite-de-solicitudes.test.js`.

### B6: idempotencia

`demo/07-idempotencia.http`: el mismo `POST /viajes` con la misma `Idempotency-Key` dos veces devuelve la **misma respuesta** y crea **un solo viaje**. Test: `services/trips/tests/concurrencia/idempotencia.test.js` (diez pedidos simultáneos con la misma clave → un solo viaje).

### Servicio caído (observabilidad)

Guion completo en `demo/observabilidad.md` sección 5: con `npm run simular` corriendo y el tablero **Rumbo** abierto, `docker compose stop location` → "Servicios activos" de `location` pasa a **CAÍDO** y salta la alerta; en `trips` aparecen `warn` de `location` sin respuesta; la traza de una solicitud muestra el `fetch` fallido; del log a la traza por el `trace_id`. `docker compose start location` y se recupera. Capturas en `docs/observabilidad/`.

---

## Plan B: si algo falla en la defensa

| Falla | Qué hacer |
|---|---|
| Docker no levanta | `docker info`; abrir Docker Desktop y esperar; `docker compose up -d --wait` |
| "ports are not available" | Hay otro programa en el puerto (Postgres de Windows en el 5432): usar el override del puerto o cerrar el otro programa |
| `/ready` en 503 | Falta `npm run setup` (migraciones pendientes) o la base no responde: `docker compose ps` y `docker compose logs postgres` |
| Un test falla por la base | Las bases `_test` las prepara cada test; `docker compose ps` y reintentar. Si el `.env` tiene otro puerto de Postgres, corregir las seis URLs de base |
| `429` al hacer login | Esperar un minuto (límite de 5 por minuto por IP) |
| Sin internet | No hace falta para nada de lo anterior (Grafana es opcional). Las capturas de `docs/observabilidad/` son el respaldo del tablero |
