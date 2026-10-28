# Modelo de dominio

Entidades, invariantes y estados de la plataforma. Es la fuente de verdad para las migraciones SQL y para los tests de dominio. Si el código cambia el modelo, se actualiza este archivo en el mismo PR.

Convenciones: ids `uuid`; fechas `timestamptz`; importes en **centavos enteros** (nunca `number` con decimales); coordenadas `double precision` (`lat` −90..90, `lng` −180..180); nombres de tablas y columnas en español, `snake_case`.

## 1. Entidades

| Entidad | Servicio | Descripción |
|---|---|---|
| Usuario | identity | Persona con credenciales y un rol: pasajero, chofer, operador o administrador |
| Chofer | trips | Perfil operativo de un usuario chofer: vehículo, habilitación (la otorga el administrador) y disponibilidad (la declara el chofer; si el administrador le quita la habilitación, queda no disponible). Comparte id con el usuario |
| Viaje | trips | Solicitud de traslado de un pasajero. Puede ser inmediato o programado |
| Oferta | trips | Ofrecimiento de un viaje a un chofer candidato, con vencimiento |
| Cobro | trips | Registro (simulado) del cobro de un viaje finalizado. Uno por viaje |
| Notificación | trips | Aviso al usuario (por ejemplo "no encontramos chofer para tu viaje programado") |
| Parámetros de tarifa | trips | Base, precio por km, por minuto, mínima y distancia máxima. Los edita el administrador |
| Zona | trips | Zona de operación: círculo con centro y radio donde se pueden pedir viajes. Las crea, edita y desactiva el administrador |
| Clave de idempotencia | trips, identity | Resultado guardado de una operación identificada por `Idempotency-Key` |
| Última ubicación | location | Posición vigente de cada chofer |
| Historial de ubicaciones | location | Puntos muestreados para reconstruir el recorrido |

**El estado "chofer ocupado" no se guarda.** Se deduce de los viajes activos del chofer. No existe una columna `ocupado` que pueda quedar desincronizada.

## 2. Máquina de estados del viaje

```mermaid
stateDiagram-v2
  [*] --> solicitado: pasajero pide viaje inmediato
  [*] --> programado: pasajero agenda viaje
  programado --> asignado: chofer acepta (ventana de búsqueda)
  solicitado --> asignado: chofer acepta
  programado --> sin_choferes_disponibles: sin candidatos u oleadas agotadas
  solicitado --> sin_choferes_disponibles: sin candidatos u oleadas agotadas
  asignado --> chofer_en_camino: chofer
  chofer_en_camino --> en_curso: chofer
  en_curso --> finalizado: chofer (registra cobro)
  programado --> cancelado_pasajero
  solicitado --> cancelado_pasajero
  asignado --> cancelado_pasajero
  chofer_en_camino --> cancelado_pasajero
  asignado --> cancelado_chofer
  chofer_en_camino --> cancelado_chofer
  programado --> cancelado_operador
  solicitado --> cancelado_operador
  asignado --> cancelado_operador
  chofer_en_camino --> cancelado_operador
  en_curso --> cancelado_operador
```

Estados terminales (inmutables): `finalizado`, `cancelado_pasajero`, `cancelado_chofer`, `cancelado_operador`, `sin_choferes_disponibles`.

Los ocho estados que pide la cátedra están todos. Se agregan dos por necesidad, y se declaran:
- `programado`: viaje agendado que todavía no tiene chofer (variante B).
- `cancelado_operador`: el operador puede cancelar con motivo y no corresponde registrarlo como cancelación del pasajero.

### Transiciones válidas

