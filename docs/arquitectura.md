# Arquitectura

Documento de referencia para programar. Las decisiones acá están tomadas a nivel de diseño; cada una se registra como ADR en el momento en que el módulo correspondiente la implementa (ver `docs/adr/README.md`).

## 1. Decisiones de base

| Tema | Decisión | Por qué (resumen) |
|---|---|---|
| Lenguaje | **JavaScript** | TypeScript no suma nota. Sin paso de compilación: Docker, tests y depuración más simples, y los cambios en vivo de la defensa son más rápidos. La validación en runtime con zod es obligatoria igual. Los puertos se definen con JSDoc y se verifican con tests de contrato. |
| Módulos | **ESM** (`"type": "module"`) | Es el estándar de Node 22, permite `await` de nivel superior y `import.meta.dirname`. Costo: imports con extensión `.js` y sin `__dirname`. No se mezcla CommonJS. |
| Arquitectura | **3 microservicios** + paquete compartido | Requisito del otro profesor. Cada servicio tiene su base, su composición y su despliegue. Ver sección 2. |
| Framework HTTP | Express 5 | Los handlers async propagan errores al middleware sin envoltorio. |
| Base de datos | PostgreSQL 16, una base por servicio | SQL directo con `pg`. Se necesitan `FOR UPDATE`, `EXCLUDE` y rangos de tiempo, que un ORM oculta. |
| Validación | zod con `.strict()` | Rechaza campos no declarados, incluido `__proto__`. |
| Auth | JWT HS256 (`jose`) + argon2id | Los servicios verifican el token sin llamar a identidad. |
| Tiempo real | SSE | Solo hay flujo servidor → cliente. Reconexión trivial. |
| Tests | `node:test` + `node:assert` | Sin dependencias extra. HTTP de prueba con `fetch` nativo. |
| Carga | `autocannon` (dev) | Mide latencia por percentiles. |
| Logs | Logger propio JSON (~30 líneas) + `AsyncLocalStorage` | Más fácil de explicar en la defensa que una librería. |

Librerías permitidas: `express`, `pg`, `zod`, `jose`, `argon2`, `helmet`, `cors`, `express-rate-limit`. Dev: `eslint` (con `@eslint/js` para las reglas recomendadas y `globals` para los globales de Node, que desde ESLint 10 se instalan aparte), `autocannon`. Agregar otra requiere avisar al equipo.

## 2. Mapa de servicios

```mermaid
flowchart LR
  web[web estático] --> identity
  web --> trips
  web --> location
  trips -- HTTP interno --> location
  identity --> dbi[(identity_db)]
  trips --> dbt[(trips_db)]
  location --> dbl[(location_db)]
```

| Servicio | Puerto | Responsabilidad | Datos propios |
|---|---|---|---|
| `identity` | 3001 | Registro, login, emisión de JWT, roles | `usuarios` |
| `trips` | 3002 | Viajes, ofertas, asignación, máquina de estados, tarifa, cobro simulado, viajes programados, seguimiento y SSE, perfil y habilitación de choferes, zonas de operación, notificaciones | `viajes`, `ofertas`, `choferes`, `cobros`, `notificaciones`, `parametros_tarifa`, `zonas`, `idempotencia` |
| `location` | 3003 | Recepción masiva de ubicaciones, búsqueda de choferes cercanos, historial y recorrido | `ultima_ubicacion`, `historial_ubicaciones` |

**Por qué el límite está ahí.** La regla central ("un viaje, un chofer; un chofer, un viaje activo") necesita una sola transacción sobre viaje y chofer. Por eso `trips` es dueño de ambos y no se parte. `location` se separa porque tiene otro perfil de carga (cientos de escrituras por segundo) y es exactamente la tarea pesada de la cátedra. `identity` se separa porque su ciclo de vida y su seguridad son independientes.

**Decisiones que se derivan:**
- `location` solo conoce **posiciones**. No sabe si un chofer está habilitado, disponible u ocupado. Devuelve candidatos ordenados por distancia (son una pista) y `trips` los filtra contra su propia base, que es la fuente de verdad. La decisión definitiva ocurre bajo bloqueo dentro de `trips`.
- Los servicios confían en el JWT (firma y expiración) y no consultan a `identity` en cada pedido. El rol cambia efectivamente al vencer el token (ADR de autenticación).
- Llamadas entre servicios: HTTP síncrono con timeout corto, cabecera `X-Internal-Key` y `X-Request-Id` propagado. Las rutas `/interno/*` exigen la clave y no se usan desde el front.
- `trips` corre en **una sola instancia** (workers y SSE viven en el proceso). Los workers usan `SKIP LOCKED`, así que una segunda instancia no rompería datos, pero el SSE no se propagaría. Límite conocido y documentado.

