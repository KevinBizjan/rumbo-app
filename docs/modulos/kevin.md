# Módulos de Kevin — Plataforma, identidad y seguridad

Secuencia: **K1 → K2 → K3 → K4**. Cada módulo se le pasa completo a Claude CLI (ver `docs/planificacion.md` sección 6). Antes de cada uno: `CLAUDE.md`, `docs/arquitectura.md`, `docs/modelo.md`, `docs/api.md`.

---

## K1 — Fundación del monorepo y paquete `shared` (semanas 1–2)

**Objetivo.** Dejar el repositorio arrancable y toda la infraestructura común lista para que Diego y Sebas construyan sus servicios sin reinventarla.

**Depende de:** nada. **Bloquea a:** todos (por eso el esqueleto sale el día 1–2).

### Semana 1 — Esqueleto y base de `shared`
1. Raíz: `package.json` (workspaces `packages/*`, `services/*`, `tools/*`; `engines.node >=22`; scripts de `docs/arquitectura.md` sección 12), `package-lock.json`, `.gitignore` (`.env`, `node_modules`, `logs/`), `.env.example` completo (todas las variables de `docs/arquitectura.md` sección 8), `eslint.config.js` con `no-restricted-imports` para `services/*/src/dominio/**`.
2. `Dockerfile` (`node:22-slim`, `npm ci --omit=dev`), `docker-compose.yml` según `docs/arquitectura.md` sección 11 (postgres con healthcheck y publicado solo en `127.0.0.1`, identity, trips, location, web con nginx, `command` con `node` directo, `stop_grace_period: 15s`, `restart: unless-stopped`, rotación de logs), `docker/postgres/init.sql` (bases `identity_db`, `trips_db`, `location_db` y sus `*_test`).
3. Esqueleto de `services/identity`, `services/trips`, `services/location` (con su `package.json`, `src/config.js`, `src/composicion.js`, `src/servidor.js` mínimos que arrancan y responden `/health`) y de `web/` (una `index.html` de prueba).
4. `packages/shared`:
   - `config`: `cargarConfig(esquemaZod, env)`; ante error imprime el nombre exacto de cada variable inválida o faltante y termina con código 1.
   - `contexto`: `AsyncLocalStorage` con `{ idPedido, usuarioId }` y middleware que crea el `idPedido` (UUID generado en el servidor).
   - `logger`: JSON por línea (`tiempo`, `nivel`, `mensaje`, `idPedido`, campos); lee el contexto solo; redacta `password`, `token`, `authorization`.
   - `errores`: `crearManejadorDeErrores({ mapa })`: un único middleware final, detecta `error.esDeDominio`, arma el formato de error único con `idCorrelacion`, 500 genérico para lo demás, sin stack ni texto de la base; manejo de JSON inválido (400), cuerpo grande (413), ruta inexistente (404).
   - `salud`: `/health` y `/ready` (base + migraciones aplicadas + bandera de apagado).
   - `servidor`: `crearServidor({ app, puerto, alCerrar, timeoutMs })` → `{ iniciar, detener }`; `detener()` sigue los siete pasos de `docs/arquitectura.md` sección 9, incluye registro de streams abiertos para cerrarlos; `SIGTERM` y `SIGINT` solo llaman a `detener()`; `unhandledRejection` y `uncaughtException` se registran con nivel `error` y llaman a `detener()` con código de salida 1.
   - `db`: fábrica del pool `pg` y **migrador** (`migrar(pool, carpeta)` aplica `NNN_*.sql` en orden dentro de una transacción y registra en `schema_migrations`; `migracionesPendientes(pool, carpeta)`). Ayuda para tests `prepararBaseDeTest(url, carpeta)`: migra la base `*_test` y devuelve el pool, para que `npm test` no dependa de `npm run setup`.
5. Scripts raíz `migrar`, `seed`, `setup` (recorren los tres servicios).

