# API

Contrato de los tres servicios. Cada módulo actualiza este archivo cuando agrega o cambia un endpoint. Los ejemplos de la demo están en `demo/*.http`.

- Base URLs locales: identity `http://localhost:3001`, trips `http://localhost:3002`, location `http://localhost:3003`.
- Formato: JSON, UTF-8. Campos de la API en `camelCase` (español); columnas de la base en `snake_case`.
- Autenticación: `Authorization: Bearer <token>` (token de `POST /auth/login`). Se marca **público** lo que no la exige.
- `Idempotency-Key`: obligatoria donde la tabla lo indica. Valor único por intención (un UUID sirve), de 8 a 128 caracteres entre letras, dígitos, `-` y `_`. Ver `docs/modelo.md` sección 6.
- Los cuerpos, parámetros de ruta y query se validan con esquema estricto: un campo no declarado responde 400.
- Recurso ajeno o inexistente: **404**. Rol no permitido para el endpoint: **403**.

## 1. Formato de error (todos los servicios)

```json
{ "error": { "codigo": "VIAJE_NO_DISPONIBLE", "mensaje": "El viaje ya no está disponible", "idCorrelacion": "6f1c…", "detalles": [] } }
```

`detalles` solo aparece en `VALIDACION_FALLIDA` (lista de `{ campo, mensaje }`). Nunca hay stack ni texto de la base. `idCorrelacion` es el `idPedido` de los logs y también viaja en la cabecera `X-Request-Id` de la respuesta.

| Código | HTTP | Cuándo |
|---|---|---|
| `VALIDACION_FALLIDA` | 400 | Cuerpo, ruta, query o `Idempotency-Key` inválidos, o con campos no declarados |
| `CLAVE_IDEMPOTENCIA_REQUERIDA` | 400 | Falta `Idempotency-Key` |
| `NO_AUTENTICADO` | 401 | Token ausente, inválido o vencido; clave interna incorrecta |
| `PROHIBIDO` | 403 | El rol no puede usar el endpoint |
| `CHOFER_NO_HABILITADO` | 403 | El chofer no está habilitado |
| `NO_ENCONTRADO` | 404 | No existe o no le pertenece al usuario |
| `CUERPO_DEMASIADO_GRANDE` | 413 | Cuerpo mayor a 100 kb |
| `VIAJE_NO_DISPONIBLE` | 409 | El viaje ya fue tomado, cancelado o venció |
| `OFERTA_INVALIDA` | 409 | La oferta del chofer ya venció, se resolvió o todavía está en espera |
| `CHOFER_OCUPADO` | 409 | El chofer tiene un viaje activo o una ventana solapada |
| `TRANSICION_INVALIDA` | 409 | El estado actual no permite la acción |
| `EMAIL_YA_REGISTRADO` | 409 | Registro con email existente |
| `IDEMPOTENCIA_EN_PROCESO` | 409 | La misma clave todavía se está procesando |
| `IDEMPOTENCIA_CLAVE_REUTILIZADA` | 422 | La clave ya se usó con otro pedido |
| `ORIGEN_IGUAL_DESTINO` | 422 | La distancia es cero |
| `FUERA_DE_ZONA` | 422 | El origen no está dentro de ninguna zona activa |
| `VIAJE_EXCEDE_MAXIMO` | 422 | La distancia supera el máximo configurado |
| `PROGRAMACION_INVALIDA` | 422 | Fecha fuera de rango o sin anticipación suficiente |
| `LIMITE_EXCEDIDO` | 429 | Rate limit. Incluye `RateLimit-*` y `Retry-After` |
| `ERROR_INTERNO` | 500 | Cualquier falla no prevista |
| `SERVICIO_NO_DISPONIBLE` | 503 | `/ready` no listo, o la pasarela de cobro no respondió al finalizar |

## 2. Comunes a los tres servicios

