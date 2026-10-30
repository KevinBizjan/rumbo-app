# 1. Visión general de Rumbo

## Qué es

**Rumbo** es una plataforma de viajes (tipo remís o taxi) del TFI de Programación IV (UTN FRRe). Un pasajero pide un viaje, el sistema ofrece el viaje a choferes cercanos, un chofer lo acepta, lo realiza y se cobra. Nuestra variante obligatoria es la **B: viajes programados** (el pasajero agenda el viaje para más tarde y el sistema busca chofer a último momento).

Los tres problemas que la cátedra quiere ver resueltos, y por los que nos van a preguntar:

1. **La carrera principal:** un viaje se asigna a un solo chofer y un chofer tiene un solo viaje activo, aun con decenas de aceptaciones simultáneas (30 % de la nota grupal).
2. **La tarea pesada:** recibir cientos de ubicaciones por segundo y buscar choferes cercanos sin frenar el event loop.
3. **El ataque cruzado:** otro grupo ataca nuestro sistema y nosotros atacamos al grupo 3 (semana 11).

## Roles

| Rol | Qué hace |
|---|---|
| `pasajero` | Estima, solicita y agenda viajes, los cancela, los sigue en tiempo real |
| `chofer` | Se declara disponible, envía su ubicación, ve ofertas y las acepta, y conduce el viaje (en camino, iniciar, finalizar) |
| `operador` | Ve los viajes no terminales y puede cancelar cualquiera con un motivo |
| `administrador` | Habilita choferes y edita la tarifa y las zonas de operación |

El registro público solo crea `pasajero` y `chofer`; operador y administrador existen solo por el seed.

## Qué corre dónde

```
                          navegador (web/, puerto 8080)
                                      |
        +-----------------------------+------------------------------+
        |                             |                              |
  identity :3001                 trips :3002                    location :3003
  (usuarios, JWT)         (viajes, ofertas, cobro,        (ubicaciones, búsqueda de
        |                  tarifa, zonas, tiempo real)      choferes cercanos, recorrido)
        |                      |         |                         |
   identity_db             trips_db       +---- HTTP con ----> location_db
                                |             X-Internal-Key
                              Redis (caché de tarifa y zonas)

   Los tres hablan con Postgres (una sola instancia, tres bases) y envían telemetría
   (métricas, trazas, logs) a Grafana Cloud cuando OTEL_SDK_DISABLED=false.
```

| Servicio | Puerto | Base | Qué hace | Es dueño de |
|---|---|---|---|---|
| `identity` | 3001 | `identity_db` | Registro, login (argon2id), emite el JWT | `usuarios`, `idempotencia` |
| `trips` | 3002 | `trips_db` | Toda la lógica del viaje: estimar, solicitar, agendar, ofertas, aceptar, cancelar, ciclo del viaje, cobro simulado, notificaciones, SSE, administración | `viajes`, `ofertas`, `choferes`, `cobros`, `notificaciones`, `parametros_tarifa`, `zonas`, `idempotencia` |
| `location` | 3003 | `location_db` | Recibe ubicaciones de los choferes, devuelve candidatos cercanos y el recorrido real | `ultima_ubicacion`, `historial_ubicaciones` |
| `web` | 8080 | — | Front mínimo (nginx sirviendo `web/`): solo para mostrar que todo funciona | — |
| `postgres` | 5432 (ver `02-base-de-datos.md`) | las tres | Una instancia con las tres bases más las de test | — |
| `redis` | 6379 (solo `127.0.0.1`) | — | Caché de la tarifa y las zonas de `trips` | — |

**Por qué `trips` no se parte:** la regla central ("un viaje, un chofer; un chofer, un viaje activo") necesita una sola transacción sobre viaje y chofer. Por eso `trips` es dueño de ambos. `location` se separa porque tiene otro perfil de carga (cientos de escrituras por segundo). `identity` se separa porque su ciclo de vida y su seguridad son independientes (ADR 0004).

**Cómo se hablan los servicios:** los tres confían en el JWT (firma y expiración) y no consultan a `identity` en cada pedido. `trips` llama a `location` por HTTP con la cabecera `X-Internal-Key` y propaga el `X-Request-Id`. Si `location` no responde, `trips` **falla cerrado**: no asigna nada y el viaje pasa a `sin_choferes_disponibles`.