### Semana 2 — Resto de `shared`
6. `seguridad`: `aplicarSeguridadBase(app, { origenes })` (helmet, CORS por lista, `express.json({ limit: '100kb' })`); `validar({ body, params, query, headers })` con zod que exige esquemas `.strict()` para cuerpo, ruta y query, y responde `VALIDACION_FALLIDA`. `headers` valida solo los encabezados propios que se declaren (`Idempotency-Key`: 8 a 128 caracteres entre letras, dígitos, `-` y `_`).
7. `limite-de-tasa`: fábrica sobre `express-rate-limit` con encabezados estándar, respuesta 429 con el formato de error único y `keyGenerator` configurable (IP o usuario).
8. `auth`: `autenticar({ secreto })` (verifica firma HS256 con `algorithms: ['HS256']`, expiración, y llena `req.usuario = { id, rol }` y el contexto), `requerirRol(...roles)`, `requerirClaveInterna(clave)` con `timingSafeEqual`.
9. `idempotencia`: middleware `exigirIdempotencia({ store, operacion })` con el algoritmo de `docs/modelo.md` sección 6; `store` pg y en memoria; purga de claves > 24 h.
10. `metricas`: `monitorEventLoopDelay` + `GET /metricas` (con clave interna).
11. `cliente-interno`: `fetch` con timeout, `X-Internal-Key` y `X-Request-Id` propagado desde el contexto.
12. `tests/arquitectura.test.js` reutilizable: recorre `src/dominio/**` y falla si hay un import fuera de lo permitido.
13. Contratos JSDoc de los puertos de `identity` en `services/identity/src/dominio/puertos/` (`RepositorioUsuarios`, `HasherDePassword`, `EmisorDeTokens`, `Reloj`), adelantados de K2 para que el Control 1 muestre los puertos de los tres servicios.

**Tests obligatorios (en `packages/shared/tests/`):** variable faltante → mensaje exacto y salida ≠ 0; `idPedido` se conserva a través de `await` y de timers, y dos pedidos concurrentes no se pisan; el error devuelto al cliente no contiene stack ni texto de la base y el log con el mismo `idPedido` sí tiene el detalle; `detener()` deja terminar un pedido lento antes de cerrar y cierra un stream abierto; el migrador es idempotente; JWT con `alg: none`, vencido y con otra firma se rechaza; idempotencia (misma clave dos veces → un solo efecto; misma clave con otro cuerpo → 422; clave simultánea → 409; clave con formato inválido → 400; clave sin usuario usa el uuid nulo); rate limit devuelve 429 con `Retry-After`; una promesa rechazada sin capturar se registra y dispara `detener()`.

**Criterios de aceptación.**
- [ ] Desde un clon limpio: `.env.example → .env`, `docker compose up -d --build`, `npm ci`, `npm run setup`, `npm test` funcionan y `/health` de los tres servicios responde.
- [ ] `/ready` da 503 antes de `setup` y 200 después.
- [ ] `npm run lint` pasa y falla si un archivo de `dominio` importa Express o `pg`.
- [ ] ADR 0001 (módulos), 0002 (persistencia), 0004 (microservicios), 0010 (idempotencia) escritos.
- [ ] Repo privado con la cátedra como colaboradora (Control 1).

---

## K2 — Servicio `identity` (semanas 3–4)

**Objetivo.** Registro, login y emisión de JWT, con las defensas de autenticación que exige la cátedra.

**Depende de:** K1. **Bloquea a:** K3.

**Alcance.** Endpoints de `docs/api.md` sección 3. Estructura hexagonal de `docs/arquitectura.md` sección 4.