| Método y ruta | Acceso | Respuesta |
|---|---|---|
| `GET /health` | público | 200 `{ "estado": "vivo" }` |
| `GET /ready` | público | 200 `{ "estado": "listo" }` o 503 `{ "estado": "no_listo", "motivo": "base_no_disponible" \| "migraciones_pendientes" \| "apagando" }` |
| `GET /metricas` | `X-Internal-Key` | 200 `{ "lagEventLoopMs": { "p50", "p99", "max" }, "memoria": { "rss", "heapUsed" }, "uptimeS" }` |

## 3. identity (3001)

| Método y ruta | Acceso | Body | Respuestas |
|---|---|---|---|
| `POST /auth/registro` | público, `Idempotency-Key`, rate limit | `{ email, password (≥10), nombre, rol: "pasajero" \| "chofer" }` | 201 `{ id, email, nombre, rol }` · 400 · 409 `EMAIL_YA_REGISTRADO` · 429 |
| `POST /auth/login` | público, rate limit (IP + email) | `{ email, password }` | 200 `{ token, expiraEn, usuario: { id, email, nombre, rol } }` · 401 `NO_AUTENTICADO` (mismo mensaje para email inexistente o password errónea) · 429 |
| `GET /auth/yo` | cualquier rol | — | 200 `{ id, email, nombre, rol }` · 401 |

Operadores y administradores solo se crean con el seed. El token contiene `sub` (id), `rol`, `iat`, `exp`; `expiraEn` es exactamente `exp`.

Validación del registro: `email` con formato de email y hasta 254 caracteres (se guarda en minúsculas), `password` de 10 a 128 caracteres (si no cumple, 400 `VALIDACION_FALLIDA`), `nombre` de 1 a 100 caracteres sin espacios en los extremos. En el login, `email` hasta 254 y `password` hasta 128; un email mal formado responde el mismo 401 que una contraseña errónea. Rate limit: registro por IP; login por IP y por email; ambos con `LOGIN_LIMITE` pedidos cada `LOGIN_VENTANA_S`.

## 4. trips (3002)

### 4.1 Viajes

| Método y ruta | Rol | Body / query | Respuestas |
|---|---|---|---|
| `POST /viajes/estimacion` | pasajero, rate limit por usuario (60/min) | `{ origen: {lat,lng}, destino: {lat,lng} }` | 200 `{ distanciaM, duracionS, precioEstimadoCent }` · 422 `ORIGEN_IGUAL_DESTINO` / `FUERA_DE_ZONA` / `VIAJE_EXCEDE_MAXIMO` · 429 `LIMITE_EXCEDIDO` |
| `POST /viajes` | pasajero, `Idempotency-Key`, rate limit | `{ origen, destino }` | 201 viaje (`solicitado`, o `sin_choferes_disponibles` si no hubo candidatos) · 422 (los mismos de la estimación) · 429 `LIMITE_EXCEDIDO` |
| `POST /viajes/programados` | pasajero, `Idempotency-Key`, rate limit | `{ origen, destino, programadoPara (ISO 8601) }` | 201 viaje `programado` · 422 `PROGRAMACION_INVALIDA` y los mismos de la estimación |
| `GET /viajes` | pasajero, chofer | `?estado&limite&desde` | 200 `{ items: [viaje], siguiente }` solo los propios |
| `GET /viajes/:id` | pasajero dueño, chofer asignado u ofertado, operador | — | 200 viaje (con `cobro` si está `finalizado` y quien consulta es el pasajero dueño o el chofer asignado, ver abajo) · 404 |
| `POST /viajes/:id/cancelar` | pasajero dueño, chofer asignado, operador, `Idempotency-Key` | `{ motivo? }` (obligatorio para chofer y operador) | 200 viaje · 404 · 409 `TRANSICION_INVALIDA` |
| `POST /viajes/:id/aceptar` | chofer, `Idempotency-Key` | — | 200 viaje `asignado` · 403 `CHOFER_NO_HABILITADO` · 404 · 409 `VIAJE_NO_DISPONIBLE` / `OFERTA_INVALIDA` / `CHOFER_OCUPADO` |
| `POST /viajes/:id/en-camino` | chofer asignado | — | 200 · 404 · 409 |
| `POST /viajes/:id/iniciar` | chofer asignado | — | 200 · 404 · 409 |
| `POST /viajes/:id/finalizar` | chofer asignado, `Idempotency-Key` | — | 200 viaje `finalizado` con `precioFinalCent` y `cobro` (ver abajo) · 404 · 409 · 503 `SERVICIO_NO_DISPONIBLE` si la pasarela no respondió (el viaje sigue `en_curso`) |
| `GET /viajes/:id/seguimiento` | pasajero dueño, chofer asignado | — | 200 `{ estado, chofer: { id, nombre, patente, modelo, posicion: {lat,lng,actualizadoEn} \| null } }` mientras el viaje está activo · 404 (ajeno, o ya no activo) |
| `GET /viajes/:id/eventos` | pasajero dueño, chofer asignado | — | Stream SSE (ver 4.5) · 404 |
| `GET /zonas` | cualquier usuario autenticado | — | 200 `{ items: [{ id, nombre, centro: {lat,lng}, radioM }] }` solo zonas activas |