## 3. Estructura del repositorio

```
/
├─ README.md  CLAUDE.md
├─ package.json                 workspaces: packages/*, services/*, tools/*
├─ Dockerfile                   una imagen; el comando decide el servicio
├─ docker-compose.yml           postgres, identity, trips, location, web
├─ docker/postgres/init.sql     crea las bases y las de test
├─ .env.example
├─ .github/workflows/ci.yml     secuencia de corrección en cada PR a dev y main
├─ packages/shared/             infraestructura común (nunca dominio)
├─ services/identity/
├─ services/trips/
├─ services/location/
├─ web/                         front mínimo estático (nginx)
├─ tools/simulador/             500 choferes y pasajeros de prueba
├─ tools/medir/                 scripts de medición con autocannon
├─ demo/                        colección de requests (.http)
└─ docs/
```

`packages/shared` contiene: config, contexto (ALS), logger, manejador de errores, health/ready, servidor con apagado ordenado, migrador, pool `pg`, seguridad HTTP, rate limit, autenticación JWT, clave interna, idempotencia, métricas del event loop, observabilidad (OpenTelemetry y `pino`) y cliente HTTP interno. **Solo lo usa la capa `infra` de cada servicio; el dominio nunca lo importa.** Compartirlo acopla los servicios; se acepta por el tamaño del proyecto y queda escrito en el ADR de microservicios.

## 4. Estructura interna de cada servicio

```
services/<nombre>/
├─ package.json
├─ scripts/migrar.js            aplica src/infra/db/migraciones con la config del servicio
├─ scripts/seed.js
├─ src/
│  ├─ dominio/                  reglas puras. Solo imports relativos y node:crypto
│  │  ├─ errores.js             ErrorDeDominio + subclases con `codigo`
│  │  ├─ <entidades>.js
│  │  ├─ casos-de-uso/          un archivo por caso de uso
│  │  └─ puertos/               contratos JSDoc de cada puerto
│  ├─ infra/
│  │  ├─ http/                  app Express, rutas, esquemas zod, mapa de errores → HTTP
│  │  ├─ db/                    adaptadores pg y migraciones/*.sql
│  │  ├─ externos/              adaptadores de servicios externos y simulados
│  │  └─ memoria/               adaptadores falsos para tests
│  ├─ config.js                 esquema de variables de entorno
│  ├─ composicion.js            único lugar que crea adaptadores y los inyecta
│  └─ servidor.js               arranque, workers, detener()
└─ tests/
   ├─ dominio/  integracion/  seguridad/  concurrencia/  contratos/
```

Reglas de dependencia: `dominio` no importa nada de `infra` ni de librerías. `infra` importa `dominio`. `composicion.js` importa a ambos. Se verifica con ESLint (`no-restricted-imports`) y con `tests/arquitectura.test.js` en cada servicio, que lee los imports de `src/dominio/**`.

Los tests de contrato (`tests/contratos/`) ejecutan **la misma suite** contra el adaptador en memoria y el adaptador pg de cada puerto de persistencia. Es la prueba de que el falso se comporta como el real.

## 5. Puertos y adaptadores

### identity
| Puerto | Real | Falso |
|---|---|---|
| `RepositorioUsuarios` | `repositorio-usuarios-pg` | `repositorio-usuarios-memoria` |
| `HasherDePassword` | `hasher-argon2` | `hasher-plano` (solo tests) |
| `EmisorDeTokens` | `emisor-jwt` | `emisor-fijo` |
| `Reloj` | `reloj-sistema` | `reloj-fijo` |

### trips
| Puerto | Real | Falso |
|---|---|---|
| `UnidadDeTrabajo` | `uow-pg` (transacción) | `uow-memoria` (exclusión mutua) |
| `RepositorioViajes` | `repositorio-viajes-pg` | memoria |
| `RepositorioChoferes` | pg | memoria |
| `RepositorioOfertas` | pg | memoria |
| `RepositorioParametros` (tarifa) | pg | memoria |
| `RepositorioZonas` | pg | memoria |
| `ClienteDeUbicaciones` (candidatos, posición, recorrido) | `cliente-ubicaciones-http` | memoria |
| `CalculadorDeRuta` | `ruta-haversine` (distancia × factor, velocidad urbana) | `ruta-fija` |
| `PasarelaDeCobro` | `cobro-simulado` (aprueba siempre; demora asíncrona `COBRO_DEMORA_MS`) | `cobro-memoria` (puede configurarse para fallar) |
| `Notificador` | `notificador-pg` (tabla `notificaciones` + log) | `notificador-memoria` |
| `PublicadorDeEventos` | `eventos-emitter` (SSE en proceso) | `eventos-memoria` |
| `Reloj` | sistema | fijo/manual |

