# Informe de mediciones

Formato exigido (`docs/requisitos.md` 6.2): hipótesis con número **escrita antes de medir** (con su commit anterior a la medición), entorno, comando exacto copiable, tabla de resultados con unidades, conclusión honesta. Mínimo 30 s de carga sostenida por corrida y **3 corridas** por escenario. Si difieren mucho, se informa. Si la hipótesis falla, se documenta igual y no se reescribe.

Las secciones se completan durante el cuatrimestre: la 1 por Sebas (semanas 4–9) y la 2 por Diego (semanas 8–9).

El lag del event loop y la memoria salen de `GET /metricas` de cada servicio (medidos desde adentro con `monitorEventLoopDelay`), no se estiman desde afuera.

## 1. Tarea pesada: recepción masiva de ubicaciones y búsqueda de candidatos

### Hipótesis (escrita y comiteada antes de medir)

Commit de la hipótesis: `fd10357`, anterior al protocolo de medición (`5440e95`) y a los datos (`docs/mediciones-datos/`). Razonamiento previo, sin haber corrido todavía las tres corridas por escenario. Cada `POST /ubicaciones` de la versión ingenua hace dos consultas a Postgres; con 500 choferes cada 2 s son 250 pedidos y unas 400 consultas por segundo sobre un pool de 10 conexiones, y cada `POST /viajes` trae todas las posiciones vigentes (unas 500 filas) y calcula la distancia en JavaScript. La versión final responde el `POST /ubicaciones` solo con la grilla en memoria y escribe la base una vez por segundo.

| Medida | Base (sin carga de choferes) | Ingenua, 500 choferes | Final, 500 choferes |
|---|---|---|---|
| `POST /viajes` p95 | ≈ 30 ms | **> 100 ms** | **< 60 ms** |
| `/health` de `location` p95 | ≈ 3 ms | **> 10 ms** | **< 6 ms** |
| Lag del event loop de `location`, p99 | ≈ 20 ms | **> 40 ms** | **< 25 ms** |
| Tiempo hasta la asignación p95 | — | **> 3 s** | **≤ 3 s** |
| rss de `location` | ≈ 70 MB | ≈ 100 MB | ≈ 110 MB (la grilla y el buffer se suman) |

- Objetivo de tiempo razonable de asignación elegido por el grupo: **p95 ≤ 3 s**, con choferes simulados que consultan sus ofertas cada 2 s y aceptan entre 0,5 y 1,5 s después de verla. Con esos tiempos la espera del chofer solo ya es de 1 a 2 s en promedio, así que el margen para el sistema es chico.
- Si la diferencia entre ingenua y final no se ve con 500 choferes, se repite con 2000 y se informa.
- Esta tabla no se corrige después de ver los datos: si falla, se explica en la conclusión.

### Entorno
- Máquina, CPU, RAM: portátil con AMD Ryzen 7 7730U (8 núcleos, 16 hilos), 15,35 GB de RAM.
- Sistema operativo: Windows 11 Home 10.0.26200.
- Node.js: v24.21.0 en el host (los servicios y las herramientas corrieron en el host, no en contenedores). El proyecto declara `engines.node >= 22`.
- PostgreSQL: 16.15, en el contenedor `postgres:16` de `docker-compose.yml` (`docker compose up -d postgres`), publicado en `127.0.0.1:5432`.
- Docker (sí/no, versión): sí, Docker 29.7.2, solo para Postgres.
- Qué más estaba corriendo: Docker Desktop, el editor y la sesión de Claude Code (en espera durante las corridas). `location`, `trips`, el simulador y autocannon comparten esa máquina y esa CPU, igual que Postgres: los números incluyen esa competencia y no son extrapolables a un servidor.
- Se descartó una primera tanda completa porque el equipo se suspendió durante dos corridas (lag máximo de 892 s y 1209 s en `/metricas`, y 15 y 20 minutos entre corridas). La tanda de abajo es la segunda, hecha con el sistema sin dormir (`SetThreadExecutionState`) y sin suspensiones: el lag máximo más alto es de 956 ms. Los datos crudos de la tanda válida están en `docs/mediciones-datos/`.
- Parámetros fijos del protocolo (están en `tools/medir/src/medir-solicitud.js`): `LOG_LEVEL=warn` en los servicios para que el log por pedido no se cuente como costo de la tarea; 10 s de calentamiento antes de medir; `POST /viajes` a 5 pedidos por segundo con 2 conexiones y `/health` de `location` a 50 por segundo con 2 conexiones, ambos con autocannon durante 60 s; el simulador (500 choferes cada 2 s, 20 viajes por minuto de pasajeros que miden la asignación) corre en un proceso aparte durante toda la corrida.
- Cada corrida levanta procesos nuevos de `location` y `trips` (el histograma de lag de `/metricas` acumula desde el arranque), vacía `ultima_ubicacion` e `historial_ubicaciones` y borra los viajes de los pasajeros simulados, así que todas empiezan con el mismo volumen de datos. La base y la zona de operación salen de `npm run setup`.