| Desde | Hacia | Quién | Condición |
|---|---|---|---|
| (nuevo) | `solicitado` | pasajero | Estimación válida (origen ≠ destino, origen dentro de una zona activa, distancia ≤ máxima) |
| (nuevo) | `programado` | pasajero | Estimación válida y `programado_para` entre `ahora + PROGRAMADO_MIN_ANTICIPACION_MIN` y 30 días |
| `solicitado`, `programado` | `asignado` | chofer ofertado | Oferta `pendiente` y vigente; chofer habilitado; sin viaje activo; ventana sin solapamiento |
| `solicitado`, `programado` | `sin_choferes_disponibles` | sistema | Sin candidatos, o ninguna oferta aceptada y sin más `en_espera` |
| `programado`, `solicitado`, `asignado`, `chofer_en_camino` | `cancelado_pasajero` | pasajero dueño | — |
| `asignado`, `chofer_en_camino` | `cancelado_chofer` | chofer asignado | Motivo obligatorio |
| cualquier no terminal | `cancelado_operador` | operador | Motivo obligatorio |
| `asignado` | `chofer_en_camino` | chofer asignado | Si es programado: `ahora >= programado_para − PROGRAMADO_INICIO_ANTICIPACION_MIN` |
| `chofer_en_camino` | `en_curso` | chofer asignado | — |
| `en_curso` | `finalizado` | chofer asignado | Cobro registrado en la misma transacción |

Cualquier otra transición se rechaza con `TRANSICION_INVALIDA` (409). Cada transición y cada rechazo tienen un test.

## 3. Invariantes

| # | Invariante | Dónde se garantiza |
|---|---|---|
| I1 | Un viaje tiene a lo sumo un chofer | Columna única `viajes.chofer_id`; `asignar` solo desde `solicitado`/`programado` bajo bloqueo del viaje |
| I2 | Un viaje `asignado`, `chofer_en_camino` o `en_curso` tiene chofer y ventana | `CHECK` en la tabla |
| I3 | Un chofer tiene a lo sumo un viaje activo | Índice único parcial `viajes_un_activo_por_chofer` + verificación de dominio bajo bloqueo del chofer |
| I4 | Las ventanas de los viajes activos de un chofer no se solapan | `EXCLUDE` `viajes_sin_solapamiento` |
| I5 | Solo un chofer habilitado toma un viaje | Dominio, verificado en base bajo bloqueo (no en el token) |
| I6 | Una oferta solo se acepta si está `pendiente` y no venció | Dominio, bajo bloqueo del viaje |
| I7 | Un estado terminal no cambia | Dominio |
| I8 | Estimación y tarifa final usan la misma función `calcularTarifa` | Dominio; test que las compara |
| I9 | Hay un solo cobro por viaje | `UNIQUE (viaje_id)` en `cobros` |
| I10 | "Chofer ocupado" es derivado, no almacenado | Diseño: no existe la columna |
| I11 | Solo participan del seguimiento el pasajero dueño y el chofer asignado, mientras el viaje está activo | Dominio (`dominio/autorizacion.js`) |
| I12 | Una operación con `Idempotency-Key` produce su efecto una sola vez | Middleware + `PRIMARY KEY` de `idempotencia` |
| I13 | Un usuario tiene un solo rol y el email es único | `UNIQUE` y `CHECK` en `usuarios` |
| I14 | Un viaje solo se crea con origen dentro de una zona activa | Dominio, al estimar, solicitar y agendar |
| I15 | Un viaje solo queda `finalizado` si la pasarela respondió y el cobro quedó registrado | Dominio; cobro y cambio de estado en la misma transacción |

## 4. Reglas de cálculo

**Tarifa** (todo entero, en centavos):

```
componenteKm  = round(porKmCent  * distanciaM / 1000)
componenteMin = round(porMinCent * duracionS  / 60)
precio        = max(minimaCent, baseCent + componenteKm + componenteMin)
```

- `calcularTarifa(params, { distanciaM, duracionS })` es la única función. La estimación la llama con distancia y tiempo estimados; el cierre del viaje, con los reales.
- Redondeo: `Math.round` sobre cada componente, documentado y con test.
- Distancia 0: `calcularTarifa` devuelve la mínima. La **solicitud** rechaza origen igual a destino con `ORIGEN_IGUAL_DESTINO`.
- Distancia máxima: `validarDistanciaMaxima(params, distanciaM)` se usa al estimar y al solicitar (la solicitud reutiliza la estimación). No se aplica al cierre para que un viaje real más largo no quede sin poder finalizar.
- Al finalizar se guarda `distancia_real_m`, `duracion_real_s`, `precio_final_cent` y `base_tarifa_final`: `recorrido_real` (distancia sumada por `location`) o `estimacion` (si `location` no respondió). Así la diferencia entre estimado y final siempre tiene explicación. Con `estimacion` la distancia real no se conoce y `distancia_real_m` queda nulo; `duracion_real_s` sí se guarda, porque sale de `iniciado_en` y `finalizado_en`.