**Representación de viaje** (`Viaje`):

```json
{
  "id": "uuid", "estado": "asignado", "pasajeroId": "uuid", "choferId": "uuid|null",
  "origen": { "lat": -27.45, "lng": -58.98 }, "destino": { "lat": -27.46, "lng": -58.97 },
  "programadoPara": null,
  "distanciaEstM": 1800, "duracionEstS": 216, "precioEstimadoCent": 312000,
  "distanciaRealM": null, "duracionRealS": null, "precioFinalCent": null, "baseTarifaFinal": null,
  "canceladoPor": null, "motivoCancelacion": null,
  "creadoEn": "…", "asignadoEn": "…", "finalizadoEn": null, "version": 3
}
```

El chofer que solo tiene una oferta ve el viaje con `origen`/`destino` y sin `pasajeroId`. El pasajero nunca ve `choferId` de un viaje que no es suyo.

`GET /viajes/:id` suma ese mismo campo `cobro` (ADR 0023) solo cuando el viaje está `finalizado` y quien consulta es el pasajero dueño o el chofer asignado: es lo que muestra el comprobante. En cualquier otro caso (viaje no finalizado, operador, chofer que solo tuvo una oferta) el campo no aparece.

`POST /viajes/:id/finalizar` responde el viaje con un campo más, `cobro: { id, montoCent, estado: "aprobado" | "rechazado", referencia, creadoEn }`. Si `location` no devolvió el recorrido, `baseTarifaFinal` es `estimacion`, `distanciaRealM` es `null` y `precioFinalCent` es el precio estimado.

**Solicitud y ofertas.** `POST /viajes` busca choferes antes de guardar el viaje y le ofrece el viaje a hasta `CANDIDATOS_MAX` choferes habilitados, disponibles y libres, por oleadas de `OLEADA_TAMANO`. Cada oferta dura `OFERTA_TTL_S` segundos. Si no hay candidatos, o `location` no responde, el viaje se crea directamente en `sin_choferes_disponibles`. Cada pasajero puede pedir hasta 30 viajes por minuto.

**Aceptar.** `POST /viajes/:id/aceptar` no lleva cuerpo y revisa en este orden: que el viaje exista y que el chofer tenga una oferta para él (404 en los dos casos, así un chofer sin oferta no puede saber si el viaje existe); que el viaje todavía busque chofer (409 `VIAJE_NO_DISPONIBLE`: ya lo tomó otro, se canceló o se agotaron las oleadas); que la oferta esté pendiente y no haya vencido (409 `OFERTA_INVALIDA`); que el chofer esté habilitado (403 `CHOFER_NO_HABILITADO`); y que no tenga un viaje activo ni una ventana solapada (409 `CHOFER_OCUPADO`). Con la misma `Idempotency-Key` devuelve la respuesta guardada; con otra clave sobre un viaje ya asignado responde `VIAJE_NO_DISPONIBLE`.