### Comandos exactos
```
docker compose up -d postgres
npm ci
npm run setup
docker compose stop location trips

npm run medir:solicitud -- --escenario base --corridas 3 --duracion-s 60 --salida docs/mediciones-datos/tarea-pesada-base.json
npm run medir:solicitud -- --escenario ingenuo --corridas 3 --duracion-s 60 --choferes 500 --salida docs/mediciones-datos/tarea-pesada-ingenua.json
npm run medir:solicitud -- --escenario optimizado --corridas 3 --duracion-s 60 --choferes 500 --salida docs/mediciones-datos/tarea-pesada-final.json
```
Cada comando levanta por su cuenta `UBICACIONES_MODO=ingenuo` (escenarios `base` e `ingenuo`) u `optimizado`, el simulador y autocannon, y escribe en la salida estándar de errores las dos filas de las tablas de abajo. El simulador solo se puede correr aparte con `npm run simular -- --choferes 500 --intervalo-ms 2000 --duracion-s 180 --viajes-por-min 20`.

### Resultados

**Pedidos/s** es todo lo que atendió el sistema por segundo en la corrida: los pedidos del simulador (ubicaciones, ofertas, aceptaciones, consultas) más los de autocannon. En la ingenua incluye pedidos que terminaron en error o sin respuesta. La asignación se mide desde el `POST /viajes` hasta ver el viaje asignado, con sondeo cada 200 ms, y tiene entre 2 y 23 muestras por corrida (los pasajeros simulados piden 20 por minuto), así que su p95 es el segundo o tercer valor más alto: orientativo, no estadístico.

Solicitud de viaje y asignación:

| Escenario | Corrida | POST /viajes p50 (ms) | p95 (ms) | p99 (ms) | Asignación p50 (s) | Asignación p95 (s) | Pedidos/s |
|---|---|---|---|---|---|---|---|
| Base (sin carga) | 1 | 38.5 | 55.49 | 65.43 | — | — | 55 |
| Base (sin carga) | 2 | 38.35 | 58.95 | 88.98 | — | — | 55 |
| Base (sin carga) | 3 | 38.36 | 53.89 | 65.22 | — | — | 55 |
| Ingenua, 500 choferes | 1 | 896.69 | 2802.2 | 3281.88 | 5.31 | 13.29 | 497.3 |
| Ingenua, 500 choferes | 2 | 215.79 | 1321.74 | 7110.54 | 2.98 | 17.02 | 292.2 |
| Ingenua, 500 choferes | 3 | 1254.3 | 8811.65 | 8811.65 | 4.74 | 10.39 | 340.5 |
| Final, 500 choferes | 1 | 87.68 | 276.3 | 443.3 | 2.03 | 2.95 | 591.7 |
| Final, 500 choferes | 2 | 83.22 | 105.56 | 111.48 | 1.57 | 3.13 | 602.9 |
| Final, 500 choferes | 3 | 81.53 | 220.9 | 404.73 | 1.63 | 3.13 | 598.8 |

Endpoint liviano, event loop y memoria:

