# 4. Los tests: qué hay, qué prueba cada grupo y cómo correrlos

## En números

`npm test` corre **1156 tests, 0 fallas** (el clon limpio verificado dio 1128; después se agregó un test de dominio, ver `06-defensa.md` sección B, y los 27 de `tools/preparar-demo`). Usan el corredor integrado de Node (`node:test`) con `node:assert/strict`, sin librerías de test externas. Un solo comando, `npm test`, corre todo; no se commitea un test fallando ni con `.skip`.

| Área | Tests | Qué cubre |
|---|---|---|
| `packages/shared` | 75 | La infraestructura común (config, logger, auth, idempotencia, apagado, observabilidad...) |
| `services/identity` | 47 | Registro, login, JWT, límites, seguridad |
| `services/trips` | 784 | El servicio central: dominio, contratos, integración, seguridad y concurrencia |
| `services/location` | 159 | Ubicaciones, grilla, buffer por lotes, seguridad |
| `tools/medir`, `tools/simulador` y `tools/preparar-demo` | 52 | Las herramientas de medición, de carga y el preparador de la demo (`npm run demo:preparar`) |
| `web` | 39 | El front: seguridad, SSE, mapa, formato |
| **Total** | **1156** | |

Detalle por carpeta:

| Carpeta | Tests |
|---|---|
| `shared/tests` | 75 |
| `identity/tests` (`arquitectura`) | 1 |
| `identity/tests/dominio` / `contratos` / `integracion` / `seguridad` | 12 / 9 / 9 / 16 |
| `trips/tests` (`arquitectura`) | 1 |
| `trips/tests/dominio` | 316 |
| `trips/tests/contratos` | 172 |
| `trips/tests/integracion` | 129 |
| `trips/tests/seguridad` | 135 |
| `trips/tests/concurrencia` | 31 |
| `location/tests` (`arquitectura`) | 1 |
| `location/tests/dominio` / `contratos` / `integracion` / `seguridad` / `concurrencia` | 53 / 25 / 26 / 50 / 4 |
| `tools/medir/tests` / `tools/simulador/tests` / `tools/preparar-demo/tests` | 11 / 14 / 27 |
| `web/tests` | 39 |

## Los cinco niveles (la misma estructura en cada servicio)

La estructura de carpetas la fija `CLAUDE.md` y se repite en cada servicio. Cada nivel responde una pregunta distinta.

### `tests/dominio`: ¿las reglas de negocio son correctas?
**Sin HTTP, sin base, sin servidor.** Usan los adaptadores **en memoria** y un `Reloj` manual (nunca duermen para esperar tiempo). Los de `trips` (316) corren sin ninguna variable de entorno: es la prueba de que el dominio no depende de nada de afuera.

Archivos de `trips/tests/dominio`: `aceptar-oferta`, `aceptar-programado`, `administracion`, `agendar-viaje`, `autorizacion`, `avanzar-viaje`, `cancelar-viaje`, `chofer`, `estimar-viaje`, `finalizar-viaje`, `iniciar-busqueda`, `iniciar-busqueda-programados`, `listar-ofertas-del-chofer`, `listar-viajes`, `obtener-viaje`, `oferta`, `oleadas`, `perfil-y-disponibilidad`, `procesar-ofertas-vencidas`, `seguimiento`, `solicitar-viaje`, `tarifa`, `ventana`, `viaje`, `viaje-programado`, `zona`.

Lo que prueban, por ejemplo: **cada transición válida e inválida** de la máquina de estados (tabla de `docs/modelo.md`), la tarifa con casos concretos (distancia 0 devuelve la mínima, redondeo, estimación igual a final con los mismos datos), las oleadas (la segunda se promueve al vencer la primera), una oferta vencida no se acepta, un chofer no habilitado no acepta, `seSolapan` con sus bordes (ventanas contiguas, contenidas, iguales).

En `identity`: política de password, registro, login (mismo error para usuario inexistente y contraseña errónea). En `location`: haversine, grilla, retención, recorrido.

### `tests/contratos`: ¿los adaptadores son intercambiables?
**La misma suite corre contra el adaptador en memoria y contra el de Postgres** (y contra la caché con Redis). Si los dos no se comportan igual, el contrato falla. Cada adaptador de persistencia tiene su test de contrato (`CLAUDE.md` §3).

