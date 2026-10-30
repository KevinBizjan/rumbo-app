# 3. Qué se hizo en cada módulo

El trabajo se dividió en tres ramas, una por integrante, cada una con módulos secuenciales. Cada módulo es una rama que entra a `dev` por pull request revisado por otro integrante (los de Kevin los revisa Diego, los de Diego Sebas, los de Sebas Kevin). Los criterios de aceptación de cada uno están en `docs/modulos/<nombre>.md` y ya están tildados salvo lo que se indica en el estado al final.

| Rama | Módulos | Resumen |
|---|---|---|
| **Kevin** | K1, K2, K3, K4 | Cimientos (`shared`), `identity`, autorización y tiempo real, endurecimiento y observabilidad |
| **Diego** | D1, D2, D3 | Dominio de `trips`, ofertas y la carrera principal, viajes programados (variante B) |
| **Sebas** | S1, S2, S3 | `location`, la tarea pesada y su medición, front y demo |

Para cada módulo: **qué se hizo**, **dónde mirar**, **qué decisión lo sostiene** y **qué tenés que poder explicar**. Los tres estudiamos los nueve.

---

## K1: fundación del monorepo y paquete `shared` (Kevin)

**Qué se hizo.** El monorepo con npm workspaces (`packages/*`, `services/*`, `tools/*`) y el paquete `packages/shared` con la infraestructura que usan los tres servicios. Docker Compose, el CI de GitHub Actions, ESLint con la regla que protege el dominio, el migrador y los scripts.

**`packages/shared/src/` (qué es cada archivo):**

| Archivo | Para qué |
|---|---|
| `config.js` | Valida las variables de entorno con zod; si falta una, imprime su nombre y sale con código 1 |
| `contexto.js` | `AsyncLocalStorage` con el `idPedido`; middleware `contextoDePedido` que lo crea y lo devuelve en `X-Request-Id` |
| `logger.js` | Logger JSON (con `pino`) que oculta datos sensibles y agrega `idPedido`, `servicio`, `trace_id`; y `crearRegistroDePedidos` |
| `errores.js` | El middleware de errores único: 4xx del dominio, 400 de validación, 500 genérico con `idCorrelacion` |
| `seguridad.js` | `helmet`, CORS con lista de orígenes, límite de 100 kb y `validar()` con esquemas zod **estrictos** |
| `limite-de-tasa.js` | Rate limit con encabezados `RateLimit-*` y `Retry-After` |
| `auth.js` | `autenticar` (JWT), `requerirRol`, `requerirClaveInterna` (comparación en tiempo constante) |
| `idempotencia.js` + `-pg.js` + `-memoria.js` | Middleware `exigirIdempotencia` y su almacén (tabla `idempotencia`) |
| `servidor.js` | Arranque y **apagado ordenado** (`detener()`) |
| `salud.js` | `/health` (el proceso corre) y `/ready` (base y migraciones) |
| `db.js` | Pool de `pg`, migrador y `prepararBaseDeTest` |
| `metricas.js` | `/metricas` con el lag del event loop y la memoria |
| `cliente-interno.js` | Cliente HTTP entre servicios con timeout, clave interna y propagación del `X-Request-Id` |
| `arquitectura.js` | Recorre `dominio/` y busca imports prohibidos: es lo que usa `tests/arquitectura.test.js` |

**Decisiones:** ADR 0001 (ESM en todo), 0002 (Postgres con SQL directo y una base por servicio), 0004 (tres servicios y un paquete compartido), 0010 (idempotencia con tabla de claves).