| Escenario | Corrida | /health p50 (ms) | p95 (ms) | p99 (ms) | Lag p99 `location` (ms) | Lag máx `location` (ms) | Lag p99 `trips` (ms) | Lag máx `trips` (ms) | rss `location` (MB) | rss `trips` (MB) |
|---|---|---|---|---|---|---|---|---|---|---|
| Base (sin carga) | 1 | 1.09 | 2.82 | 4.73 | 15.35 | 36.14 | 15.36 | 39.61 | 74 | 91 |
| Base (sin carga) | 2 | 1.05 | 2.84 | 5.6 | 16.21 | 39.68 | 16.02 | 42.46 | 78 | 97 |
| Base (sin carga) | 3 | 1.07 | 2.64 | 4.09 | 15.8 | 33.12 | 15.79 | 33.12 | 76 | 92 |
| Ingenua, 500 choferes | 1 | 3.46 | 33.37 | 82.95 | 86.01 | 172.45 | 87.98 | 267.09 | 204 | 202 |
| Ingenua, 500 choferes | 2 | 2.27 | 76.04 | 245.45 | 186.48 | 534.21 | 210.2 | 956.26 | 199 | 212 |
| Ingenua, 500 choferes | 3 | 3.06 | 58.86 | 170.41 | 145.06 | 566.19 | 194.47 | 356.74 | 218 | 212 |
| Final, 500 choferes | 1 | 0.97 | 5.87 | 14.36 | 20.33 | 90.53 | 17.71 | 142.83 | 145 | 202 |
| Final, 500 choferes | 2 | 0.96 | 3.7 | 6.78 | 15.02 | 30.73 | 13.79 | 27.36 | 140 | 196 |
| Final, 500 choferes | 3 | 0.98 | 4.44 | 7.95 | 15.51 | 83 | 14.82 | 58.22 | 140 | 198 |

Pedidos de `POST /viajes` que llegaron a completarse (autocannon pidió 300 por corrida): base 300, 300 y 300; final 300, 300 y 299; **ingenua 106, 66 y 18**. En la ingenua el resto quedó sin respuesta o con error (12 errores o timeouts en cada una de las corridas 2 y 3, y un 500 del servidor), y el simulador contó cientos de `POST /ubicaciones` con 500 en la corrida 2 (498) y pedidos sin respuesta en las corridas 2 y 3. Los datos crudos (`estados`, `contadores`) están en `docs/mediciones-datos/`.

**Corrida larga de la versión final** (una sola, 180 s de carga sostenida con 500 choferes; la sección de arriba usa 60 s):

```
npm run medir:solicitud -- --escenario optimizado --corridas 1 --duracion-s 180 --choferes 500 --salida docs/mediciones-datos/tarea-pesada-final-180s.json
```

| Escenario | Corrida | POST /viajes p50 (ms) | p95 (ms) | p99 (ms) | Asignación p50 (s) | Asignación p95 (s) | Pedidos/s |
|---|---|---|---|---|---|---|---|
| Final, 500 choferes, 180 s | 1 | 80.56 | 114.15 | 147.16 | 1.78 | 2.65 | 591.5 |

| Escenario | Corrida | /health p50 (ms) | p95 (ms) | p99 (ms) | Lag p99 `location` (ms) | Lag máx `location` (ms) | Lag p99 `trips` (ms) | Lag máx `trips` (ms) | rss `location` (MB) | rss `trips` (MB) |
|---|---|---|---|---|---|---|---|---|---|---|
| Final, 500 choferes, 180 s | 1 | 0.94 | 4.16 | 7.51 | 14.99 | 34.14 | 13.84 | 22.93 | 139 | 209 |

Con tres minutos sostenidos las asignaciones siguieron dentro del objetivo (p95 de 2,65 s) y la memoria de `location` no creció respecto de las corridas de 60 s. Es una sola corrida: no reemplaza a las tres de cada escenario.

### Conclusión