**Entregables (`services/identity/`).**
- `dominio/`: `usuario.js`, `politica-password.js` (mínimo 10 caracteres, máximo 128), `errores.js`, casos de uso `registrar-usuario`, `iniciar-sesion`, `obtener-usuario`, y los puertos `RepositorioUsuarios`, `HasherDePassword`, `EmisorDeTokens`, `Reloj`.
- `infra/memoria/`: repositorio en memoria, hasher plano, emisor fijo, reloj fijo.
- `infra/externos/`: `hasher-argon2` (argon2id, costo por variables `ARGON2_*`), `emisor-jwt` (`jose`, HS256, `JWT_EXPIRA_MIN`).
- `infra/db/`: `repositorio-usuarios-pg`, migración `001_usuarios.sql` y la de `idempotencia`.
- `infra/http/`: rutas, esquemas zod estrictos, mapa de errores.
- `config.js`, `composicion.js`, `servidor.js`, `scripts/seed.js` (usuarios de `docs/modelo.md` sección 7, con ids fijos; idempotente).

**Reglas de negocio y seguridad.**
- Email normalizado a minúsculas, único. El registro **no** puede crear operadores ni administradores (el `rol` del cuerpo solo acepta `pasajero` y `chofer`).
- Login: el mismo error y el mismo tiempo aproximado para email inexistente y contraseña errónea (verificar contra un hash ficticio cuando el usuario no existe). Rate limit por IP y por email.
- El hash nunca sale en una respuesta ni en un log.
- Usuario `activo = false` no inicia sesión.

**Tests obligatorios.** Dominio: política de contraseña, registro, login (con adaptadores en memoria). Integración: registro y login contra la base real, email duplicado → 409. Seguridad: inyección SQL en `email` de login y registro, `__proto__` y `constructor.prototype` en el cuerpo (rechazado y sin contaminación), campo extra → 400, escalada `rol: "administrador"` en el registro → 400, token `alg: none`, vencido y firmado con otra clave → 401, 429 al superar el límite de login, el hash generado es `$argon2id$v=19$` con `m=19456`, `t=2` y `p=1` (el test compara los parámetros y no el texto, porque argon2 0.45 los escribe en el orden `m,p,t`). Contrato del repositorio (memoria y pg).

**Criterios de aceptación.**
- [ ] Los usuarios de prueba pueden iniciar sesión tras `npm run setup`.
- [ ] Ningún archivo de `dominio/` importa `argon2`, `jose`, `pg` ni Express.
- [ ] Cambiar `hasher-argon2` por `hasher-plano` requiere tocar solo `composicion.js`.
- [ ] ADR 0003 (autenticación y autorización por recurso) escrito en la semana 4.

---

## K3 — Autorización, roles y tiempo real en `trips` (semanas 5–7)

**Objetivo.** Que cada recurso de `trips` solo lo vea quien corresponde, y que pasajero y chofer sigan el viaje en vivo.

**Depende de:** D1 (endpoints base de `trips`, semana 3), S1 (cliente de ubicaciones), K2. Trabaja sobre el servicio de Diego: coordinar para no pisarse (Kevin agrega `dominio/autorizacion.js`, casos de uso y rutas nuevas; Diego mantiene los casos de uso de viajes).

**Entregables.**
1. **Autorización por recurso** en `dominio/autorizacion.js`: `puedeVerViaje`, `puedeCancelar`, `puedeSeguir`, etc. Los casos de uso reciben `{ id, rol }` y las llaman; un recurso ajeno lanza `NoEncontrado` (404). Revisar y corregir los endpoints que D1 dejó con verificación básica.
2. **Roles**: `requerirRol` en todas las rutas según la matriz de `docs/api.md` 4.4.
3. **Endpoints de administración y consulta**: `PATCH /choferes/:id/habilitacion`, `GET /choferes`, `GET/PUT /admin/tarifa` (validación de enteros), `GET /admin/zonas` y `PUT /admin/zonas/:id` (casos de uso `listar-zonas` y `guardar-zona` sobre el puerto `RepositorioZonas` de D1), `GET /operador/viajes`, `GET /viajes` (historial con paginación por cursor, solo lo propio).
4. **Seguimiento**: `GET /viajes/:id/seguimiento` (dueño y chofer asignado, solo con viaje activo) usando el puerto `ClienteDeUbicaciones.obtenerPosicion`.
5. **SSE**: `GET /viajes/:id/eventos` con el contrato de `docs/api.md` 4.5. Puerto `PublicadorDeEventos` (adaptador `eventos-emitter` y `eventos-memoria`); los casos de uso publican en cada transición. Latido de 15 s, snapshot inicial siempre, cierre en estado terminal y al apagar (registrar la respuesta en el registro de streams de `shared`).