`trips/tests/contratos`: `repositorio-viajes`, `repositorio-choferes`, `repositorio-ofertas`, `repositorio-parametros` y `repositorio-zonas` (estos dos, también envueltos por la caché en memoria y por la de Redis), `unidad-de-trabajo`, `notificador`, `cliente-de-ubicaciones` (contra un `location` real) y **`api-documentada`**.

`api-documentada.test.js` (uno por servicio) compara las rutas de `docs/api.md` con las que expone la app real: una ruta nueva sin documentar, o documentada y borrada, hace fallar el test.

`location`: el contrato `ubicaciones` corre contra los **tres** adaptadores (memoria, pg ingenuo y grilla con lotes).

### `tests/integracion`: ¿funciona con la base real?
Levantan la app en un puerto efímero y usan `fetch`. **Cada test deja la base en estado conocido al empezar** (`TRUNCATE` de las tablas que usa) y trabaja sobre las bases `*_test`, nunca sobre las reales.

`trips/tests/integracion`: `flujo-de-viaje` (asignado, en camino, en curso, finalizado con cobro), `administracion-http`, `historial-http`, `seguimiento-http`, `stream-de-viaje` y `eventos-de-viaje` (SSE), `idempotencia-http`, `programados-http`, **`restricciones-de-base`** (la base rechaza lo que el dominio dejaría pasar: el `EXCLUDE`, el índice único parcial, los `CHECK`), `vencimiento-de-ofertas` y `worker-de-ofertas` / `worker-de-programados` (el worker sigue tras un ciclo fallido), `salud` (`/ready` en 503 y luego 200), `seed`, `cache-de-tarifa-y-zonas` (Redis real).

### `tests/seguridad`: ¿resiste los ataques de la lista de la cátedra?
Un test negativo por cada control (ajeno, rol equivocado, campo extra, valor límite).

`trips/tests/seguridad`:

| Archivo | Qué prueba |
|---|---|
| `matriz-de-roles` | **Todas las combinaciones rol por endpoint**: los roles permitidos reciben 2xx y el resto `403`; sin token, `401`; y que la matriz cubre **cada ruta real** de la app |
| `acceso-ajeno` | Para cada endpoint con `:id`, pasajero B, chofer no asignado y chofer solo ofertado piden el recurso de otro: `404` |
| `contaminacion-de-prototipo` | `__proto__` y `constructor.prototype` (raíz y anidado) en **cada** `POST/PUT/PATCH`: `400` y `Object.prototype` intacto |
| `viajes`, `asignacion`, `programados` | Campos extra, valores límite, inyección SQL tratada como texto, el cuerpo no puede decidir quién es el chofer |
| `limite-de-solicitudes` | `429` con `Retry-After` en solicitud y estimación |
| `endurecimiento` | helmet, CORS, JSON inválido, 413, 404, `/metricas` sin clave |
| `auditoria-de-logs` | Tras pedidos con token, rechazos y una falla interna, el log no contiene tokens ni claves, y el error se encuentra por su `idCorrelacion` |

`identity/tests/seguridad` (autenticación, límites de login y de registro, endurecimiento, auditoría de logs) y `location/tests/seguridad` (un pasajero no publica ubicaciones, el `choferId` no viene del cuerpo, coordenadas fuera de rango, `__proto__`, `/interno/*` sin clave).

### `tests/concurrencia`: ¿la carrera está realmente resuelta?
**Verifican el dato final en la base**, no solo que no haya errores (`CLAUDE.md` §6). Se corren con `npm run test:concurrencia` (35 tests, ~45 s, 10 corridas seguidas sin una falla).

| Archivo | Qué prueba |
|---|---|
| `aceptar-50` | 50 choferes aceptan el mismo viaje: **1** `200` y 49 `409`; una sola oferta `aceptada` |
| `cancelar-vs-aceptar` | 40 rondas de cancelar y aceptar en paralelo: siempre uno de los dos resultados definidos |
| `chofer-un-viaje` | Un chofer con dos viajes ofertados los acepta a la vez: uno `200`, otro `CHOFER_OCUPADO` |
| `sin-interbloqueo` | Aceptaciones, cancelaciones y vencimientos cruzados: ningún `500` ni `40P01` (interbloqueo) |
| `idempotencia` | 10 pedidos simultáneos con la misma clave: un solo viaje, un solo cobro, una sola notificación |
| `finalizar-doble-cobro` | 10 `finalizar` a la vez: uno cobra, 9 `409 TRANSICION_INVALIDA`, un solo cobro |
| `vencimiento-vs-aceptar` | El worker vence una oferta justo cuando el chofer la acepta |
| `programados-solapados` | La carrera (a) de la variante B |
| `programado-vs-inmediato` | La carrera (b) de la variante B |
| `location/concurrencia/registro-simultaneo` | Muchos choferes registran ubicación a la vez |

