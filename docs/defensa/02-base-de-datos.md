# 2. La base de datos: dónde está, cómo verla y qué protege

## Dónde está

Rumbo usa **una sola instancia de PostgreSQL 16 que corre dentro de Docker** (servicio `postgres` del `docker-compose.yml`, contenedor `rumbo-app-postgres-1`). Esa instancia tiene **tres bases**, una por servicio, más cuatro bases vacías para los tests:

| Base | Dueño | Para qué |
|---|---|---|
| `identity_db` | `identity` | Usuarios y claves de idempotencia del registro |
| `trips_db` | `trips` | Viajes, ofertas, choferes, cobros, notificaciones, tarifa y zonas |
| `location_db` | `location` | Última ubicación y historial de cada chofer |
| `identity_test`, `trips_test`, `location_test`, `shared_test` | los tests | Los tests las vacían (`TRUNCATE`) al empezar; **nunca** apuntan a las `_db` |

Se crean con `docker/postgres/init.sql`, que solo corre cuando el volumen está vacío. Los datos viven en el volumen de Docker `postgres-datos`: sobreviven a `docker compose down` y se pierden con `docker compose down -v`.

> **Ojo con la confusión más común:** si en tu máquina hay un PostgreSQL instalado en Windows (el de pgAdmin), ese es **otro** servidor y tiene sus propias bases. La base de Rumbo no está ahí: está dentro del contenedor.

## Credenciales y puerto

Salen del `.env` (que se copia de `.env.example`):

| Dato | Valor |
|---|---|
| Usuario | `rumbo` (`POSTGRES_USER`) |
| Contraseña | `rumbo` (`POSTGRES_PASSWORD`) |
| Host | `localhost` |
| Puerto | `5432`, publicado solo en `127.0.0.1`. **Si tu PostgreSQL de Windows ya usa el 5432**, el compose no arranca ("ports are not available"): se resuelve con un `docker-compose.override.yml` local (no se commitea) que mueve Rumbo al `5434`, y las URLs del `.env` apuntan a ese puerto |

Los servicios dentro de Docker no usan nada de esto: se conectan a `postgres:5432` por la red interna.

## Cómo verla

### Opción 1: `psql` dentro del contenedor (no instala nada)

```bash
docker compose exec postgres psql -U rumbo -d trips_db
```

Dentro de `psql`: `\dt` lista las tablas, `\d viajes` muestra la estructura y las restricciones, `\l` lista las bases, `\c identity_db` cambia de base, `\q` sale. Una consulta suelta sin entrar:

```bash
docker compose exec postgres psql -U rumbo -d trips_db -c "SELECT estado, count(*) FROM viajes GROUP BY estado"
```

### Opción 2: pgAdmin (o DBeaver)

Registrar un servidor nuevo con: host `localhost`, puerto `5432` (o `5434` si usás el override), usuario `rumbo`, contraseña `rumbo`. Aparecen `identity_db`, `trips_db` y `location_db`. Las tablas están en `Schemas > public > Tables`. Si ya tenés en pgAdmin tu servidor de Windows, hay que agregar **otro** servidor con estos datos.

### Opción 3: Redis

```bash
docker compose exec redis redis-cli keys "rumbo:trips:*"
```

Después de una estimación aparecen `rumbo:trips:tarifa` y `rumbo:trips:zonas-activas`.

## Qué tiene cada base

### `identity_db`

| Tabla | Columnas importantes | Restricciones |
|---|---|---|
| `usuarios` | `id`, `email`, `nombre`, `rol`, `password_hash`, `activo` | `email` único y siempre en minúsculas (`CHECK`); `rol` solo uno de cuatro (`CHECK`) |
| `idempotencia` | `usuario_id`, `clave`, `huella`, `estado`, `codigo_http`, `respuesta` | `PRIMARY KEY (usuario_id, clave)`: la misma clave dos veces a la vez no puede crear dos filas |

`password_hash` guarda el hash **argon2id**: la contraseña nunca se guarda ni se loguea.

### `trips_db` (la más importante)

| Tabla | Qué guarda | Restricciones que hay que saber |
|---|---|---|
| `choferes` | Perfil del chofer (`nombre`, `patente`, `modelo`), `habilitado` (lo decide el administrador), `disponible` (lo declara el chofer) | `usuario_id` es el mismo id que en `identity_db`. **No existe** una columna "ocupado": se deduce de los viajes activos (invariante I10) |
| `viajes` | Todo el ciclo del viaje: estado, origen y destino, estimación y valores finales, `programado_para`, `ventana`, quién canceló y por qué, `version` | `CHECK` del estado; `viajes_activo_tiene_chofer` (un viaje activo siempre tiene chofer y ventana); `viajes_un_activo_por_chofer` (índice único parcial); `viajes_sin_solapamiento` (`EXCLUDE`) |
| `ofertas` | A qué chofer se le ofreció qué viaje: `orden` por cercanía, `oleada`, `estado`, `vence_en` | `UNIQUE (viaje_id, chofer_id)`; índice parcial `ofertas_vencimiento` que usa el worker |
| `cobros` | El cobro de un viaje: monto, estado y referencia | `viaje_id UNIQUE`: **un solo cobro por viaje**, aunque finalicen dos veces a la vez |
| `notificaciones` | Avisos para pasajero y chofer | — |
| `parametros_tarifa` | La tarifa vigente (`base_cent`, `por_km_cent`, `por_min_cent`, `minima_cent`, `distancia_max_m`) | `id = 1` (`CHECK`): una sola fila. Los importes son **enteros en centavos** |
| `zonas` | Círculos de operación: centro y `radio_m`, `activa` | Coordenadas con `CHECK` de rango |
| `idempotencia` | Igual que en `identity_db` | `PRIMARY KEY (usuario_id, clave)` |