**Tests obligatorios.**
- `tests/seguridad/acceso-ajeno.test.js`: para **cada endpoint con `:id`**, pasajero B, chofer no asignado y chofer solo ofertado piden el recurso de otro → 404 (y los roles no permitidos → 403). Tabla de casos, una fila por endpoint.
- Test de la matriz rol × endpoint (todas las combinaciones esperan 200/2xx o 403).
- Seguimiento: un pasajero ajeno no obtiene la posición del chofer; un chofer no asignado no obtiene datos del pasajero; tras finalizar el viaje el seguimiento responde 404.
- SSE: llega el snapshot inicial; una segunda conexión (simula reconexión) vuelve a recibir el estado actual; una transición se recibe en el stream; el stream se cierra en estado terminal y en `detener()`.
- Historial: solo devuelve viajes propios; paginación estable.
- Zonas: solo el administrador las lista y las guarda (403 para el resto); `radioM` 0, coordenadas fuera de rango o campo extra → 400; después de desactivar la única zona, estimar responde `FUERA_DE_ZONA`.

**Criterios de aceptación.**
- [x] Ninguna consulta de viaje ajeno devuelve datos; ninguna revela existencia (404 y no 403).
- [x] El front puede seguir un viaje leyendo el stream con `fetch`.
- [x] ADR 0009 (SSE vs WebSocket) escrito en la semana 6.
- [x] Control 2 (semana 5): autenticación y autorización por recurso demostrables.

---

## K4 — Endurecimiento transversal y demos de bloques (semanas 8–9)

**Objetivo.** Recorrer el bloque 5 de la cátedra punto por punto en los tres servicios, cerrar lo que falte y dejar escritas las demostraciones de los bloques 3 y 4. El despliegue del entorno de ataque es C1 (`docs/modulos/cierre.md`). Suma lo que pidió el otro profesor: observabilidad con OpenTelemetry, Redis y la demostración de un servicio caído (`docs/requisitos.md` 2.5). Si K3 termina antes, los puntos 7 y 8 se pueden empezar en la semana 7.

**Depende de:** K1–K3, D2, S1.

**Entregables.**
1. **Tests de seguridad transversales** (`tests/seguridad/` de cada servicio):
   - Prototype pollution: `__proto__` y `constructor.prototype` en cada `POST/PUT/PATCH` (raíz y anidado) → 400 y `Object.prototype` intacto. Sin lista negra: lo cubre `.strict()`.
   - Inyección SQL en cada campo de texto o query (`' OR 1=1 --`, `'; DROP TABLE …`) → sin efecto.
   - Rate limit en login, registro, estimación, solicitud y ubicaciones → 429 con encabezados.
   - Cabeceras de `helmet` presentes; CORS rechaza un origen no listado; cuerpo de 200 kb → 413; JSON inválido → 400 sin detalle interno.
   - Errores: ninguna respuesta de error contiene `stack`, rutas de archivos ni texto de PostgreSQL.
   - `/interno/*` y `/metricas` sin clave → 401.