**Tenés que poder explicar:**
- Por qué `"type": "module"` en cada `package.json` y no solo el raíz (Node decide el formato por el `package.json` más cercano).
- Cómo falla el arranque con una variable faltante (`demo/observabilidad.md` sección 1).
- El algoritmo de idempotencia: sin `Idempotency-Key` el pedido es `400 CLAVE_IDEMPOTENCIA_REQUERIDA`; se **reserva** la clave (`PRIMARY KEY (usuario_id, clave)`) y se calcula la **huella** del pedido (método, URL y cuerpo). Si la clave se repite con la misma huella, se devuelve **la respuesta guardada** sin volver a ejecutar; con otra huella, `422 IDEMPOTENCIA_CLAVE_REUTILIZADA`; si el primero todavía corre, `409 IDEMPOTENCIA_EN_PROCESO`. La respuesta se guarda **antes** de enviarla (si el cliente pierde la conexión y reintenta, la encuentra) y si el pedido falla con 5xx la clave se libera para poder reintentar.
- Cómo `shared` no rompe la hexagonal: solo lo importa `infra/`, nunca el dominio.

---

## K2: servicio `identity` (Kevin)

**Qué se hizo.** Registro, login y `GET /auth/yo`. Contraseñas con **argon2id**, JWT **HS256** con `jose`, rate limit por IP y por email, idempotencia en el registro.

**Dónde mirar** (`services/identity/src/`):
- `dominio/`: `usuario.js`, `politica-password.js` (10 a 128 caracteres), casos de uso `registrar-usuario.js`, `iniciar-sesion.js`, `obtener-usuario.js` y los puertos (`RepositorioUsuarios`, `HasherDePassword`, `EmisorDeTokens`, `Reloj`).
- `infra/externos/`: `hasher-argon2.js`, `emisor-jwt.js`. `infra/memoria/`: `hasher-plano.js`, repositorio en memoria. `infra/db/`: `repositorio-usuarios-pg.js` y las migraciones.
- `composicion.js` (línea 18: el único lugar donde se elige el hasher) y `scripts/seed.js`.

**Detalles de seguridad para la oral:**
- El registro **no** crea operadores ni administradores: el esquema solo acepta `pasajero` y `chofer`.
- Login con el **mismo error y tiempo aproximado** para email inexistente y contraseña errónea (se verifica contra un hash ficticio): no se puede enumerar usuarios.
- El hash nunca sale en una respuesta ni en un log. Un usuario con `activo = false` no entra.
- El token lleva `sub`, `rol`, `iat`, `exp`; al verificar se fija `algorithms: ['HS256']` (rechaza `alg: none`).

**Decisión:** ADR 0003 (JWT HS256 frente a sesiones con cookie o RS256; autorización por recurso en los casos de uso).

**Tenés que poder explicar:** por qué los otros servicios no llaman a `identity` en cada pedido (confían en la firma y la expiración; el rol cambia efectivamente al vencer el token) y por qué el cambio a `hasher-plano` toca solo `composicion.js`.

---

## K3: autorización por recurso, roles y tiempo real en `trips` (Kevin)