Las tres restricciones de `viajes` son la **segunda línea de defensa** de la carrera principal (ADR 0005 y 0006). El bloqueo `FOR UPDATE` evita que ocurra; si una falla del código lo dejara pasar, la base igual lo rechaza.

La `ventana` de un viaje asignado es `[inicio − margen, inicio + duración estimada + margen]`. Dos viajes del mismo chofer con ventanas que se solapan no pueden coexistir: lo impide el `EXCLUDE USING gist (chofer_id WITH =, ventana WITH &&)`, que necesita la extensión `btree_gist` (la crea la migración).

### `location_db`

| Tabla | Qué guarda | Notas |
|---|---|---|
| `ultima_ubicacion` | Una fila por chofer con su posición más reciente | `chofer_id` es la clave: cada actualización pisa la anterior |
| `historial_ubicaciones` | Puntos del recorrido, con muestreo (no se guarda cada segundo) | Índice `(chofer_id, registrado_en)` para armar el recorrido. Se purga a los `HISTORIAL_RETENCION_DIAS` días (7) |

En el modo `optimizado`, la búsqueda de choferes cercanos **no consulta la base**: usa la grilla en memoria; la base es el respaldo y la fuente del recorrido. Por eso, para ver dónde están los choferes "ahora", la tabla `ultima_ubicacion` solo se actualiza por lotes cada `HISTORIAL_FLUSH_MS` (1 s).

## Datos de prueba (seed)

`npm run setup` (que es `migrar` y `seed`) crea las tablas y carga:

- **`identity_db.usuarios`:** 9 usuarios con ids fijos (`admin`, `operador`, `pasajero1`, `pasajero2`, `chofer1` a `chofer5`). Contraseñas en la tabla de `docs/modelo.md` sección 7 y en el README.
- **`trips_db`:** esos 5 choferes (`chofer5` **no** habilitado), la tarifa y una zona (Resistencia, Chaco, centro `-27.4512, -58.9867`, radio 15 km).
- Es **idempotente**: se puede correr varias veces.

## Consultas útiles para mirar el sistema

Todas se corren con `docker compose exec postgres psql -U rumbo -d <base> -c "<consulta>"`.

```sql
-- trips_db: cuántos viajes hay por estado
SELECT estado, count(*) FROM viajes GROUP BY estado ORDER BY 2 DESC;

-- trips_db: los últimos 5 viajes con su chofer y su precio
SELECT id, estado, chofer_id, precio_estimado_cent, precio_final_cent, creado_en
FROM viajes ORDER BY creado_en DESC LIMIT 5;

-- trips_db: las ofertas de un viaje, en el orden en que se ofrecieron
SELECT orden, oleada, estado, vence_en FROM ofertas WHERE viaje_id = '<id del viaje>' ORDER BY orden;

-- trips_db: ¿algún viaje con más de una oferta aceptada? (debe dar 0 filas con el bloqueo activado)
SELECT viaje_id, count(*) FROM ofertas WHERE estado = 'aceptada' GROUP BY viaje_id HAVING count(*) > 1;

-- trips_db: ¿algún chofer con más de un viaje activo? (debe dar 0 filas)
SELECT chofer_id, count(*) FROM viajes WHERE estado IN ('chofer_en_camino','en_curso') GROUP BY chofer_id HAVING count(*) > 1;

-- trips_db: cobros (uno por viaje finalizado)
SELECT viaje_id, monto_cent, estado, referencia FROM cobros ORDER BY creado_en DESC LIMIT 5;

-- trips_db: la tarifa vigente y las zonas
SELECT * FROM parametros_tarifa;
SELECT nombre, centro_lat, centro_lng, radio_m, activa FROM zonas;

-- trips_db: las claves de idempotencia usadas
SELECT clave, estado, codigo_http, creado_en FROM idempotencia ORDER BY creado_en DESC LIMIT 5;

-- identity_db: usuarios (el hash está, la contraseña no)
SELECT email, rol, activo, left(password_hash, 20) AS hash FROM usuarios ORDER BY rol, email;

-- location_db: última posición de cada chofer y cuánto hace
SELECT chofer_id, lat, lng, now() - registrado_en AS antiguedad FROM ultima_ubicacion;

-- location_db: cuántos puntos de historial hay
SELECT count(*), min(registrado_en), max(registrado_en) FROM historial_ubicaciones;
```

Las dos consultas "debe dar 0 filas" son la forma más directa de **demostrar con la base** que la carrera principal está resuelta. Con `BLOQUEO_VIAJES=off` y la medición de la carrera, la primera devuelve filas (97 de cada 100 viajes quedan con más de una oferta aceptada, ver `docs/mediciones.md` sección 2).

## Migraciones

Hay un migrador propio en `packages/shared/src/db.js`: aplica en orden los archivos `.sql` de la carpeta `migraciones/` de cada servicio y registra cuáles ya aplicó en la tabla `schema_migrations` (con un bloqueo de asesoramiento para que dos procesos no migren a la vez). `/ready` responde 503 mientras falten migraciones. Archivos: `identity` (`001_usuarios.sql`, `002_idempotencia.sql`), `trips` (`001_esquema.sql`), `location` (`001_ubicaciones.sql`). El esquema completo comentado está en `docs/modelo.md` sección 6, y los tests `api-documentada` de cada servicio comprueban que `docs/api.md` coincide con las rutas reales.

## Cómo empezar de cero

```bash
docker compose down -v        # borra los contenedores y el volumen de datos
docker compose up -d --build  # recrea todo; init.sql vuelve a crear las bases
npm run setup                 # migra y carga los datos de prueba
```