### location
| Puerto | Real | Falso |
|---|---|---|
| `Ubicaciones` (registrar, cercanos, posicion, recorrido, purgar) | `ubicaciones-pg-ingenuo` y `ubicaciones-grilla-lotes` (final) | `ubicaciones-memoria` |
| `Reloj` | sistema | fijo |

`UBICACIONES_MODO=ingenuo|optimizado` elige entre los dos reales en `composicion.js`. Ese cambio de adaptador por variable de entorno es la demostración práctica de la separación hexagonal. `memoria` es un tercer valor, solo para tests: usa `ubicaciones-memoria` sin tocar la base. `optimizado` rehidrata la grilla desde `ultima_ubicacion` al arrancar y vacía su buffer en `detener()` (ADR 0008).

El muestreo del historial (a lo sumo un punto cada `HISTORIAL_MIN_INTERVALO_S` por chofer) no lo hace el adaptador: lo decide el caso de uso `registrar-ubicacion` con `politica-retencion` y se lo pasa al puerto (`enHistorial`). Por eso los adaptadores se comportan igual y la misma suite de contrato sirve para todos.

## 6. Unidad de trabajo y bloqueos

Los casos de uso que modifican varias tablas reciben una `UnidadDeTrabajo` y trabajan dentro de `ejecutar`. El adaptador pg abre una transacción y entrega repositorios ligados al mismo cliente. El adaptador en memoria serializa las llamadas con un mutex para que los tests de dominio sean deterministas.

```js
await uow.ejecutar(async ({ viajes, choferes, ofertas }) => {
  const viaje = await viajes.bloquearPorId(viajeId);
  const chofer = await choferes.bloquearPorId(choferId);
  const oferta = await ofertas.buscarPendiente(viajeId, choferId);
  viaje.asignar({ chofer, oferta, ahora: reloj.ahora() });
  await viajes.guardar(viaje);
  await ofertas.resolverAceptada(viajeId, choferId);
});
```

`bloquearPorId` es `SELECT ... FOR UPDATE` en pg. **Orden de bloqueo global: viaje, luego chofer. Nunca al revés.** Así dos operaciones no pueden esperarse en ciclo. La operación que solo toca al chofer (declarar disponibilidad) toma un solo bloqueo, por lo que no puede formar un ciclo.

Defensa en profundidad: además del bloqueo, la base impide el estado inválido con un índice único parcial y una restricción `EXCLUDE` (ver `docs/modelo.md`). Un error `23505` o `23P01` se traduce a `CHOFER_OCUPADO` (409).

`BLOQUEO_VIAJES=on|off` en `composicion.js` reemplaza `bloquearPorId` por una lectura sin bloqueo. Existe **solo** para la medición de la carrera y para la defensa ("qué pasa si se quita el bloqueo"). La composición imprime una advertencia si se usa `off`. En concreto, `uow-pg` entrega un repositorio de viajes que lee sin retener la fila en `bloquearPorId` y escribe por id en `guardar`, sin comparar la `version`: así el fallo sin bloqueo es visible y el control optimista no lo tapa. Los repositorios de chofer y de ofertas no cambian.

### Qué bloquea cada operación

| Operación | Bloquea, en este orden | Por qué no interbloquea |
|---|---|---|
| Aceptar una oferta | viaje, chofer | Es la única que toma dos bloqueos y respeta el orden global |
| Cancelar, en camino, iniciar, finalizar | viaje | Una sola clase de bloqueo |
| Vencer ofertas (worker) | viajes, `ORDER BY id`, `SKIP LOCKED` | Nunca espera: un viaje ocupado se deja para el ciclo siguiente |
| Declarar disponibilidad | chofer | Una sola clase de bloqueo |
| Solicitar un viaje | ninguno de los existentes | Inserta el viaje y sus ofertas; la clave foránea de `ofertas.chofer_id` toma un bloqueo compartido del chofer que, a lo sumo, espera a una aceptación en curso |

Con `ORDER BY id` o `SKIP LOCKED` al tomar varios viajes y el orden viaje, chofer entre clases, no hay ciclo posible. El detalle y las alternativas están en el ADR 0005.