**Cobro.** Al finalizar se llama a la pasarela y se guarda el cobro con el estado que devuelve, en la misma transacción que el cambio de estado. Si la pasarela no responde o falla, se deshace todo: el viaje sigue `en_curso`, se responde 503 y se registra (fallar cerrado). El reintento usa la misma `Idempotency-Key`.

**Zonas de operación.** Una zona es un círculo (`centro`, `radio_m`). Un punto está dentro si su distancia haversine al centro es menor o igual al radio. Estimar, solicitar y agendar exigen que el **origen** esté dentro de al menos una zona `activa`; si no, `FUERA_DE_ZONA`. El destino no se valida contra zonas: lo limita la distancia máxima. Desactivar o achicar una zona no afecta a los viajes ya creados.

**Estimación de ruta** (adaptador simulado): distancia haversine × 1.3 (factor de circuito urbano), duración a 30 km/h.

**Ventana de un viaje asignado**: `[inicio − margen, inicio + duracion_est + margen]`, con `margen = VENTANA_MARGEN_MIN`. `inicio` es `ahora` en un viaje inmediato y `programado_para` en uno programado. Las ventanas son intervalos `[inicio, fin)`: dos viajes contiguos (uno termina cuando el otro empieza) no se solapan, igual que el `tstzrange` de la base.

**Oleadas de ofertas**: hasta `CANDIDATOS_MAX` ofertas por viaje (`orden` por cercanía). Oleada 1: las primeras `OLEADA_TAMANO`, `pendiente` con `vence_en = ahora + OFERTA_TTL_S`. Al vencer todas las `pendiente` de la oleada y quedar ofertas `en_espera`, se promueve la siguiente oleada. Sin `en_espera` restantes → `sin_choferes_disponibles`. Al aceptarse una oferta, las demás pasan a `cancelada`; lo mismo ocurre con todas las abiertas (`pendiente` y `en_espera`) cuando el viaje se cancela. La oleada que se promueve recibe `vence_en = ahora + OFERTA_TTL_S`. `respondida_en` se completa solo cuando el chofer acepta. Los candidatos de `location` se filtran contra la base antes de crear las ofertas (habilitado, disponible, sin viaje activo ni ventana solapada): es una pista, y la decisión definitiva se toma al aceptar, bajo bloqueo. Las ofertas de un viaje solo se modifican con el viaje bloqueado, y ese bloqueo las protege.

**Búsqueda de un programado.** El worker toma los programados con `busqueda_desde <= ahora` y `busqueda_iniciada_en` nulo, marca el inicio de la búsqueda y crea las ofertas con las mismas oleadas, todo en una transacción (ADR 0006). Los candidatos son los de `location` cerca del origen, habilitados, disponibles y sin una ventana solapada con la del programado. A diferencia de un viaje inmediato, un chofer que está ocupado ahora **sí** puede ser candidato si su viaje termina antes de que empiece la ventana del programado.

**Cancelación simultánea a la aceptación.** Ambas operaciones toman primero el bloqueo del viaje, así que se ejecutan una detrás de otra. Hay exactamente dos resultados definidos:
- **A. Gana la cancelación.** Estado final `cancelado_pasajero`, `chofer_id` nulo. La aceptación responde 409 `VIAJE_NO_DISPONIBLE`.
- **B. Gana la aceptación.** El viaje queda `asignado` y enseguida la cancelación lo pasa a `cancelado_pasajero` conservando `chofer_id` como historia. Ambas responden 200, se notifica al chofer y el chofer queda libre (no hay viaje activo).

Nunca puede quedar un viaje asignado sin pasajero ni un chofer bloqueado sin viaje (I10).

## 5. Política de retención de ubicaciones