**Qué pasó.** Con 500 choferes la versión ingenua deja de poder sostener la carga: de 300 solicitudes de viaje por corrida se completaron entre 18 y 106, los `POST /ubicaciones` empezaron a responder 500 o a no responder, el p95 de `POST /viajes` fue de 1,3 a 8,8 s, el lag p99 del event loop de `location` subió de unos 16 ms a entre 86 y 186 ms (máximo de hasta 566 ms) y el p95 de `/health`, que no toca la base, pasó de 2,7 ms a entre 33 y 76 ms. La versión final completó todos los pedidos y mantuvo `/health` en 3,7 a 5,9 ms de p95 y el lag p99 de `location` en 15 a 20 ms, prácticamente igual a la línea de base. Atendió cerca de 600 pedidos por segundo contra 292 a 497 de la ingenua (que incluye errores). La memoria de `location` también fue menor en la final (140 a 145 MB contra 199 a 218 MB), probablemente porque la ingenua acumula pedidos en espera; no se midió la causa.

**Hipótesis contra resultado.** La dirección de lo previsto se cumplió; varios números, no.

| Medida | Hipótesis | Resultado (3 corridas) | ¿Se cumplió? |
|---|---|---|---|
| Base: `POST /viajes` p95 | ≈ 30 ms | 54 a 59 ms | No: el doble |
| Base: `/health` p95 | ≈ 3 ms | 2,6 a 2,8 ms | Sí |
| Base: lag p99 `location` | ≈ 20 ms | 15,4 a 16,2 ms | Sí (mejor) |
| Ingenua: `POST /viajes` p95 | > 100 ms | 1322 a 8812 ms | Sí |
| Ingenua: `/health` p95 | > 10 ms | 33 a 76 ms | Sí |
| Ingenua: lag p99 `location` | > 40 ms | 86 a 186 ms | Sí |
| Ingenua: asignación p95 | > 3 s | 10,4 a 17,0 s | Sí |
| Final: `POST /viajes` p95 | < 60 ms | 106 a 276 ms | **No**: es mejor que la ingenua pero no llegó a ese valor |
| Final: `/health` p95 | < 6 ms | 3,7 a 5,9 ms | Sí, por poco en la corrida 1 |
| Final: lag p99 `location` | < 25 ms | 15,0 a 20,3 ms | Sí |
| Final: asignación p95 | ≤ 3 s | 2,95 s, 3,13 s y 3,13 s | **No** en 2 de 3 corridas, por 0,13 s |
| rss `location` | final > ingenua | final 140 a 145 MB, ingenua 199 a 218 MB | **No**: al revés |

**Por qué.** La ingenua paga dos consultas a Postgres dentro de cada `POST /ubicaciones` (unas 400 por segundo sobre un pool de 10 conexiones) y cada búsqueda trae unas 500 filas que `pg` convierte y se ordenan en JavaScript, todo en el mismo hilo que atiende `/health`: las consultas hacen cola, los pedidos esperan y el event loop se llena de trabajo de parseo, de ahí el lag. La final responde cada ubicación solo con la grilla y un push al buffer, y escribe la base una vez por segundo con dos consultas, de modo que el pedido no espera a la base y el event loop casi no se mueve. Eso es lo que explica ADR 0008; la memoria menor es una observación, no una causa demostrada.

**Por qué fallaron dos números de la final.** La línea de base de `POST /viajes` ya era el doble de lo previsto, y el `POST /viajes` bajo carga hace más trabajo que el de la base (la base no encuentra choferes y responde `sin_choferes_disponibles` enseguida; con 500 choferes busca candidatos y crea hasta 15 ofertas en una transacción), por lo que su p50 sube de 38 ms a entre 82 y 88 ms en la final. Que `POST /viajes` no baje de 60 ms no es un problema de `location`, sino del costo de `trips` bajo carga. El tiempo de asignación está dominado por el chofer simulado: espera hasta 2 s para consultar sus ofertas y 0,5 a 1,5 s para aceptar, más el sondeo de 200 ms del pasajero. El objetivo p95 ≤ 3 s queda en el límite: se cumplió en una corrida y se superó por 0,13 s en dos, con muy pocas muestras por corrida. No se ajusta el objetivo ni la hipótesis.

**Límites de esta medición.** Una máquina portátil que corre servicios, base, simulador y generador de carga a la vez; una sola tanda válida de 3 corridas por escenario; el p99 de `POST /viajes` varía entre corridas (65 a 89 ms en la base, 111 a 443 ms en la final) y no se investigó por qué. La causa exacta de los 500 de la ingenua no se confirmó en esta tanda (los servicios corrieron con `LOG_LEVEL=warn` y sin guardar el log); es consistente con un pool saturado con `connectionTimeoutMillis` de 5 s. No se repitió con 2000 choferes porque con 500 la diferencia ya es evidente.