## 7. Flujos principales

### Solicitud y asignación (viaje inmediato)

```mermaid
sequenceDiagram
  participant P as Pasajero
  participant T as trips
  participant L as location
  participant C as Chofer
  P->>T: POST /viajes/estimacion
  T-->>P: precio y tiempo estimados
  P->>T: POST /viajes (Idempotency-Key)
  T->>L: GET /interno/candidatos
  L-->>T: choferes cercanos ordenados
  T->>T: filtra por habilitado/disponible/libre, crea viaje + ofertas (oleada 1)
  T-->>P: 201 viaje solicitado
  C->>T: GET /choferes/yo/ofertas (polling)
  C->>T: POST /viajes/:id/aceptar
  T->>T: tx: lock viaje, lock chofer, asigna
  T-->>C: 200 asignado (o 409 si otro ganó)
  T-->>P: SSE estado=asignado
```

**Ofertas por oleadas.** Al confirmar, `trips` obtiene hasta `CANDIDATOS_MAX` candidatos y crea una oferta por cada uno. Las primeras `OLEADA_TAMANO` quedan `pendiente` con vencimiento `ahora + OFERTA_TTL_S`; el resto queda `en_espera`. El primer chofer que acepta gana. Cuando vence la oleada, el worker promueve la siguiente. Sin más candidatos, el viaje pasa a `sin_choferes_disponibles`.

**Zona de operación.** Estimar, solicitar y agendar exigen que el origen esté dentro de una zona activa (`docs/modelo.md` sección 4). Las zonas las configura el administrador.

**Vencimiento sin cliente.** El vencimiento se guarda en la base (`vence_en`) y lo procesa un worker de `trips` (intervalo `WORKER_INTERVALO_MS`) con `FOR UPDATE SKIP LOCKED`. No hay `setTimeout` por oferta: sobrevive a reinicios y no depende de que el chofer esté conectado.

### Viaje programado (variante B)

1. `POST /viajes/programados` crea el viaje en `programado` con `busqueda_desde = programado_para − PROGRAMADO_ANTELACION_MIN`.
2. El worker de programados toma los viajes con `busqueda_desde <= ahora` (`SKIP LOCKED`), busca candidatos que no tengan ventanas solapadas y crea las ofertas con la misma lógica de oleadas.
3. Al aceptar, el viaje pasa a `asignado` con `ventana = [programado_para − margen, programado_para + duración_est + margen]`. La restricción `EXCLUDE` impide solapamientos con cualquier otro viaje activo del chofer, inmediato o programado.
4. Para un programado cuenta solo el solapamiento de ventanas: un chofer que termina un viaje antes de que empiece la ventana puede tomarlo. El índice parcial `viajes_un_activo_por_chofer` sigue impidiendo dos viajes "ahora" a la vez (ADR 0006).
5. Si no hay chofer, pasa a `sin_choferes_disponibles` y se notifica al pasajero en ese momento, que ocurre `PROGRAMADO_ANTELACION_MIN` minutos antes de la hora pedida (el "aviso con antelación").

### Seguimiento en tiempo real
`GET /viajes/:id/eventos` es un stream SSE. Detalle del contrato en `docs/api.md`. Al reconectar, el servidor siempre envía primero un `estado` con el snapshot completo, así que el cliente no puede quedar desincronizado. Se ignora `Last-Event-ID` a propósito porque el snapshot alcanza. El stream de posición consulta a `location` cada `SEGUIMIENTO_INTERVALO_S` mientras el viaje está activo.

## 8. Configuración

Toda la configuración sale de variables de entorno, validada con zod al arrancar (falta o valor inválido → mensaje con el nombre exacto de la variable y `process.exit(1)`). `.env.example` contiene todas. Los servicios leen variables con prefijo propio para poder compartir un único `.env` en el host; `docker-compose.yml` sobrescribe las URLs con los nombres de host de la red de Docker.