- Se guarda en historial como máximo un punto cada `HISTORIAL_MIN_INTERVALO_S` (5 s) por chofer, aunque el chofer envíe cada 2 s. Reduce el volumen cerca de un 60 %. Con envíos cada 2 s, el primero que cumple los 5 s es el tercero: un punto cada 6 s. El instante del último punto guardado se recuerda en memoria del proceso; tras un reinicio, el primer pedido de cada chofer entra siempre.
- El historial se purga pasados `HISTORIAL_RETENCION_DIAS` (7) días con un job que corre una vez cada 24 h desde que arranca el servicio. El temporizador se reinicia con el proceso: un servicio que se reinicia con más frecuencia que eso no purga.
- La distancia real de cada viaje se calcula y se guarda en el propio viaje al finalizar, así el viaje sigue explicándose después de la purga.
- `ultima_ubicacion` tiene una fila por chofer (upsert); una posición más vieja que `UBICACION_TTL_S` se considera vencida y el chofer no aparece como candidato. Un registro con un instante anterior al ya guardado no reemplaza la última posición.

## 6. Esquema SQL

Las migraciones son archivos `NNN_descripcion.sql` por servicio (`src/infra/db/migraciones/`), aplicados por el migrador compartido y registrados en `schema_migrations`. Este es el esquema objetivo.

### identity_db

```sql
CREATE TABLE usuarios (
  id            uuid PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  nombre        text NOT NULL,
  rol           text NOT NULL CHECK (rol IN ('pasajero','chofer','operador','administrador')),
  password_hash text NOT NULL,
  activo        boolean NOT NULL DEFAULT true,
  creado_en     timestamptz NOT NULL DEFAULT now()
);
```