## 2. Condición de carrera principal: aceptación simultánea de un viaje

### Hipótesis (escribir y comitear antes de medir)
Commit de la hipótesis: `bc84666`, anterior a `npm run medir:carrera` (`f0a758a`) y a los datos. Razonamiento previo, sin haber corrido todavía ninguna corrida de esta sección. En cada una se levanta un proceso nuevo de `trips`, se prepara un viaje con 50 ofertas `pendiente` (una por chofer) y se lanzan 50 `POST /viajes/:id/aceptar` a la vez, uno por chofer. Eso se repite en 100 viajes, uno detrás de otro.

- **Sin bloqueo (`BLOQUEO_VIAJES=off`).** `bloquearPorId` lee sin retener la fila y `guardar` escribe por id, sin mirar la versión. Cada aceptación abre una transacción con una conexión del pool, que es de 10: hasta 10 transacciones leen el viaje como `solicitado` antes de que alguna confirme, y todas lo asignan. Las que esperan conexión y arrancan después ya lo leen `asignado` y responden 409. Entonces espero **más de una aceptación exitosa en al menos 90 de los 100 viajes**, y que el máximo por viaje **no pase de 10** (el tamaño del pool).
- **Con bloqueo (`BLOQUEO_VIAJES=on`).** La fila del viaje se retiene con `FOR UPDATE`: las aceptaciones se turnan y solo la primera lo toma. Espero **exactamente 1 aceptación exitosa en los 100 viajes** (0 viajes con más de una) y 49 respuestas `VIAJE_NO_DISPONIBLE` por viaje.

| Medida | Sin bloqueo (`off`) | Con bloqueo (`on`) |
|---|---|---|
| Viajes con más de una aceptación (de 100) | **≥ 90** | **0** |
| Aceptaciones exitosas por viaje (mín / máx) | 1 / **≤ 10** | **1 / 1** |
| `aceptar` p95 | **< 400 ms** | **< 800 ms** y no más del doble que sin bloqueo |
| Pedidos por segundo durante las ráfagas | **≥ 200** | **≥ 100** |
| Lag del event loop de `trips`, p99 | **< 50 ms** | **< 50 ms** |
| rss de `trips` | **< 200 MB** | **< 200 MB** |

- El bloqueo cuesta latencia (los 50 pedidos se turnan sobre una fila) y no CPU: por eso espero que el lag del event loop no cambie entre los dos escenarios.
- Esta tabla no se corrige después de ver los datos: si falla, se explica en la conclusión.

### Entorno
- Máquina, CPU, RAM: portátil con AMD Ryzen 5 8645HS (6 núcleos, 12 hilos), 15,23 GB de RAM.
- Sistema operativo: Windows 11 Home 10.0.26300.
- Node.js: v24.16.0 en el host (`trips` y la herramienta de medición corrieron en el host, no en contenedores). El proyecto declara `engines.node >= 22`.
- PostgreSQL: 16.14, en un contenedor `postgres:16` descartable publicado en `127.0.0.1:55432`, porque el puerto 5432 de esta máquina lo ocupa la base de otro proyecto. Las bases son las de `docker/postgres/init.sql`; `trips_db` se migró con `npm run migrar -w @rumbo/trips`.
- Docker: sí, Docker 29.8.0, solo para Postgres.
- Qué más estaba corriendo: Docker Desktop con los contenedores de otro proyecto y los de Rumbo (`identity`, `trips`, `location` y `web`) en reposo, sin tráfico, el editor y la sesión de Claude Code en espera durante las corridas. `trips`, la herramienta de medición y Postgres comparten esa CPU: los números incluyen esa competencia y no son extrapolables a un servidor.
- Parámetros fijos del protocolo (están en `tools/medir/src/medir-carrera.js`): `LOG_LEVEL=warn` en `trips`, 50 choferes habilitados, 100 viajes por corrida, uno detrás de otro; por viaje, 50 ofertas `pendiente` y 50 `POST /viajes/:id/aceptar` lanzados a la vez, cada uno con su `Idempotency-Key`. Entre viaje y viaje se cancela el viaje para dejar libres a los 50 choferes; esa preparación no se cuenta en las latencias.
- Cada corrida levanta un proceso nuevo de `trips` (el histograma de lag de `/metricas` acumula desde el arranque) y empieza con los mismos choferes y sin los viajes de corridas anteriores.
- "Pedidos/s" es la cantidad de pedidos dividida por el tiempo que duraron las ráfagas (sin la preparación de cada viaje). Una corrida entera tarda más que 30 s; el tiempo total y el de las ráfagas están en `docs/mediciones-datos/`.