**Qué se hizo.** La seguridad por recurso, el panel de administración, el seguimiento y el SSE. (PR #12.)

- **Autorización por recurso** (`services/trips/src/dominio/autorizacion.js`): `puedeVerViaje`, `puedeCancelar`, `puedeOperarComoChofer`, `puedeVerEventos`, `puedeSeguir`. Los casos de uso reciben `{ id, rol }` y las llaman; un recurso ajeno lanza `NoEncontrado` → **404** (no revela que existe). Un rol no permitido → **403** (`requerirRol`).
- **Administración:** `PATCH /choferes/:id/habilitacion`, `GET /choferes`, `GET/PUT /admin/tarifa`, `GET /admin/zonas`, `PUT /admin/zonas/:id`, `GET /operador/viajes`.
- **Seguimiento:** `GET /viajes/:id/seguimiento` (dueño y chofer asignado, solo con viaje activo).
- **SSE:** `GET /viajes/:id/eventos` (puerto `PublicadorDeEventos`, adaptadores `eventos-emitter` y `eventos-memoria`). Al conectar manda un **snapshot**; hay latido; el stream se cierra en estado terminal y al apagar.
- Historial paginado (`listar-mis-viajes`, `cursor.js`).

**Decisión:** ADR 0009 (SSE frente a WebSocket y polling: la autorización se resuelve **antes** de abrir el stream; un viaje ajeno nunca abre conexión).

**Tests clave:** `tests/seguridad/matriz-de-roles.test.js` (todas las combinaciones rol × endpoint) y `acceso-ajeno.test.js` (cada endpoint con `:id` pedido por un ajeno responde 404).

**Tenés que poder explicar:** por qué 404 y no 403 ante un recurso ajeno; qué pasa si el pasajero B pide el viaje del pasajero A; por qué el snapshot al reconectar evita quedar desincronizado.

---

## K4: endurecimiento, observabilidad, Redis y demos (Kevin)

**Qué se hizo.** (PR #16.)

1. **Seguridad transversal:** las mismas comprobaciones corren contra los tres servicios (`packages/shared/src/verificaciones-http.js`): cabeceras de `helmet`, CORS, JSON inválido → 400, cuerpo de 200 kb → 413, ruta inexistente → 404, `/metricas` sin clave → 401. Prototype pollution sobre **cada** ruta de `trips` que modifica datos (la lista se compara con las rutas reales). Auditoría de logs: tras login, registro y errores no aparece ninguna contraseña, token, hash ni clave. `docs/api.md` se compara con las rutas reales de cada servicio.
2. **Fallas que se encontraron y corrigieron:** la estimación no tenía rate limit (ahora 60 por minuto por usuario); el CORS no exponía `X-Request-Id`, `RateLimit-*` ni `Retry-After` (el front no podía leerlos); el logger no ocultaba la clave interna, secretos ni cookies.
3. **Observabilidad con OpenTelemetry** (ADR 0012): `packages/shared/src/instrumentacion.js` se carga con `node --import`, registra el hook de `import-in-the-middle` (sin él Express no se instrumenta con ESM) e inicia el SDK (`observabilidad.js`). Métricas (`pedidos_http_total`, `pedidos_http_duracion_ms`, `errores_http_total`, memoria y CPU como latido), trazas de HTTP, Express, `pg` y `fetch` (la de `POST /viajes` muestra `trips → location`), y logs con `trace_id`. Con `OTEL_SDK_DISABLED=true` (el valor por defecto) no hace nada. Tablero en `docs/observabilidad/tablero.json`, tres alertas de "sin datos" en Grafana.
4. **Redis** (ADR 0013): caché de la tarifa y las zonas en `services/trips/src/infra/redis/`, con TTL, invalidación al guardar y degradación a la base si Redis falla. El **cobro nunca** usa la caché.
5. **Compose:** healthcheck en todos los servicios; Redis solo en `127.0.0.1`.
6. **Demos** (`demo/observabilidad.md`): variable faltante, apagado ordenado con un pedido lento, error con correlación y servicio caído, con tres capturas en `docs/observabilidad/`.

**Tenés que poder explicar:** el orden de los logs del apagado ordenado; cómo se sigue un pedido entre servicios con el `trace_id`; qué pasa si Redis o Grafana se caen; por qué el CORS necesita `exposedHeaders`.

---

## D1: dominio y base de `trips` (Diego)

**Qué se hizo.** El corazón de `trips` para un viaje ya asignado: estimar, solicitar, cancelar, avanzar estados y finalizar con cobro simulado.

- **Dominio** (`services/trips/src/dominio/`): `viaje.js`, `estados.js`, `tarifa.js` (`calcularTarifa`, **una sola función** para estimar y cobrar), `zona.js`, `distancia.js` (haversine), `chofer.js`, `oferta.js`, `errores.js`.
- **Puertos** con JSDoc y **adaptadores en memoria** para todos, incluida una `UnidadDeTrabajo` en memoria con mutex.
- **Esquema completo** en `migraciones/001_esquema.sql` con los `CHECK`, el índice único parcial y el `EXCLUDE`.
- **Adaptadores pg:** repositorios y `uow-pg.js` (una transacción por `ejecutar`, `bloquearPorId` con `FOR UPDATE`, traduce los errores `23505` y `23P01` a `CHOFER_OCUPADO`).
- **Externos simples:** `ruta-haversine.js` (distancia × 1,3, 30 km/h), `cobro-simulado.js`, `notificador-pg.js`, `reloj-sistema.js`.

**Tenés que poder explicar:** la fórmula `precio = max(mínima, base + km·porKm + min·porMin)` en centavos enteros; por qué estimar y cobrar usan la misma función (invariante I8); la máquina de estados y por qué un terminal no cambia; por qué la transacción de finalizar incluye el cobro (si la pasarela falla, se deshace todo y el viaje sigue `en_curso`).

---

## D2: ofertas, asignación y carreras (Diego)

**Qué se hizo.** La parte que más pesa en la nota: la carrera principal. (PR #9.)

- **Búsqueda y ofertas** (`iniciar-busqueda.js`): pide candidatos a `location`, los **filtra contra la base** (habilitado, disponible, sin viaje activo ni ventana solapada; `location` solo da una pista) y crea ofertas en **oleadas**.
- **Aceptar** (`aceptar-oferta.js`): dentro de `uow.ejecutar`, **bloquea el viaje (línea 8) y después al chofer (línea 17)**, valida la oferta (pendiente y vigente), chofer habilitado y sin viaje activo, asigna y calcula la ventana. Segunda línea de defensa: las restricciones de la base.
- **Vencimiento sin cliente** (`procesar-ofertas-vencidas.js` + `worker-ofertas.js`): un worker con `FOR UPDATE SKIP LOCKED` y `ORDER BY id`; temporizador **encadenado** (no `setInterval`, así dos ciclos no se solapan).
- **Cancelación simultánea** con dos resultados definidos (gana la cancelación o gana la aceptación; ver `docs/modelo.md` sección 4).
- **Idempotencia** en `POST /viajes`, `/aceptar`, `/cancelar` y `/finalizar`.
- **`BLOQUEO_VIAJES=off`:** inyecta un repositorio cuyo `bloquearPorId` es una lectura simple. Solo para medir y para la defensa; avisa por log.

**Decisiones:** ADR 0005 (bloqueo del viaje y después del chofer, con el **inventario de todas las carreras**) y 0011 (worker persistente para el vencimiento, frente a `setTimeout` por oferta).

**Tests clave** (`tests/concurrencia/`): `aceptar-50`, `cancelar-vs-aceptar`, `chofer-un-viaje`, `sin-interbloqueo`, `idempotencia`, `vencimiento-vs-aceptar`, `finalizar-doble-cobro`.

**Tenés que poder explicar:**
- Por qué dos choferes no pueden quedarse con el mismo viaje y qué ve cada uno (uno `200`, el resto `409 VIAJE_NO_DISPONIBLE`).
- **Por qué primero el viaje y después el chofer:** con un orden global no hay ciclo de espera, por lo tanto no hay interbloqueo. Si una operación bloqueara el chofer y después el viaje, dos operaciones cruzadas podrían esperarse para siempre.
- Qué pasa con `BLOQUEO_VIAJES=off` (varios `200`, y se vio **exactamente 10** aceptaciones por viaje: el tamaño del pool de conexiones).
- Por qué el worker usa `SKIP LOCKED` y no espera: si el viaje lo está aceptando otro, lo deja para el ciclo siguiente.

---

## D3: viajes programados (variante B) y medición de la carrera (Diego)

**Qué se hizo.** Nuestra variante obligatoria y la medición de la carrera. (PR #13.)

- **Agendar** (`agendar-viaje.js`): `POST /viajes/programados`; `programadoPara` entre `ahora + PROGRAMADO_MIN_ANTICIPACION_MIN` y 30 días, si no `422 PROGRAMACION_INVALIDA`.
- **Búsqueda con antelación** (`iniciar-busqueda-programados.js` + `worker-programados.js`): `PROGRAMADO_ANTELACION_MIN` minutos antes de la hora, crea las ofertas con las mismas oleadas.
- **Ventanas** (`ventana.js`, `programacion.js`): la ventana de un viaje es `[inicio − margen, inicio + duración + margen]`. Un chofer no puede tener dos solapadas: dominio y `EXCLUDE`.
- **Dos carreras propias:** (a) dos programados solapados aceptados a la vez por un chofer; (b) un programado que empieza su búsqueda mientras el chofer acepta un inmediato. Ambas con test y con la restricción de la base como respaldo.
- **Aviso con antelación:** si no hay choferes, el pasajero recibe la notificación en ese momento (`GET /notificaciones`).
- **`npm run medir:carrera`** y la sección 2 de `docs/mediciones.md`.

**Decisión:** ADR 0006 (`EXCLUDE` frente a verificar solo en la aplicación o bloquear la agenda).

**Medición de la carrera** (100 viajes de 50 aceptaciones simultáneas, tres corridas): **sin bloqueo**, 97 de cada 100 viajes quedan con más de una aceptación (máximo 10); **con bloqueo**, 0. El bloqueo cuesta: el p50 de aceptar sube de ~71 a ~120 ms y los pedidos por segundo bajan cerca de un tercio. Una hipótesis **no se cumplió**: la memoria de `trips` esperada (< 200 MB) quedó en 201 a 307 MB. Está escrito así a propósito.

**Tenés que poder explicar:** la demo en minutos (`PROGRAMADO_ANTELACION_MIN=2` y `PROGRAMADO_MIN_ANTICIPACION_MIN=4`; en la prueba completa tardó 2 min 21 s); por qué `en-camino` de un programado responde `TRANSICION_INVALIDA` hasta `PROGRAMADO_INICIO_ANTICIPACION_MIN` antes; qué hace el `EXCLUDE` y por qué necesita `btree_gist`.

---

## S1: servicio `location` (Sebas)

**Qué se hizo.** Recibir ubicaciones, buscar choferes cercanos y calcular recorridos, con la **versión ingenua** implementada desde el principio (como línea base de la medición).

- **Dominio** (`location/src/dominio/`): `ubicacion.js`, `distancia.js`, `grilla.js` (celdas cuadradas de `GRILLA_CELDA_M`, vencimiento por `UBICACION_TTL_S`), `politica-retencion.js` (muestreo y purga), `recorrido.js`.
- **Adaptadores:** `ubicaciones-memoria.js` y `ubicaciones-pg-ingenuo.js` (**mala a propósito**: un `INSERT` más un `UPSERT` por cada pedido, y `cercanos` trae todas las filas vigentes y calcula en JavaScript).
- **HTTP:** `POST /ubicaciones` (rol chofer, el `choferId` **siempre sale del token**, rate limit por usuario, responde `202`) y `GET /interno/candidatos`, `/interno/choferes/:id/posicion`, `/interno/recorrido` (con clave interna).
- **Cliente en `trips`:** `cliente-ubicaciones-http.js` del puerto `ClienteDeUbicaciones`, con timeout, clave interna y `X-Request-Id`.

**Decisión:** ADR 0007 (grilla en memoria frente a PostGIS, geohash o traer todo y calcular).

**Tenés que poder explicar:** por qué el `choferId` no viene del cuerpo (si viniera, un chofer podría publicar la posición de otro); qué es una grilla y por qué buscar en celdas vecinas es más barato que recorrer a todos; y qué pasa en `trips` si `location` no responde (falla cerrado).

---

## S2: tarea pesada (Sebas)

**Qué se hizo.** El bloque 7 de la cátedra: recepción masiva de ubicaciones con búsqueda de candidatos, **midiendo la versión ingenua y la final**. (PR #10.)

- **Simulador** (`tools/simulador`, `npm run simular`): 500 choferes que envían su posición, pasajeros que piden viajes y choferes que aceptan.
- **Versión final** `ubicaciones-grilla-lotes.js` (`UBICACIONES_MODO=optimizado`): `registrar` actualiza la grilla en memoria **de inmediato** y encola el punto en un buffer; cada `HISTORIAL_FLUSH_MS` se vacía el buffer con **un solo `INSERT` por lote**. `detener()` no pierde el buffer y el arranque rehidrata la grilla desde `ultima_ubicacion`.
- **Mediciones** (`tools/medir/`, `npm run medir:solicitud`) y la sección 1 de `docs/mediciones.md`, con la hipótesis escrita y comiteada **antes** de medir.

**Decisión:** ADR 0008 (cola en memoria y lotes frente a worker threads o una cola externa; el riesgo de perder el buffer ante un corte se acepta y se declara).

**Resultados (500 choferes, tres corridas):** `POST /viajes` p95 de ~54 a 59 ms en la base; con la versión **ingenua** sube a 1,3 a 8,8 **segundos**; con la **final**, 105 a 276 ms. El lag del event loop de `location` (p99) pasa de ~15 ms a 86 a 186 ms en la ingenua y se queda en 15 a 20 ms en la final. Una hipótesis (`POST /viajes` base ≈ 30 ms) no se cumplió: dio el doble.

**Tenés que poder explicar:** qué es el event loop y por qué escribir en la base por cada pedido lo frena; por qué el buffer por lotes lo evita; qué se pierde si el proceso se corta (a lo sumo un lote, que es muestreo de telemetría y no un dato de negocio).

---

## S3: front mínimo, demo y cierre de mediciones (Sebas)

**Qué se hizo.** Poder mostrar todo en la demo y cerrar las mediciones. (PR #15.)

- **Front** en `web/` (HTML y JavaScript sin frameworks, sin dependencias ni pedidos a internet): `index.html` (acceso rápido), `pasajero.html`, `chofer.html`, `operador.html`, `admin.html`, `escenario.html`, `observabilidad.html`, `mediciones.html`. El texto que viene de la API se inserta siempre con `textContent`. No contiene secretos ni llama a `/metricas` o `/interno/*`; lo verifica `web/tests/seguridad-web.test.js`.
- **Colección `demo/*.http`:** diez archivos en el orden del guion (ciclo completo, 50 aceptaciones, cancelación simultánea, oferta que vence, viaje ajeno, variante B, idempotencia, límite 429, bloques de operación, carga de 500 choferes).
- **Cierre de `docs/mediciones.md`.**

**Tenés que poder explicar:** qué muestra cada página y de dónde sale cada dato.

---

## Cierre (semanas 10 a 13)

`docs/modulos/cierre.md`:

| Parte | Qué es | Estado |
|---|---|---|
| **C1** (sem. 10, Control 4) | Congelar el código (tag `congelado`), armar el entorno de ataque y entregarlo al grupo 1 (`docs/entorno-ataque.md`, `docs/api.md`) | Pendiente |
| **C2** (sem. 11, Control 5) | Atacar al grupo 3 y registrar en `docs/ataque.md` parte A. Es en clase | Pendiente |
| **C3** (sem. 12, Control 6) | Responder los hallazgos del grupo 1 (parte B) con su test; tag `entrega-final` | Pendiente |
| **C4** (sem. 12 y 13, Control 7) | Preparar la defensa: máquina lista, ensayos de diagnóstico, de modificación y de predicción | **Esta guía** |

Estado de los criterios al día de hoy: K1 a K4, D1 a D3 y S1 a S3 están terminados y tildados, salvo tres ítems: el repositorio **privado con la cátedra como colaboradora** (hoy es público), el **Control 3** (de la cátedra) y el **clon limpio en otra máquina** (planeado para las semanas 9 y 12).