### trips_db

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE choferes (
  usuario_id  uuid PRIMARY KEY,
  nombre      text NOT NULL,
  patente     text NOT NULL,
  modelo      text NOT NULL,
  habilitado  boolean NOT NULL DEFAULT false,
  disponible  boolean NOT NULL DEFAULT false,
  creado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE viajes (
  id                     uuid PRIMARY KEY,
  pasajero_id            uuid NOT NULL,
  chofer_id              uuid REFERENCES choferes(usuario_id),
  estado                 text NOT NULL CHECK (estado IN
    ('programado','solicitado','asignado','chofer_en_camino','en_curso','finalizado',
     'cancelado_pasajero','cancelado_chofer','cancelado_operador','sin_choferes_disponibles')),
  origen_lat             double precision NOT NULL CHECK (origen_lat  BETWEEN -90  AND 90),
  origen_lng             double precision NOT NULL CHECK (origen_lng  BETWEEN -180 AND 180),
  destino_lat            double precision NOT NULL CHECK (destino_lat BETWEEN -90  AND 90),
  destino_lng            double precision NOT NULL CHECK (destino_lng BETWEEN -180 AND 180),
  distancia_est_m        integer NOT NULL CHECK (distancia_est_m > 0),
  duracion_est_s         integer NOT NULL CHECK (duracion_est_s > 0),
  precio_estimado_cent   integer NOT NULL CHECK (precio_estimado_cent >= 0),
  distancia_real_m       integer,
  duracion_real_s        integer,
  precio_final_cent      integer,
  base_tarifa_final      text CHECK (base_tarifa_final IN ('recorrido_real','estimacion')),
  programado_para        timestamptz,
  busqueda_desde         timestamptz,
  busqueda_iniciada_en   timestamptz,
  ventana                tstzrange,
  cancelado_por          text CHECK (cancelado_por IN ('pasajero','chofer','operador')),
  motivo_cancelacion     text,
  creado_en              timestamptz NOT NULL DEFAULT now(),
  asignado_en            timestamptz,
  iniciado_en            timestamptz,
  finalizado_en          timestamptz,
  actualizado_en         timestamptz NOT NULL DEFAULT now(),
  version                integer NOT NULL DEFAULT 1,
  CONSTRAINT viajes_activo_tiene_chofer CHECK (
    estado NOT IN ('asignado','chofer_en_camino','en_curso')
    OR (chofer_id IS NOT NULL AND ventana IS NOT NULL)),
  CONSTRAINT viajes_programado_coherente CHECK (
    estado <> 'programado' OR programado_para IS NOT NULL)
);

CREATE UNIQUE INDEX viajes_un_activo_por_chofer ON viajes (chofer_id)
  WHERE estado IN ('chofer_en_camino','en_curso')
     OR (estado = 'asignado' AND programado_para IS NULL);

ALTER TABLE viajes ADD CONSTRAINT viajes_sin_solapamiento
  EXCLUDE USING gist (chofer_id WITH =, ventana WITH &&)
  WHERE (estado IN ('asignado','chofer_en_camino','en_curso'));

CREATE INDEX viajes_pasajero ON viajes (pasajero_id, creado_en DESC);
CREATE INDEX viajes_chofer   ON viajes (chofer_id, creado_en DESC);
CREATE INDEX viajes_busqueda ON viajes (busqueda_desde) WHERE estado = 'programado';

CREATE TABLE ofertas (
  id            uuid PRIMARY KEY,
  viaje_id      uuid NOT NULL REFERENCES viajes(id),
  chofer_id     uuid NOT NULL REFERENCES choferes(usuario_id),
  orden         integer NOT NULL,
  oleada        integer NOT NULL,
  estado        text NOT NULL CHECK (estado IN ('en_espera','pendiente','aceptada','vencida','cancelada')),
  vence_en      timestamptz,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  respondida_en timestamptz,
  UNIQUE (viaje_id, chofer_id)
);
CREATE INDEX ofertas_vencimiento ON ofertas (vence_en) WHERE estado = 'pendiente';
CREATE INDEX ofertas_chofer_pendientes ON ofertas (chofer_id) WHERE estado = 'pendiente';

CREATE TABLE cobros (
  id         uuid PRIMARY KEY,
  viaje_id   uuid NOT NULL UNIQUE REFERENCES viajes(id),
  monto_cent integer NOT NULL CHECK (monto_cent >= 0),
  estado     text NOT NULL CHECK (estado IN ('aprobado','rechazado')),
  referencia text NOT NULL,
  creado_en  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notificaciones (
  id         uuid PRIMARY KEY,
  usuario_id uuid NOT NULL,
  viaje_id   uuid REFERENCES viajes(id),
  tipo       text NOT NULL,
  mensaje    text NOT NULL,
  leida      boolean NOT NULL DEFAULT false,
  creado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notificaciones_usuario ON notificaciones (usuario_id, creado_en DESC);

CREATE TABLE parametros_tarifa (
  id             integer PRIMARY KEY CHECK (id = 1),
  base_cent      integer NOT NULL CHECK (base_cent >= 0),
  por_km_cent    integer NOT NULL CHECK (por_km_cent >= 0),
  por_min_cent   integer NOT NULL CHECK (por_min_cent >= 0),
  minima_cent    integer NOT NULL CHECK (minima_cent >= 0),
  distancia_max_m integer NOT NULL CHECK (distancia_max_m > 0)
);

CREATE TABLE zonas (
  id             uuid PRIMARY KEY,
  nombre         text NOT NULL,
  centro_lat     double precision NOT NULL CHECK (centro_lat BETWEEN -90  AND 90),
  centro_lng     double precision NOT NULL CHECK (centro_lng BETWEEN -180 AND 180),
  radio_m        integer NOT NULL CHECK (radio_m > 0),
  activa         boolean NOT NULL DEFAULT true,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE idempotencia (
  usuario_id   uuid NOT NULL,
  clave        text NOT NULL,
  huella       text NOT NULL,
  estado       text NOT NULL CHECK (estado IN ('en_proceso','completada')),
  codigo_http  integer,
  respuesta    jsonb,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, clave)
);
```

Valores iniciales de `parametros_tarifa` (seed): base 150000, por km 90000, por minuto 15000, mínima 200000, distancia máxima 50000 m (centavos; equivalen a $1500, $900/km, $150/min, $2000 mínima, 50 km).

Zona inicial (seed, id fijo `00000000-0000-4000-8000-000000000101`): `Resistencia`, centro `-27.4512, -58.9867`, radio 15000 m, activa.

`idempotencia` también existe en `identity_db` (registro de usuarios). El registro es público y no tiene usuario: usa como `usuario_id` el uuid nulo (`00000000-0000-0000-0000-000000000000`).

**Cómo funciona la idempotencia** (middleware compartido):
1. Se calcula `huella = sha256(método + ruta + cuerpo)`.
2. `INSERT ... ON CONFLICT DO NOTHING` reserva `(usuario_id, clave)` en estado `en_proceso`.
3. Si ya existía, primero se compara la huella: con otra huella → 422 `IDEMPOTENCIA_CLAVE_REUTILIZADA`, esté como esté. Con la misma huella: si está `completada` se devuelve la respuesta guardada sin ejecutar nada; si está `en_proceso` (o la reserva desapareció entre el intento y la lectura) → 409 `IDEMPOTENCIA_EN_PROCESO`.
4. Si el handler termina con status < 500 se guarda la respuesta; con 5xx se libera la reserva para permitir el reintento. Se guarda **antes** de enviar la respuesta: si el cliente perdió la conexión y reintenta, encuentra el resultado y no queda trabado en `en_proceso`. Las operaciones con idempotencia responden con `res.json`.
5. Sin la cabecera en una operación que la exige → 400 `CLAVE_IDEMPOTENCIA_REQUERIDA`. La clave se valida con esquema: de 8 a 128 caracteres entre letras, dígitos, `-` y `_`; si no cumple → 400 `VALIDACION_FALLIDA`.
6. Las claves se purgan a las 24 h al arrancar el servicio (`store.purgarVencidas()` en `servidor.js`).

Orden de los middlewares en una ruta: `autenticar` → `requerirRol` → límite de tasa → `validar` → `exigirIdempotencia` → handler. Así un pedido inválido responde 400 sin consumir la clave. El store tiene dos adaptadores con el mismo contrato: `idempotencia-pg` y `idempotencia-memoria`.

### location_db

```sql
CREATE TABLE ultima_ubicacion (
  chofer_id      uuid PRIMARY KEY,
  lat            double precision NOT NULL,
  lng            double precision NOT NULL,
  registrado_en  timestamptz NOT NULL
);

CREATE TABLE historial_ubicaciones (
  id             bigserial PRIMARY KEY,
  chofer_id      uuid NOT NULL,
  lat            double precision NOT NULL,
  lng            double precision NOT NULL,
  registrado_en  timestamptz NOT NULL
);
CREATE INDEX historial_chofer_tiempo ON historial_ubicaciones (chofer_id, registrado_en);
```

## 7. Datos de prueba (seed)

Usuarios (ids fijos, los mismos en `identity_db` y en `trips_db.choferes`):

| Id | Email | Rol | Contraseña |
|---|---|---|---|
| `00000000-0000-4000-8000-000000000001` | `admin@rumbo.test` | administrador | `Admin-2026-Rumbo` |
| `00000000-0000-4000-8000-000000000002` | `operador@rumbo.test` | operador | `Operador-2026-Rumbo` |
| `00000000-0000-4000-8000-000000000011` | `pasajero1@rumbo.test` | pasajero | `Pasajero-2026-Rumbo` |
| `00000000-0000-4000-8000-000000000012` | `pasajero2@rumbo.test` | pasajero | `Pasajero-2026-Rumbo` |
| `00000000-0000-4000-8000-000000000021` … `…0024` | `chofer1@rumbo.test` … `chofer4@rumbo.test` | chofer, habilitados | `Chofer-2026-Rumbo` |
| `00000000-0000-4000-8000-000000000025` | `chofer5@rumbo.test` | chofer, **no** habilitado | `Chofer-2026-Rumbo` |

El seed de `trips` carga en `choferes` esos cinco ids (`…0021` a `…0025`) con `habilitado` en `true` salvo `chofer5` y `disponible` en `false`: cada chofer se declara disponible por la API. Los ids son UUID v4 válidos (el `4` y el `8` marcan versión y variante) porque el token exige que `sub` sea uuid. El seed de cada servicio los inserta con `ON CONFLICT DO NOTHING`, así que correrlo dos veces no duplica nada.

Punto de referencia para las pruebas: centro de Resistencia, Chaco (`lat -27.4512, lng -58.9867`).