### Comandos exactos
```
docker compose up -d postgres
npm ci
npm run setup
docker compose stop trips location

npm run medir:carrera -- --bloqueo off --corridas 3 --viajes 100 --salida docs/mediciones-datos/carrera-sin-bloqueo.json
npm run medir:carrera -- --bloqueo on --corridas 3 --viajes 100 --salida docs/mediciones-datos/carrera-con-bloqueo.json
```
Cada comando levanta por su cuenta `trips` con `BLOQUEO_VIAJES=off` u `on`, siembra los choferes, hace las 100 ráfagas y escribe en la salida estándar de errores la fila de la tabla de abajo. En esta tanda se corrió con la base en el puerto 55432 y `TRIPS_PORT=3102` (variables de entorno que pisan las de `.env`), por lo que ya explicado en el entorno.

### Resultados

Datos crudos en `docs/mediciones-datos/carrera-*.json`. Unidades: milisegundos (ms), pedidos por segundo y megabytes (MB). Cada corrida son `viajes` ráfagas de 50 aceptaciones simultáneas; "pedidos/s" divide los pedidos por el tiempo de las ráfagas.

**Tanda 1: 100 viajes por corrida** (el protocolo de la hipótesis). Cada corrida duró entre 9 y 11 s sin bloqueo y 14 s con bloqueo, **menos de los 30 s de carga sostenida que pide la cátedra**: por eso se hizo la tanda 2.

| Escenario | Corrida | Viajes con más de una aceptación | Aceptaciones exitosas por viaje (mín / máx) | p50 aceptar (ms) | p95 (ms) | p99 (ms) | Pedidos/s | Lag p99 `trips` (ms) | Lag máx `trips` (ms) | Memoria rss (MB) |
|---|---|---|---|---|---|---|---|---|---|---|
| Sin bloqueo (`off`) | 1 | 97 de 100 | 1 / 10 | 71.09 | 97.82 | 143.15 | 590.7 | 8.09 | 12.94 | 209 |
| Sin bloqueo (`off`) | 2 | 97 de 100 | 1 / 10 | 71.53 | 94.17 | 115.03 | 596.3 | 8.71 | 12.23 | 270 |
| Sin bloqueo (`off`) | 3 | 97 de 100 | 1 / 10 | 78.99 | 113.1 | 171.15 | 528.3 | 9.35 | 14.92 | 271 |
| Con bloqueo (`on`) | 1 | 0 de 100 | 1 / 1 | 119 | 136.4 | 149.75 | 376.6 | 8.76 | 10.77 | 268 |
| Con bloqueo (`on`) | 2 | 0 de 100 | 1 / 1 | 119.24 | 135.04 | 148.73 | 379.9 | 6.76 | 11.05 | 269 |
| Con bloqueo (`on`) | 3 | 0 de 100 | 1 / 1 | 120.74 | 137.28 | 149.82 | 376.7 | 7.01 | 10.56 | 268 |

**Tanda 2: 400 viajes por corrida** (carga sostenida). Duración total de cada corrida: 38,7 s, 34,8 s y 78,1 s sin bloqueo; 68,8 s, 60,1 s y 60,5 s con bloqueo. Se corrió después de la tanda 1, con el mismo protocolo y sin cambiar la hipótesis.

