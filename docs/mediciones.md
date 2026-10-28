# Informe de mediciones

Formato exigido (`docs/requisitos.md` 6.2): hipótesis con número **escrita antes de medir** (con su commit anterior a la medición), entorno, comando exacto copiable, tabla de resultados con unidades, conclusión honesta. Mínimo 30 s de carga sostenida por corrida y **3 corridas** por escenario. Si difieren mucho, se informa. Si la hipótesis falla, se documenta igual y no se reescribe.

Las secciones se completan durante el cuatrimestre: la 1 por Sebas (semanas 4–9) y la 2 por Diego (semanas 8–9).

El lag del event loop y la memoria salen de `GET /metricas` de cada servicio (medidos desde adentro con `monitorEventLoopDelay`), no se estiman desde afuera.

## 1. Tarea pesada: recepción masiva de ubicaciones y búsqueda de candidatos

### Hipótesis (escrita y comiteada antes de medir)

Razonamiento previo, sin haber corrido todavía las tres corridas por escenario. Cada `POST /ubicaciones` de la versión ingenua hace dos consultas a Postgres; con 500 choferes cada 2 s son 250 pedidos y unas 400 consultas por segundo sobre un pool de 10 conexiones, y cada `POST /viajes` trae todas las posiciones vigentes (unas 500 filas) y calcula la distancia en JavaScript. La versión final responde el `POST /ubicaciones` solo con la grilla en memoria y escribe la base una vez por segundo.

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
Razonamiento previo, sin haber corrido todavía ninguna corrida de esta sección. En cada una se levanta un proceso nuevo de `trips`, se prepara un viaje con 50 ofertas `pendiente` (una por chofer) y se lanzan 50 `POST /viajes/:id/aceptar` a la vez, uno por chofer. Eso se repite en 100 viajes, uno detrás de otro.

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
_Igual que la sección 1._

### Comandos exactos
```
# completar (npm run medir:carrera con BLOQUEO_VIAJES=off y on)
```

### Resultados
| Escenario | Corrida | Viajes con más de una aceptación (de 100) | Aceptaciones exitosas por viaje (mín / máx) | p50 aceptar (ms) | p95 (ms) | p99 (ms) | Pedidos/s | Lag p99 `trips` (ms) | Lag máx `trips` (ms) | Memoria rss (MB) |
|---|---|---|---|---|---|---|---|---|---|---|
| Sin bloqueo (`off`) | 1 | | | | | | | | | |
| Sin bloqueo (`off`) | 2 | | | | | | | | | |
| Sin bloqueo (`off`) | 3 | | | | | | | | | |
| Con bloqueo (`on`) | 1 | | | | | | | | | |
| Con bloqueo (`on`) | 2 | | | | | | | | | |
| Con bloqueo (`on`) | 3 | | | | | | | | | |

### Conclusión
_Qué pasó, si la hipótesis se cumplió y por qué._