### Arquitectura (`tests/arquitectura.test.js`, uno por servicio)
Recorre `dominio/` y comprueba que **ningún archivo importa** Express, `pg`, zod, `jose`, `argon2`, `shared` ni `infra/`. Es la segunda línea de la regla que también impone ESLint.

## Tests de `packages/shared` (75)

`arquitectura`, `auth` (JWT, algoritmo fijo, claves), `cliente-interno` (timeout y propagación de `X-Request-Id`), `config` (variable faltante: nombre y salida 1), `contexto` (`AsyncLocalStorage`), `db` (migrador), `errores` (500 genérico, detalle solo en el log con el mismo `idPedido`), `idempotencia` y `store-idempotencia`, `limite-de-tasa`, `logger` (formato y redacción de datos sensibles), `metricas`, **`observabilidad`** (receptor OTLP falso: un pedido deja spans de HTTP, Express, `pg` y `fetch`, métricas, y el log con el mismo `trace_id`; con el SDK apagado no sale nada), `salud`, `seguridad` (CORS con `exposedHeaders`, esquemas estrictos), **`servidor`** (apagado ordenado, `unhandledRejection`, señales).

## Web y herramientas

`web/tests`: `seguridad-web` (sin URLs externas, sin secretos, sin `/metricas` ni `/interno/*`, todo texto de la API con `textContent`), `sse`, `mapa`, `api`, `sesion`, `formato`, `mediciones`, `observabilidad`. `tools/`: la configuración y el cálculo de percentiles del simulador y de las mediciones.

## Cómo correrlos

```bash
npm test                              # todo
npm run test:concurrencia             # solo las carreras
node --env-file=.env --test --test-concurrency=1 "services/trips/tests/seguridad/*.test.js"   # una carpeta
node --test "services/trips/tests/dominio/**/*.test.js"                                          # dominio: sin base ni .env
```

`--test-concurrency=1` es obligatorio cuando se corren varias carpetas con base: comparten las bases `*_test` y se pisarían. Los tests de integración necesitan Postgres arriba y las URLs de `*_TEST_DATABASE_URL` del `.env` (ver `02-base-de-datos.md`); los de Redis necesitan `REDIS_URL`.

## Qué test falla si rompés algo (resultados de los ensayos)

El detalle de los seis ensayos que se hicieron (qué se rompió y qué tests fallaron) está en `06-defensa.md` sección B. En resumen, **cada una de las fallas que puede introducir el docente hace fallar al menos un test**, y eso es lo que permite encontrarla por el síntoma.

## Reglas de los tests (`CLAUDE.md` §7)

- Los tests de dominio usan adaptadores en memoria y `Reloj` manual; no duermen.
- Cada test de integración deja la base en estado conocido al empezar.
- Se testean las reglas difíciles y los bordes, **no la cobertura por número**: en la defensa se pregunta qué se eligió testear y por qué.
- Un test que falla en la entrega es un requisito no cumplido.
- Los tests de concurrencia verifican **el dato final** en la base.
- Cada adaptador de persistencia tiene un test de contrato que corre la misma suite contra memoria y pg.

## Qué mostrar de los tests en la defensa

1. **El dominio sin base:** `node --test "services/trips/tests/dominio/**/*.test.js"` con la base apagada. 316 tests en segundos.
2. **La carrera:** `aceptar-50` con `BLOQUEO_VIAJES=on` (pasa) y con `off` (falla): la predicción de la defensa.
3. **La matriz de roles:** una tabla completa de rol por endpoint, y el test que obliga a que una ruta nueva figure en ella.
4. **El contrato de un adaptador:** la misma suite corriendo sobre memoria y sobre pg.
5. **`restricciones-de-base`:** la base rechaza por sí sola lo que el dominio dejara pasar (segunda línea de defensa).