| Escenario | Corrida | Viajes con más de una aceptación | Aceptaciones exitosas por viaje (mín / máx) | p50 aceptar (ms) | p95 (ms) | p99 (ms) | Pedidos/s | Lag p99 `trips` (ms) | Lag máx `trips` (ms) | Memoria rss (MB) |
|---|---|---|---|---|---|---|---|---|---|---|
| Sin bloqueo (`off`) | 1 | 389 de 400 | 1 / 10 | 68.95 | 125.85 | 171.67 | 579.2 | 8.66 | 14.26 | 307 |
| Sin bloqueo (`off`) | 2 | 380 de 400 | 1 / 10 | 65.79 | 90.75 | 112.84 | 643.7 | 7.76 | 15.74 | 302 |
| Sin bloqueo (`off`) | 3 | 393 de 400 | 1 / 10 | 118.01 | 319.35 | 749.19 | 282.5 | 11.43 | 15.66 | 244 |
| Con bloqueo (`on`) | 1 | 0 de 400 | 1 / 1 | 128.92 | 215.3 | 258.78 | 314.7 | 9.2 | 18.08 | 201 |
| Con bloqueo (`on`) | 2 | 0 de 400 | 1 / 1 | 126.96 | 143.45 | 157.32 | 358.2 | 8.33 | 14.08 | 304 |
| Con bloqueo (`on`) | 3 | 0 de 400 | 1 / 1 | 127.43 | 147.56 | 171.6 | 355 | 8.12 | 15.02 | 303 |

Otros datos de las corridas:
- Respuestas de la tanda 1: sin bloqueo, 629, 683 y 718 respuestas 200 sobre 5000 (el resto, 409 `VIAJE_NO_DISPONIBLE`); con bloqueo, exactamente 100 respuestas 200 y 4900 respuestas 409 en cada corrida. No hubo ninguna respuesta 5xx.
- En la base, sin bloqueo, 97 de los 100 viajes (tanda 1) quedaron con **más de una oferta `aceptada`**, los mismos que tuvieron más de una respuesta 200; con bloqueo, ninguno. Es decir, el dato guardado queda inconsistente, no solo la respuesta.
- `trips` en reposo, recién arrancado: rss de 83 MB (dos mediciones: 83 y 82 MB).

**Hipótesis frente a resultado (tanda 1):**

| Medida | Hipótesis | Resultado | ¿Se cumplió? |
|---|---|---|---|
| Viajes con más de una aceptación, sin bloqueo | ≥ 90 de 100 | 97, 97 y 97 | Sí |
| Máximo de aceptaciones por viaje, sin bloqueo | ≤ 10 | 10, 10 y 10 | Sí |
| Viajes con más de una aceptación, con bloqueo | 0 | 0, 0 y 0 | Sí |
| Aceptaciones por viaje, con bloqueo | 1 / 1 | 1 / 1 | Sí |
| `aceptar` p95, sin bloqueo | < 400 ms | 94 a 113 ms | Sí |
| `aceptar` p95, con bloqueo | < 800 ms y ≤ 2× el de sin bloqueo | 135 a 137 ms (1,2 a 1,5×) | Sí |
| Pedidos/s, sin bloqueo | ≥ 200 | 528 a 596 | Sí |
| Pedidos/s, con bloqueo | ≥ 100 | 377 a 380 | Sí |
| Lag p99 de `trips`, ambos | < 50 ms | 6,8 a 9,4 ms | Sí |
| rss de `trips`, ambos | < 200 MB | 209 a 271 MB | **No** |

### Conclusión

**Se cumplió lo central de la hipótesis y falló una medida.**