**Viajes programados.** `POST /viajes/programados` valida lo mismo que la estimación (zona activa, origen distinto del destino, distancia máxima) y que `programadoPara` sea una fecha ISO 8601 (con `Z` o con desfase) de entre `PROGRAMADO_MIN_ANTICIPACION_MIN` minutos y 30 días desde ahora; si no, 422 `PROGRAMACION_INVALIDA`. Crea el viaje en `programado` y no ofrece nada todavía: `PROGRAMADO_ANTELACION_MIN` minutos antes de la hora pedida, el worker de programados busca choferes (los que no tengan una ventana solapada) y crea las ofertas. Comparte con `POST /viajes` el límite de 30 pedidos por minuto por pasajero. Si no hay choferes, el viaje pasa a `sin_choferes_disponibles` y el pasajero recibe la notificación en ese momento, con `PROGRAMADO_ANTELACION_MIN` minutos de aviso como mínimo. Cancelarlo, antes o después de asignarse, es `POST /viajes/:id/cancelar`. `POST /viajes/:id/en-camino` de un programado responde 409 `TRANSICION_INVALIDA` hasta `PROGRAMADO_INICIO_ANTICIPACION_MIN` minutos antes de la hora pedida.

**Notificaciones.** `GET /notificaciones` devuelve las 50 más nuevas del usuario, del aviso más nuevo al más viejo. Nunca incluye las de otro usuario.

**Ofertas del chofer.** `GET /choferes/yo/ofertas` devuelve solo las ofertas `pendiente` que no vencieron, la que vence antes primero, sin datos del pasajero.

**Historial.** `GET /viajes` devuelve solo los viajes propios: los que pidió el pasajero o los que tiene asignados el chofer (no los que solo se le ofrecieron), del más nuevo al más viejo. `limite` es un entero de 1 a 100 (20 por defecto), `estado` es uno de los estados del viaje y `desde` es el cursor opaco que devolvió la página anterior en `siguiente`; `siguiente` es `null` en la última página. Una página no se corre aunque entren viajes nuevos. Un parámetro de más, un valor fuera de rango o un cursor falso responde 400.

**Consultas previas al pedido (ADR 0018).** `GET /zonas` devuelve solo las zonas activas, sin el campo `activa`: el cliente las dibuja y avisa antes de pedir que el origen queda afuera. `GET /choferes/cercanos?lat&lng` (solo pasajero, 60 por minuto por usuario) devuelve las posiciones de los choferes que hoy recibirían una oferta de un viaje que sale de ese punto: habilitados, disponibles, sin viaje activo y con posición vigente dentro de `RADIO_BUSQUEDA_M`, a lo sumo `CANDIDATOS_MAX`, del más cercano al más lejano. No incluye id, nombre ni patente. Si `location` no responde, `items` sale vacío. Es una pista para la pantalla: asignar sigue decidiéndose bajo bloqueo al aceptar. `lat` y `lng` son obligatorios, numéricos y dentro de rango; cualquier otro parámetro responde 400.

**Seguimiento.** `GET /viajes/:id/seguimiento` solo responde mientras el viaje está `asignado`, `chofer_en_camino` o `en_curso`; antes o después responde 404, igual que para un viaje ajeno. `posicion` es `null` si `location` no responde o el chofer no tiene una posición vigente; nunca se devuelve una posición vencida.

Límites de los campos: `motivo` de 1 a 500 caracteres; `nombre` y `modelo` de 1 a 100; `patente` de 1 a 20; todos sin espacios en los extremos.

### 4.2 Choferes

| Método y ruta | Rol | Body | Respuestas |
|---|---|---|---|
| `GET /choferes/cercanos` | pasajero, rate limit por usuario (60/min) | `?lat&lng` | 200 `{ radioM, items: [{ lat, lng }] }` · 400 · 401 · 403 · 429 `LIMITE_EXCEDIDO` |
| `GET /choferes/yo` | chofer | — | 200 chofer `{ id, nombre, patente, modelo, habilitado, disponible }` · 404 si todavía no cargó su perfil |
| `PUT /choferes/yo/perfil` | chofer | `{ nombre, patente, modelo }` | 200 chofer `{ id, nombre, patente, modelo, habilitado, disponible }` (`habilitado` sigue siendo el que otorgó el administrador; por defecto `false`) |
| `PUT /choferes/yo/disponibilidad` | chofer | `{ disponible: boolean }` | 200 chofer · 403 `CHOFER_NO_HABILITADO` si intenta ponerse disponible sin habilitación · 404 si todavía no cargó su perfil |
| `GET /choferes/yo/ofertas` | chofer | — | 200 `{ items: [{ viajeId, origen, destino, precioEstimadoCent, venceEn }] }` solo ofertas `pendiente` y vigentes |
| `GET /choferes` | administrador | `?habilitado` | 200 `{ items: [chofer] }` |
| `PATCH /choferes/:id/habilitacion` | administrador | `{ habilitado: boolean }` | 200 chofer · 404 |