## Un viaje de punta a punta

1. El pasajero llama `POST /viajes/estimacion` (precio y duración, sin crear nada).
2. `POST /viajes` (con `Idempotency-Key`): `trips` valida zona y distancia, calcula la tarifa y crea el viaje `solicitado`.
3. `trips` le pide candidatos a `location` (`GET /interno/candidatos`) y crea **ofertas en oleadas**: las primeras `OLEADA_TAMANO` (3) quedan `pendiente` con vencimiento a `OFERTA_TTL_S` (20 s), el resto `en_espera`.
4. Un chofer ve su oferta (`GET /choferes/yo/ofertas`) y la acepta (`POST /viajes/:id/aceptar`). La aceptación bloquea **primero el viaje, después el chofer**, verifica que el chofer esté habilitado y sin solapamiento y deja el viaje `asignado`.
5. Si nadie acepta, un **worker** (`worker-ofertas`) vence las ofertas y promueve la siguiente oleada; sin más candidatos el viaje queda `sin_choferes_disponibles`.
6. El chofer pasa el viaje a `chofer_en_camino`, `en_curso` y `finalizado`. Al finalizar se calcula el precio final con el recorrido real (de `location`), se cobra con la pasarela simulada y todo queda en **una sola transacción**.
7. Mientras tanto, el pasajero ve el estado y la posición del chofer por SSE (`GET /viajes/:id/eventos`) o consulta `GET /viajes/:id/seguimiento`.

**Variante B (programado):** `POST /viajes/programados` crea el viaje `programado`. El worker `worker-programados` busca choferes `PROGRAMADO_ANTELACION_MIN` minutos antes de la hora y crea las ofertas con las mismas reglas. Para que dos programados no pisen al mismo chofer, la base tiene una restricción `EXCLUDE` sobre las ventanas de tiempo (ADR 0006).

### Máquina de estados del viaje

```
solicitado  ──aceptar──▶ asignado ──▶ chofer_en_camino ──▶ en_curso ──▶ finalizado
programado  ──aceptar──▶
   │ │                      │                │
   │ └─ sin candidatos / ofertas agotadas ──▶ sin_choferes_disponibles
   └──── cancelar ──▶ cancelado_pasajero | cancelado_chofer | cancelado_operador
```

Estados activos: `asignado`, `chofer_en_camino`, `en_curso`. Terminales: `finalizado`, `cancelado_*`, `sin_choferes_disponibles` (un terminal nunca cambia). Cualquier otra transición responde `409 TRANSICION_INVALIDA`. Tabla completa en `docs/modelo.md` sección 2.

## Estructura del repositorio

```
rumbo-app/
├─ packages/shared/src/      infraestructura común (config, logger, seguridad, auth, idempotencia,
│                            apagado ordenado, observabilidad...). Solo la usa la capa infra.
├─ services/
│  ├─ identity/ trips/ location/
│  │   └─ src/
│  │       ├─ dominio/       reglas de negocio puras: entidades, casos de uso, puertos
│  │       ├─ infra/         adaptadores: db (pg), http (Express), externos, memoria, redis
│  │       ├─ composicion.js el ÚNICO archivo que conoce los adaptadores concretos
│  │       ├─ config.js      variables de entorno validadas con zod
│  │       └─ servidor.js    arranca todo
│  └─ (cada uno con scripts/ migrar y seed, y tests/)
├─ tools/simulador/          500 choferes y pasajeros de prueba (npm run simular)
├─ tools/medir/              mediciones con autocannon (medir:solicitud, medir:carrera)
├─ web/                      front mínimo, HTML + JS sin frameworks
├─ demo/                     colección de requests (.http) y la guía de observabilidad
├─ docs/                     arquitectura, modelo, api, ADR, mediciones, ataque, esta guía
├─ docker/postgres/init.sql  crea las bases
├─ docker-compose.yml        postgres, redis, identity, trips, location, web
└─ .github/workflows/ci.yml  la secuencia de corrección en cada PR
```

## Arquitectura hexagonal: lo que hay que poder explicar