- **La carrera existe y el bloqueo la resuelve.** Sin bloqueo, 97 de cada 100 viajes (y 380 a 393 de cada 400) fueron aceptados por más de un chofer, y el máximo fue **exactamente 10**, el tamaño del pool de conexiones: la predicción de que el techo lo pone el pool se cumplió. Con el bloqueo hubo **una sola aceptación en los 1500 viajes** (3 × 100 más 3 × 400) y ningún viaje con dos ofertas aceptadas en la base. No investigué por qué 3 de cada 100 viajes sin bloqueo tuvieron una sola aceptación; lo más probable es que sus transacciones no se hayan superpuesto, pero no lo comprobé.
- **Qué cuesta el bloqueo.** El p50 sube de unos 71 a unos 120 ms, el p95 de 94 a 113 ms a 135 a 137 ms, y los pedidos por segundo bajan de unos 570 a unos 378 (cerca de un tercio menos): las 50 aceptaciones se turnan sobre una fila. El lag del event loop no cambia (p99 de 7 a 9 ms en los dos casos), como se esperaba: el bloqueo cuesta espera, no CPU.
- **Falló la memoria.** Esperaba menos de 200 MB y el rss quedó entre 201 y 307 MB, en los dos escenarios y casi igual en ambos (unos 270 MB). En reposo `trips` usa 83 MB, así que el aumento viene de la carga (miles de pedidos en ráfagas de 50), no del arranque. No hice un perfil del heap, así que no sé qué parte son conexiones, buffers o objetos todavía sin recolectar. La hipótesis no se ajusta: el número era demasiado optimista.
- **Las corridas no son del todo comparables entre sí.** En la tanda 2, la corrida 3 sin bloqueo tardó 78 s contra 35 s de las otras dos, con p95 de 319 ms, p99 de 749 ms y 283 pedidos/s contra unos 600. Los datos de consistencia (cuántos viajes tuvieron más de una aceptación) no cambian, pero las latencias de esa corrida no son representativas. No sé la causa: la máquina compartía CPU con Docker, Postgres y otros procesos, pero no lo verifiqué. Se informa tal cual y no se descarta.
- **Limitaciones.** Una sola máquina compartida con Postgres y la herramienta, con Node v24 (el proyecto declara ≥ 22). Los pedidos salen del mismo proceso que mide, y 50 choferes son los mismos en todos los viajes. Los números sirven para comparar los dos escenarios, no como capacidad de un servidor.
- **Para la defensa.** Si se quita el bloqueo (`BLOQUEO_VIAJES=off`), el test de 50 aceptaciones falla porque varios choferes ganan el mismo viaje; el máximo que se espera es el tamaño del pool, 10, y se vio exactamente eso.

## 3. Revisión del formato (S3)

Revisión de las secciones 1 y 2 contra `docs/requisitos.md` 6.2, hecha por Sebas el 29 de octubre de 2026. Los gráficos de `web/mediciones.html` leen los mismos JSON de `docs/mediciones-datos/`.

| Exigencia de 6.2 | Sección 1 (tarea pesada) | Sección 2 (carrera) |
|---|---|---|
| Hipótesis con número, escrita antes de medir | Sí, commit `fd10357` | Sí, commit `bc84666` |
| Entorno (máquina, SO, Node, base, Docker, qué más corría) | Sí | Sí |
| Comando exacto, copiable | Sí | Sí |
| Resultados en tabla con unidades: p50, p95, p99, pedidos/s, lag (p99 y máximo), memoria | Sí, ingenua y final | Sí, sin y con bloqueo |
| Conclusión honesta, hipótesis no ajustada | Sí (fallan dos números de la final y la memoria, y se informa) | Sí (falla la memoria y se informa) |
| Al menos 30 s sostenidos y 3 corridas por escenario | Sí: 60 s y 3 corridas, más una de 180 s | Tanda 1 de 9 a 14 s (menos de 30 s, se declara); tanda 2 de 35 a 78 s |
| Línea de base sobre un endpoint liviano | Sí, `/health` y el escenario base | No corresponde: la medición compara dos formas de resolver la misma carrera |
| Lag medido desde adentro del servidor | Sí, `GET /metricas` | Sí, `GET /metricas` |

**Los comandos se ejecutaron.** El 29 de octubre de 2026 se corrieron los dos comandos de `npm run` con parámetros más chicos para comprobar que arrancan y escriben el JSON: `npm run medir:solicitud -- --escenario optimizado --corridas 1 --duracion-s 30 --choferes 500` (30 s es el mínimo que acepta la herramienta) y `npm run medir:carrera -- --bloqueo on --corridas 1 --viajes 20`. Terminaron sin errores y con la misma forma de salida. Esas corridas, hechas con el navegador y otros procesos abiertos, **no reemplazan** a las tablas de arriba y no se usaron como datos. La repetición completa de las tres corridas por escenario queda para el clon limpio en otra máquina (S3, entregable 4).