Quitarle la habilitación a un chofer también lo deja no disponible, y no afecta a un viaje que ya tiene asignado. Un chofer que todavía no cargó su perfil responde 404. La habilitación se vuelve a verificar al aceptar un viaje, bajo el bloqueo del chofer.

### 4.3 Operador, administrador y notificaciones

| Método y ruta | Rol | Respuestas |
|---|---|---|
| `GET /operador/viajes` | operador | 200 `{ items: [viaje] }` viajes no terminales, `?estado` opcional. Cada viaje suma `chofer`: `null` si todavía no tiene, o `{ id, nombre, patente, modelo, posicion: {lat,lng,actualizadoEn} | null }` (la misma forma que el seguimiento; `posicion` es `null` si `location` no responde o la posición venció) |
| `GET /admin/tarifa` | administrador | 200 `{ baseCent, porKmCent, porMinCent, minimaCent, distanciaMaxM }` |
| `PUT /admin/tarifa` | administrador | Mismo cuerpo, todos enteros ≥ 0 (`distanciaMaxM` > 0) · 200 |
| `GET /admin/zonas` | administrador | 200 `{ items: [{ id, nombre, centro: {lat,lng}, radioM, activa }] }` |
| `PUT /admin/zonas/:id` | administrador | Cuerpo `{ nombre, centro: {lat,lng}, radioM (entero > 0), activa }`. Crea la zona con ese id o la reemplaza · 200 zona |
| `GET /notificaciones` | pasajero, chofer | 200 `{ items: [{ id, tipo, mensaje, viajeId, leida, creadoEn }] }` solo las propias |

Límites: `GET /operador/viajes` devuelve a lo sumo 200 viajes, los más nuevos, y `?estado` solo acepta estados no terminales. En la tarifa, los importes son enteros de 0 a 1.000.000.000 y `distanciaMaxM` de 1 a 1.000.000.000. En una zona, `nombre` tiene de 1 a 100 caracteres y `radioM` es un entero de 1 a 1.000.000. Cualquier campo de más, un tipo equivocado o un valor fuera de rango responde 400 y no cambia nada.

### 4.4 Matriz de acceso resumida

| Endpoint | pasajero | chofer | operador | administrador |
|---|---|---|---|---|
| Estimar, pedir, programar | sí | — | — | — |
| Ver un viaje | dueño | asignado u ofertado | cualquiera | — |
| Cancelar | dueño | asignado | cualquiera no terminal | — |
| Aceptar / en-camino / iniciar / finalizar | — | asignado u ofertado | — | — |
| Seguimiento y eventos | dueño | asignado | — | — |
| Perfil, disponibilidad, ofertas | — | sí | — | — |
| Choferes cercanos | sí | — | — | — |
| Zonas activas | sí | sí | sí | sí |
| Habilitar choferes, tarifa, zonas | — | — | — | sí |
| Viajes en curso | — | — | sí | — |

### 4.5 Contrato SSE: `GET /viajes/:id/eventos`

Requiere `Authorization`. Como `EventSource` del navegador no permite cabeceras, el front usa `fetch` y lee el stream.

```
event: estado
id: 3
data: {"viajeId":"…","estado":"asignado","choferId":"…","version":3,"actualizadoEn":"…"}

event: posicion
data: {"lat":-27.451,"lng":-58.986,"actualizadoEn":"…"}

: latido
```