2. **Auditoría de logs:** verificar que no se loguean contraseñas, tokens ni la clave interna (test que dispara login, registro y un error y revisa la salida).
3. **Dependencias:** `npm run audit` sin altas ni críticas; si queda alguna, justificarla por escrito en el README.
4. **Demos de los bloques 3 y 4** documentadas en `demo/`, con los comandos exactos:
   - Variable faltante: borrar una variable del `.env`, arrancar un servicio y ver el mensaje con su nombre y el código de salida.
   - Apagado ordenado: con `COBRO_DEMORA_MS=5000`, lanzar `POST /viajes/:id/finalizar` y ejecutar `docker compose stop trips` mientras corre; el log muestra el pedido terminado antes de la línea de salida.
   - Error con correlación: `docker compose stop postgres`, pedir `GET /viajes` y ver el 500 genérico con `idCorrelacion`; buscar ese id en `docker compose logs trips` y ver la línea JSON con el detalle que el cliente no recibió.
5. **Preparación del entorno de ataque (semana 9):** `docs/api.md` completo y verificado endpoint por endpoint contra el código, `docs/entorno-ataque.md` con los usuarios de prueba de cada rol, README con las credenciales. El despliegue, el congelamiento y la entrega al grupo 1 son C1.
6. Revisar que `docs/ataque.md` tenga la estructura lista: la parte A se completa durante el ataque y la parte B en la semana 12 (C3).
7. **Observabilidad con OpenTelemetry** (`packages/shared/src/observabilidad.js`, usado por los tres servicios). Métricas, trazas y logs quedan vinculados por `servicio`, tiempo y `trace_id`.
   - **Arranque:** SDK de OpenTelemetry para Node con exportadores OTLP/HTTP, cargado con `--import` antes del código del servicio (con ESM, si no, no engancha Express ni `pg`; verificarlo en el primer commit). Variables `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` y `OTEL_SDK_DISABLED`. `.env.example` lleva `OTEL_SDK_DISABLED=true` y ninguna credencial: el clon limpio, `npm test` y el CI no dependen de Grafana ni de internet. El token real va solo en el `.env` de la máquina.
   - **Métricas** (dentro de `crearRegistroDePedidos`, que ya mide la duración): `pedidos_http_total` (counter), `pedidos_http_duracion_ms` (histogram) y `errores_http_total` (counter de respuestas 5xx), con las etiquetas `servicio`, `metodo`, `ruta` (el patrón, no el id) y `estado`. Más memoria y CPU del proceso como gauges cada 15 s, que además hacen de latido: si dejan de llegar, el servicio está caído.
   - **Trazas:** spans automáticos de HTTP, Express, `pg` y `fetch`. La traza de `POST /viajes` tiene que mostrar `trips → location` con el tiempo de cada tramo.
   - **Logs:** `crearLogger` pasa a usar `pino` con la misma interfaz, los mismos campos (`tiempo`, `nivel`, `mensaje`, `idPedido`) y la misma redacción de `password`, `token` y `authorization`; agrega `servicio`, `trace_id` y `span_id`. Niveles: `debug` detalle, `info` evento de negocio, `warn` rechazo esperable o dependencia caída, `error` falla no prevista. Siguen saliendo por stdout (`docker compose logs`) y además llegan a Grafana.
   - **Grafana Cloud (plan gratuito):** tablero "Rumbo" exportado en `docs/observabilidad/tablero.json` con, por servicio: pedidos por segundo, p95 y p99, tasa de errores (5xx sobre total), memoria y CPU, servicios activos y los logs `warn` y `error`. Una alerta de "sin datos" por servicio.
   - **Tests** (`packages/shared/tests/`): el logger con `pino` conserva el formato y la redacción (los tests actuales siguen pasando); el middleware suma al counter y al histogram (lector de métricas en memoria).
   - ADR 0012.