| Variable | Usada por | Ejemplo |
|---|---|---|
| `NODE_ENV`, `LOG_LEVEL` | todos | `development`, `info` |
| `JWT_SECRET` (mín. 32 caracteres) | todos | valor de ejemplo |
| `INTERNAL_API_KEY` (mín. 16 caracteres) | todos (`/metricas`); trips y location también para `/interno/*` | valor de ejemplo |
| `CORS_ORIGENES` (lista separada por comas) | todos | `http://localhost:8080,http://localhost:5173` (la web actual y el servidor de desarrollo de la app Vue) |
| `SHUTDOWN_TIMEOUT_MS` | todos | `10000` |
| `PROXIES_CONFIABLES` (opcional, de 0 a 5) | todos | `0`; `1` detrás del proxy del despliegue. Con `0` se ignora `X-Forwarded-For` y el límite de tasa usa la IP de la conexión |
| `OTEL_SDK_DISABLED` | todos | `true` (apagado) o `false` |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` (obligatoria la primera si `OTEL_SDK_DISABLED=false`) | todos | no van en `.env.example`: solo en el `.env` de la máquina |
| `OTEL_SERVICE_NAME` | todos | `identity`, `trips`, `location` (lo fija el compose; si falta se deduce de la carpeta del servicio) |
| `E2E_URL`, `E2E_LENTO`, `E2E_CLAVE_PASAJERO`, `E2E_CLAVE_CHOFER`, `E2E_CLAVE_OPERADOR`, `E2E_CLAVE_ADMIN` (todas opcionales) | pruebas e2e (`e2e/datos.js`) | `http://localhost:8088`, `400` (solo con `e2e:ver`), y las contraseñas de prueba del README. No van en `.env.example`: no son de los servicios |
| `PERFIL` (`demo`, `carga`, `estres`), `DESTINO` (`desarrollo`, `produccion`), `URL_PRODUCCION`, `URL_IDENTITY`, `URL_TRIPS`, `URL_LOCATION` (todas opcionales) | pruebas de carga K6 (`k6/config.js`) | `demo`, `desarrollo`, `http://localhost:8088` y los puertos 3001, 3002 y 3003. No van en `.env.example`: no son de los servicios |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | compose | `rumbo` |
| `IDENTITY_PORT`, `IDENTITY_DATABASE_URL` | identity | `3001` |
| `JWT_EXPIRA_MIN`, `ARGON2_MEMORIA_KIB` (mín. 19456), `ARGON2_TIEMPO` (mín. 2), `LOGIN_LIMITE`, `LOGIN_VENTANA_S` (también limitan el registro) | identity | `60`, `19456`, `2`, `5`, `60` |
| `TRIPS_PORT`, `TRIPS_DATABASE_URL`, `UBICACIONES_URL` | trips | `3002` |
| `OFERTA_TTL_S`, `OLEADA_TAMANO`, `CANDIDATOS_MAX`, `RADIO_BUSQUEDA_M` | trips | `20`, `3`, `15`, `5000` |
| `PROGRAMADO_ANTELACION_MIN`, `PROGRAMADO_MIN_ANTICIPACION_MIN`, `PROGRAMADO_INICIO_ANTICIPACION_MIN`, `VENTANA_MARGEN_MIN` | trips | `30`, `60`, `15`, `10` |
| `WORKER_INTERVALO_MS`, `SEGUIMIENTO_INTERVALO_S`, `UBICACIONES_TIMEOUT_MS` | trips | `1000`, `3`, `1500` |
| `COBRO_DEMORA_MS` | trips | `0` |
| `BLOQUEO_VIAJES` | trips | `on` |
| `REDIS_URL` (opcional), `CACHE_TTL_S` | trips | `redis://localhost:6379`, `60` |
| `LOCATION_PORT`, `LOCATION_DATABASE_URL` | location | `3003` |
| `UBICACIONES_MODO` | location | `ingenuo` u `optimizado` (`memoria` solo en tests) |
| `UBICACION_TTL_S`, `GRILLA_CELDA_M`, `HISTORIAL_FLUSH_MS`, `HISTORIAL_MIN_INTERVALO_S`, `HISTORIAL_RETENCION_DIAS` | location | `15`, `1000`, `1000`, `5`, `7` |
| `*_TEST_DATABASE_URL` | tests | bases `*_test`; `SHARED_TEST_DATABASE_URL` (`shared_test`) es la de los tests de `packages/shared` |

Los parámetros de tarifa (base, por km, por minuto, mínima, distancia máxima) y las zonas de operación **no** son variables de entorno: los configura el administrador y viven en `parametros_tarifa` y `zonas`.

`COBRO_DEMORA_MS` es la demora del cobro simulado, hecha con un temporizador asíncrono. Vale `0` salvo en la demostración del apagado ordenado: con `5000`, `POST /viajes/:id/finalizar` es el pedido lento durante el cual se detiene el servicio.

Para demostrar viajes programados en minutos, la demo usa `PROGRAMADO_ANTELACION_MIN=2` y `PROGRAMADO_MIN_ANTICIPACION_MIN=4` (la validación exige `MIN_ANTICIPACION > ANTELACION`).