- Al conectar, el servidor **siempre** envía primero un `estado` con el snapshot actual. Es la recuperación tras una reconexión; `Last-Event-ID` se ignora a propósito.
- `estado` se envía en cada transición. `posicion` se envía cada `SEGUIMIENTO_INTERVALO_S` mientras el viaje está `asignado`, `chofer_en_camino` o `en_curso`.
- Latido (comentario) cada 15 s. Al llegar a un estado terminal el servidor envía el último `estado` y cierra el stream.
- Al apagarse el proceso, el servidor cierra los streams.
- El `id` de cada `estado` es la `version` del viaje. Un evento con una versión menor o igual a la última enviada se descarta, así el cliente nunca ve un estado más viejo después de uno más nuevo.
- Un viaje que ya terminó entrega su último `estado` al conectar y cierra enseguida. Un viaje ajeno responde 404 antes de abrir el stream, sin conexión larga.

## 5. location (3003)

| Método y ruta | Acceso | Body / query | Respuestas |
|---|---|---|---|
| `POST /ubicaciones` | chofer, rate limit por usuario (60/min) | `{ lat, lng }` | 202 (sin cuerpo). El `choferId` sale siempre del token · 400 · 401 · 403 · 413 · 429 |
| `GET /interno/candidatos` | `X-Internal-Key` | `?lat&lng&radioM&limite` | 200 `{ candidatos: [{ choferId, distanciaM, lat, lng }] }` ordenados por distancia, solo posiciones vigentes · 400 · 401 |
| `GET /interno/choferes/:id/posicion` | `X-Internal-Key` | — | 200 `{ lat, lng, actualizadoEn }` · 400 · 401 · 404 (sin posición o vencida) |
| `GET /interno/recorrido` | `X-Internal-Key` | `?choferId&desde&hasta` (ISO) | 200 `{ distanciaM, puntos }` · 400 · 401 |

Detalle de lo que valida y devuelve:

- **Ubicación**: `lat` entre −90 y 90, `lng` entre −180 y 180, números JSON. Cualquier otro campo (por ejemplo `choferId`) responde 400. El límite es de 60 pedidos por minuto **por chofer** (el publicador envía cada 2 s, unos 30 por minuto); el pedido 61 responde 429 con `Retry-After`.
- **Candidatos**: `lat` y `lng` como arriba, `radioM` entero de 1 a 50000 y `limite` entero de 1 a 100, los cuatro obligatorios. `distanciaM` es un entero en metros; se ordena de menor a mayor y, a igual distancia, por `choferId`. Una posición es vigente hasta `UBICACION_TTL_S` segundos después de registrada; más vieja no aparece.
- **Posición**: `actualizadoEn` es el instante en que `location` recibió la posición (ISO 8601, UTC).
- **Recorrido**: `desde` y `hasta` en ISO 8601 UTC (`2026-10-15T12:00:00.000Z`), con `desde` ≤ `hasta`, ambos extremos incluidos. `puntos` es una lista cronológica de `{ lat, lng, registradoEn }` del historial (un punto cada `HISTORIAL_MIN_INTERVALO_S` como mínimo) y `distanciaM` es la suma, en metros enteros, de los tramos entre puntos consecutivos. Sin puntos en el intervalo responde 200 `{ distanciaM: 0, puntos: [] }`.
- **Rutas internas**: sin `X-Internal-Key` o con otra clave responden 401 `NO_AUTENTICADO`, también las que no existen bajo `/interno/`.

Las rutas `/interno/*` no se usan desde el front. `trips` las llama con timeout `UBICACIONES_TIMEOUT_MS` y, si `location` no responde, trata la respuesta como "sin datos" (ver `docs/arquitectura.md` sección 10).

## 6. Cabeceras y CORS

- Respuestas con cabeceras de `helmet`.
- CORS: solo los orígenes de `CORS_ORIGENES`; métodos `GET, POST, PUT, PATCH, OPTIONS`; cabeceras permitidas `Authorization, Content-Type, Idempotency-Key`; cabeceras que el navegador puede leer de otro origen: `X-Request-Id`, `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` y `Retry-After`.
- Rate limit: encabezados estándar `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` y `Retry-After` en 429.