- **Dominio** (`src/dominio/`): reglas de negocio puras. **No importa** Express, `pg`, zod, jose, argon2, `shared` ni `infra/`. Lo impide una regla de ESLint y `tests/arquitectura.test.js`.
- **Puerto:** un contrato escrito en JSDoc dentro de `dominio/puertos/` (por ejemplo `RepositorioViajes`, `Reloj`, `ClienteDeUbicaciones`, `PasarelaDeCobro`, `Cache`).
- **Adaptador:** una implementación del puerto en `infra/`. Cada puerto tiene **al menos dos**: el real (pg, HTTP, Redis) y uno **en memoria** para tests.
- **Caso de uso:** una función que **recibe sus puertos por parámetro** y devuelve la función que ejecuta el caso (por ejemplo `crearAceptarOferta({ uow, notificador, eventos, reloj, margenMin })`).
- **`composicion.js`:** el único lugar donde se eligen los adaptadores. Cambiar de adaptador (por ejemplo notificar en un archivo en vez de la base) toca solo ese archivo y un adaptador nuevo.
- **`UnidadDeTrabajo`:** agrupa varias operaciones sobre varias tablas en una transacción (`BEGIN`, `COMMIT`, `ROLLBACK`) y es donde se toman los bloqueos (`uow-pg.js`).
- **`ErrorDeDominio` con `codigo`:** los errores de negocio los lanza el dominio con un código (`VIAJE_NO_DISPONIBLE`, `CHOFER_OCUPADO`...). Solo `infra/http` los traduce a HTTP (`mapa-de-errores.js`).

## Glosario para la oral

| Término | Qué significa en Rumbo |
|---|---|
| **Idempotencia** | Repetir una operación con la misma `Idempotency-Key` produce su efecto una sola vez y devuelve la misma respuesta. La tabla `idempotencia` y su `PRIMARY KEY` lo garantizan (ADR 0010) |
| **Carrera (race condition)** | Dos operaciones simultáneas que, sin protección, dejan datos inconsistentes. La principal: dos choferes aceptando el mismo viaje |
| **`SELECT ... FOR UPDATE`** | Bloquea la fila hasta que termina la transacción; el segundo que la pide espera |
| **`SKIP LOCKED`** | Saltea las filas que otro tiene bloqueadas: lo usan los workers para no esperar ni procesar dos veces |
| **Interbloqueo (deadlock)** | Dos transacciones que se esperan mutuamente. Se evita con un orden global de bloqueo: viaje y después chofer |
| **`EXCLUDE`** | Restricción de Postgres que impide filas con el mismo chofer y ventanas de tiempo solapadas |
| **`AsyncLocalStorage` (ALS)** | Guarda datos (el `idPedido`) que siguen a un pedido a través de todas sus operaciones asíncronas sin pasarlos por parámetro |
| **`idCorrelacion`** | El `idPedido` que ve el cliente en un error. Con él se busca el detalle en el log |
| **`trace_id`** | El identificador de OpenTelemetry que une las métricas, trazas y logs de un mismo pedido entre servicios |
| **Event loop** | El hilo único de Node: si algo síncrono lo bloquea, se frenan todos los pedidos |
| **Fallar cerrado** | Si no responde algo de lo que depende una decisión de seguridad, cobro o acceso, se niega la operación |
| **Worker** | Ciclo que procesa trabajo pendiente leyendo la base (vencimiento de ofertas, búsqueda de programados) |
| **SSE** | Server-Sent Events: un `GET` que queda abierto y el servidor va enviando eventos |
| **Grilla** | Estructura en memoria que divide el mapa en celdas para buscar choferes cercanos sin recorrer a todos (ADR 0007) |
| **Prototype pollution** | Ataque que mete `__proto__` o `constructor.prototype` en un cuerpo JSON para contaminar `Object.prototype`. Lo frena `.strict()` de zod |

## Tecnología fija

Node.js 22 o superior (se probó con v24), JavaScript ESM (`"type": "module"`, imports con extensión `.js`), Express 5, PostgreSQL 16 con `pg` y SQL directo, zod, `jose` (JWT), `argon2`, `helmet`, `cors`, `express-rate-limit`, `node:test`. Más `pino`, OpenTelemetry y el cliente de Redis, que pidió el otro profesor. Sin TypeScript, sin ORM, sin NestJS.