8. **Healthcheck en compose:** cada servicio con `healthcheck` sobre `/health` (la imagen no trae `curl`: `node -e "fetch(...)"`), para que `docker compose ps` muestre quién está sano o caído. Memoria y CPU de cada contenedor se ven también con `docker stats`.
9. **Redis (para mostrar):** servicio `redis:7-alpine` en compose con healthcheck, publicado solo en `127.0.0.1`, y `REDIS_URL` en `.env.example`. Se usa como caché de la tarifa y las zonas de `trips`, que se leen en cada estimación y cambian solo cuando el administrador las edita. Es un adaptador nuevo de los puertos `RepositorioParametros` y `RepositorioZonas` que envuelve al de pg (`services/trips/src/infra/redis/`), con TTL `CACHE_TTL_S`, borrado al guardar y contadores `cache_aciertos_total` y `cache_fallos_total`. Se elige en `composicion.js`. Si Redis no responde se lee de la base y se registra `warn`: es una caché, no decide seguridad ni cobro. Toca solo un archivo nuevo y `composicion.js` de `trips`: coordinar con Diego. Test de integración: la segunda lectura no toca la base y guardar invalida. ADR 0013.
10. **Demo de un servicio caído** (`demo/observabilidad.md`, comandos exactos y tres capturas "antes", "durante" y "después" en `docs/observabilidad/`):
    1. Con carga suave (`npm run simular`), mostrar el tablero sano.
    2. `docker compose stop location`.
    3. Detectarlo en menos de un minuto: "servicios activos" de `location` cae a 0 y salta la alerta; en `trips` aparecen logs `warn` de `location` sin respuesta; la traza de una solicitud muestra el span `trips → location` con error y el timeout `UBICACIONES_TIMEOUT_MS`; `docker compose ps` lo muestra detenido. Del log se llega a la traza por el mismo `trace_id`.
    4. Solucionarlo: `docker compose start location`. (Con `docker kill` en vez de `stop`, Docker lo levanta solo por `restart: unless-stopped`.)
    5. Ver el cambio: el servicio vuelve a figurar activo, los errores bajan y la traza vuelve a mostrar el tiempo de cada tramo.
    El tablero tiene que mostrar a los tres servicios: apagar cualquiera (`identity`, `trips` o `location`) se tiene que ver igual. La página `web/observabilidad.html` (Sebas, S3) repite este guion en el navegador: `docs/front-demo.md` sección 5.
11. **Apoyo al front de la presentación** (`docs/front-demo.md` sección 7): `exposedHeaders` en el CORS de `shared` para `X-Request-Id`, `RateLimit-*` y `Retry-After` (con su test y `docs/api.md` 6), y el volumen de `docs/mediciones-datos` en el compose para que `web/` lo lea.

**Criterios de aceptación.**
- [x] Cada punto del bloque 5 de `docs/requisitos.md` tiene un test que lo demuestra.
- [x] `npm audit` limpio o justificado.
- [x] Un pasajero no puede aceptar viajes, un chofer no puede cancelar el viaje de otro, nadie escala rol.
- [ ] Las tres demos del punto 4 se reproducen copiando los comandos de `demo/`.
- [x] Con Grafana Cloud configurado, el tablero muestra los tres servicios con sus métricas y una traza `trips → location`; sin credenciales el sistema arranca igual.
- [x] Un log de `trips` se encuentra por su `trace_id` en la traza correspondiente.
- [x] `docker compose ps` muestra `healthy` en los tres servicios, Postgres y Redis.
- [x] La demo del punto 10 se reproduce copiando los comandos, con sus tres capturas.
- [x] `docs/arquitectura.md` (secciones 8, 9 y 11) actualizado con las variables, las métricas y los servicios nuevos; ADR 0012 y 0013 escritos.
- [x] El navegador puede leer `X-Request-Id` y `Retry-After` de una respuesta de otro origen.
- [ ] Control 3: seguridad demostrable.

---

## Después de la semana 9

Semanas 10 a 13: módulo de cierre, `docs/modulos/cierre.md`. Kevin tiene a su cargo la máquina y la exposición del entorno, el tag `congelado`, la entrega de `docs/entorno-ataque.md` y `docs/api.md` al grupo 1, la coordinación de la bitácora, los hallazgos de seguridad y el tag `entrega-final`. En la defensa debe poder explicar la idempotencia, el apagado ordenado, `AsyncLocalStorage`, la autorización por recurso y cómo se sigue un pedido entre servicios con el `trace_id`.