## 9. Ciclo de vida, errores y observabilidad

- **`/health`**: responde 200 si el proceso corre. **`/ready`**: 200 solo si la base responde y todas las migraciones están aplicadas; si no, 503. Durante el apagado `/ready` pasa a 503 primero.
- **Apagado**: `detener()` (1) marca no-ready, (2) `server.close()`, (3) cierra streams SSE, (4) espera los pedidos en curso, (5) detiene workers y vacía buffers, (6) `pool.end()`, (7) sale. Si supera `SHUTDOWN_TIMEOUT_MS` sale igual y lo registra. La señal `SIGTERM` solo invoca `detener()`, para poder testearlo sin señales (en Windows `SIGTERM` no se comporta igual). La demostración de la señal real se hace con `docker compose stop trips` mientras corre un `finalizar` con `COBRO_DEMORA_MS=5000`: el log muestra el pedido terminado antes de la línea de salida. Los pasos 5 y 6 son propios de cada servicio y los hace la función `alCerrar` que arma `composicion.js`. Durante el apagado, cada conexión que queda ociosa se cierra en el momento, para no esperar el keep-alive de las ya atendidas.
- **Errores fuera de un pedido**: los ciclos de los workers y los temporizadores capturan y registran sus errores y siguen con el ciclo siguiente. `unhandledRejection` y `uncaughtException` se registran con nivel `error` y llaman a `detener()` con código de salida 1; compose reinicia el contenedor.
- **Errores**: un único middleware al final. El dominio lanza `ErrorDeDominio` con `codigo`; la capa web tiene un mapa `codigo → HTTP`. Los errores de validación zod salen como 400 con `detalles`. Todo lo demás es 500 genérico. Nunca se devuelve stack ni mensaje de la base.
- **Formato de error**: `{ "error": { "codigo", "mensaje", "idCorrelacion", "detalles?" } }`.
- **Logs**: una línea JSON por evento con `tiempo`, `nivel`, `mensaje`, `idPedido`, `usuarioId?` y campos propios. El `idPedido` se crea en un middleware y vive en `AsyncLocalStorage`; el logger lo lee solo. `autenticar` agrega el `usuarioId` al mismo contexto. En las rutas internas, el `X-Request-Id` que manda el servicio que llama queda como `idPedidoOrigen`, así una búsqueda por ese id encuentra el pedido en los dos servicios. Cada pedido deja una línea `Pedido terminado` con método, ruta, estado y duración. Nunca se loguean contraseñas ni tokens: el logger oculta cualquier campo cuyo nombre contenga `password`, `token`, `authorization`, `cookie`, `secret`, `internal-key` o `claveinterna`, con cualquier mayúscula. El logger es `pino` con esos mismos campos y agrega `servicio`, `trace_id` y `span_id`.
- **Métricas**: `GET /metricas` (con `X-Internal-Key`) devuelve lag del event loop (`monitorEventLoopDelay`: p50, p99, max en ms) y memoria (`rss`, `heapUsed`). Permite medir desde adentro, como exige la cátedra.
- **Observabilidad (OpenTelemetry)**: `packages/shared/src/instrumentacion.js` se carga con `node --import` antes de `servidor.js` (ADR 0012). Con `OTEL_SDK_DISABLED=true` no hace nada. Activo, exporta por OTLP/HTTP a `OTEL_EXPORTER_OTLP_ENDPOINT` (Grafana Cloud). Métricas, todas con la etiqueta `servicio`:

| Métrica | Tipo | Etiquetas | Dónde se mide |
|---|---|---|---|
| `pedidos_http_total` | counter | `metodo`, `ruta` (patrón), `estado` | `crearRegistroDePedidos` |
| `pedidos_http_duracion_ms` | histograma | las mismas | `crearRegistroDePedidos` |
| `errores_http_total` | counter (solo 5xx) | las mismas | `crearRegistroDePedidos` |
| `proceso_memoria_bytes` | gauge cada 15 s | `tipo` (`rss` o `heap`) | `registrarMetricasDelProceso` |
| `proceso_cpu_porcentaje` | gauge cada 15 s | | `registrarMetricasDelProceso` |
| `cache_aciertos_total`, `cache_fallos_total` | counter | `recurso` (`tarifa`, `zonas`) | caché de `trips` |

  Trazas: spans automáticos de HTTP, Express, `pg` y `fetch`; el `traceparent` viaja de `trips` a `location`. Logs: salen por stdout y por OTLP con el mismo `trace_id`. Los gauges de memoria y CPU hacen de latido: la alerta "sin datos" de cada servicio se apoya en ellos. El tablero está en `docs/observabilidad/tablero.json` y la demostración en `demo/observabilidad.md`.
- **Caché (Redis)**: `trips` guarda la tarifa y las zonas en Redis con TTL `CACHE_TTL_S` (ADR 0013). Si Redis no responde se lee de la base y se registra `warn`. El cobro no usa la caché.

## 10. Seguridad (resumen)

- Autenticación con JWT HS256 de vida corta (`JWT_EXPIRA_MIN`); la verificación fija `algorithms: ['HS256']` (rechaza `alg: none`), exige `exp` y valida que `sub` sea uuid y `rol` uno de los cuatro.
- Contraseñas con argon2id, costo declarado en variables (`m=19456 KiB, t=2, p=1`).
- Autorización por recurso: los casos de uso reciben el usuario y comparan contra la relación real (pasajero dueño, chofer asignado u ofertado). Un recurso ajeno responde **404** (no revela existencia); un rol equivocado responde **403**.
- Validación estricta de cuerpo, parámetros, query y encabezados propios (`Idempotency-Key`) con zod; `express.json({ limit: '100kb' })`.
- Rate limit: login, registro, estimación, solicitud de viaje (30 por minuto por pasajero) y envío de ubicaciones (esta última por usuario, no por IP). Respuesta 429 con encabezados `RateLimit-*` y `Retry-After`.
- `helmet`, CORS con lista de orígenes, `X-Internal-Key` comparada con `timingSafeEqual` sobre el sha256 de cada lado (mismo largo siempre, así ni el tiempo ni el largo revelan la clave).
- Fallar cerrado: cuando no responde algo de lo que depende una decisión de seguridad, cobro o acceso, se niega la operación y se registra.

| Lo que no responde | Operación | Qué se hace |
|---|---|---|
| `location` (candidatos) | Solicitar o buscar chofer | No se asigna nada: el viaje pasa a `sin_choferes_disponibles` y se registra |
| `location` (posición) | Seguimiento | `posicion: null`. Nunca se devuelve una posición vencida ni la de otro chofer |
| `location` (recorrido) | Finalizar | Se cobra el precio estimado, que es el que el pasajero confirmó, con `base_tarifa_final = 'estimacion'`, y se registra |
| Pasarela de cobro | Finalizar | No se finaliza: se deshace la transacción, el viaje sigue `en_curso`, responde 503 y se registra. Se reintenta con la misma `Idempotency-Key` |
| Base de datos | Cualquiera | 500 genérico; `/ready` pasa a 503 |

La verificación del JWT y de la clave interna no depende de ningún otro servicio.

## 11. Docker Compose

Un `docker compose up` levanta: `postgres` y `redis` (cada uno con healthcheck), `identity`, `trips`, `location` y `web` (nginx sirviendo `./web`). `docker compose ps` muestra `healthy` en los seis que tienen healthcheck. Los servicios dependen de `postgres` sano y arrancan aunque el esquema todavía no exista: `/ready` devuelve 503 hasta que se ejecuta `npm run setup`. `stop_grace_period: 15s`.

- Cada servicio arranca con `command: ["node", "--import", "@rumbo/shared/instrumentacion.js", "services/<nombre>/src/servidor.js"]` y `OTEL_SERVICE_NAME: <nombre>`. Así `node` es el proceso 1 del contenedor y recibe `SIGTERM` directamente; con `npm` de por medio la señal puede no llegar.
- `restart: unless-stopped` en todos los servicios.
- Healthcheck de `identity`, `trips` y `location` sobre `/health` con el `fetch` de Node (la imagen no trae `curl`); `web` con `wget`, `redis` con `redis-cli ping`. `trips` espera a Redis sano pero funciona sin él. Redis se publica solo en `127.0.0.1:6379`. Memoria y CPU de cada contenedor se ven también con `docker stats`.
- Logs con el driver `json-file`, `max-size: 20m` y `max-file: 10`, para conservar los de la semana de ataque.
- `web` sirve `./web` y monta `docs/mediciones-datos` de solo lectura en `/datos`, que es de donde `mediciones.html` lee los JSON de las corridas (`web/datos/` existe vacío en el repositorio para que Docker tenga el punto de montaje).
- Puertos publicados: 3001, 3002, 3003 y 8080 (Redis, solo en `127.0.0.1:6379`). Postgres se publica solo en `127.0.0.1:5432`: alcanza para correr los tests desde el host y no queda expuesto en la red.
- Los datos de Postgres viven en el volumen `postgres-datos`, así que sobreviven a `docker compose down`. `docker/postgres/init.sql` solo corre cuando el volumen está vacío: si cambia, hay que recrearlo con `docker compose down -v`.
- La imagen corre con el usuario `node`, no como root, y `.dockerignore` deja afuera `.env` y `node_modules`.

### Producción

El `docker-compose.yml` de la raíz es para desarrollo y presentación local. El de producción está en `despliegue/` (ADR 0021, guía en `docs/despliegue.md`): una sola entrada pública (Caddy), Postgres y Redis solo en la red interna, imágenes versionadas por commit en GHCR, secretos en un `.env` del servidor y `PROXIES_CONFIABLES=1` en los tres servicios. `despliegue/actualizar.sh` migra, reemplaza y vuelve atrás si falla; `.github/workflows/cd.yml` publica las imágenes y despliega por SSH.

## 12. Scripts npm (raíz)

| Script | Qué hace |
|---|---|
| `npm run dev:identity` / `dev:trips` / `dev:location` | Arranca un servicio en el host con `--env-file=.env --watch` |
| `npm run start:identity` / `start:trips` / `start:location` | Producción en el host: el mismo `node services/<nombre>/src/servidor.js` que usa compose, con `--env-file=.env` |
| `npm run migrar` | Aplica las migraciones de los tres servicios |
| `npm run seed` | Carga datos de prueba (idempotente) |
| `npm run setup` | `migrar` + `seed` |
| `npm test` | Todos los tests (dominio, integración, seguridad, concurrencia, contratos, arquitectura) |
| `npm run test:concurrencia` | Solo la carpeta `concurrencia` de cada servicio |
| `npm run lint` | ESLint |
| `npm run audit` | `npm audit --audit-level=high` |
| `npm run simular` | Simulador de choferes y pasajeros |
| `npm run demo:preparar` | Deja el sistema listo para la demo (`tools/preparar-demo`): `docker compose down -v`, `up --build --wait`, `npm run setup` y comprobaciones de los seis servicios, `/health` y `/ready`, datos de prueba y valores del `.env`. Pide confirmación antes de borrar; `--sin-borrar` y `--solo-comprobar` no destruyen nada |
| `npm run medir:solicitud` / `medir:carrera` | Mediciones con autocannon |
| `npm run produccion:local` | Stack de producción en la máquina local, con túnel opcional (`tools/produccion-local`) |
| `npm run humo -- --url <direccion>` | Comprobación de humo de un despliegue (`tools/humo`); sale con código 1 si algo falla |

`migrar` y `seed` de la raíz recorren los workspaces con `npm run <script> --workspaces --if-present`: cada servicio declara en su `package.json` los suyos (`node --env-file=../../.env scripts/migrar.js`), así que un servicio sin seed simplemente no lo define, y se puede migrar uno solo con `npm run migrar -w @rumbo/trips`. Si un servicio falla, el script termina con código distinto de 0 y `setup` se corta ahí.

Todos los scripts son Node o npm puro (nada de bash), porque el equipo desarrolla en Windows. Los tests corren con `node --test --test-concurrency=1` porque comparten base. Los tests que usan la base migran solos su base `*_test` antes de empezar (el migrador es idempotente), así que `npm test` no depende de `npm run setup`.

## 13. Límites conocidos (se declaran, no se ocultan)
- `trips` en una sola instancia (SSE y workers en proceso).
- La ventana de un viaje usa la duración estimada (simulada): un viaje real mucho más largo puede pisar al siguiente sin que ninguna restricción lo note (ADR 0006).
- Cada stream SSE de `trips` consulta la posición a `location` por su cuenta cada `SEGUIMIENTO_INTERVALO_S`, y no hay un tope de streams por usuario (ADR 0009).
- `location` en modo `optimizado` pierde, ante un corte abrupto, hasta `HISTORIAL_FLUSH_MS` de historial; el estado vivo se reconstruye porque los choferes reenvían cada 2 s.
- El rol y la habilitación del token pueden estar desactualizados hasta `JWT_EXPIRA_MIN`; la habilitación del chofer se vuelve a verificar en base al aceptar un viaje. Del mismo modo, un usuario desactivado (`activo = false`) ya no inicia sesión, pero conserva el token que tenía hasta que vence: los JWT no se revocan (ADR 0003).
- Los tiempos de viaje son simulados (`CalculadorDeRuta` no usa un servicio de mapas real).
