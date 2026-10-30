# 7. Hoja de comandos

Todo desde la raíz del repositorio. Los comandos de este proyecto son de Node o npm puro (el equipo desarrolla en Windows): sirven igual en PowerShell, `cmd` y Git Bash. Donde se pone una variable de entorno antes del comando (`BLOQUEO_VIAJES=off node ...`), en PowerShell es `$env:BLOQUEO_VIAJES='off'; node ...`.

## npm (raíz)

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala las dependencias exactas del `package-lock.json` |
| `npm run setup` | Migra y carga datos de prueba (`migrar` y `seed`), idempotente |
| `npm run migrar` / `npm run seed` | Solo el esquema / solo los datos |
| `npm test` | **Todos** los tests (unos 3 a 4 minutos; 1156 tests) |
| `npm run test:concurrencia` | Solo las carreras (35 tests, ~45 s) |
| `npm run lint` | ESLint, incluida la regla que protege el dominio |
| `npm run audit` | `npm audit` solo de altas y críticas |
| `npm run dev:identity` / `dev:trips` / `dev:location` | Un servicio en el host con recarga (`--watch`) |
| `npm run start:identity` / `start:trips` / `start:location` | Un servicio en el host, sin recarga |
| `npm run demo:preparar` | **Deja todo listo para presentar**: reinicia con datos limpios (pide que escribas `si`), carga el seed y comprueba servicios, datos y `.env`. Opciones: `-- --sin-borrar` (conserva los datos), `-- --solo-comprobar` (no toca Docker), `-- --si` (no pregunta) |
| `npm run simular` | Simulador de choferes y pasajeros (`-- --choferes 500 --intervalo-ms 2000 --duracion-s 180 --viajes-por-min 20`) |
| `npm run medir:solicitud` | Medición de la tarea pesada (ver `05-demo-y-maquina.md`) |
| `npm run medir:carrera` | Medición de la carrera (`-- --bloqueo off --corridas 3 --viajes 100 --salida ...`) |

## Tests sueltos

```bash
# un archivo
node --env-file=.env --test services/trips/tests/concurrencia/aceptar-50.test.js

# una carpeta (con --test-concurrency=1 porque comparten la base)
node --env-file=.env --test --test-concurrency=1 "services/trips/tests/seguridad/*.test.js"

# solo el dominio de trips: sin base, sin servidor, sin variables de entorno
node --test "services/trips/tests/dominio/**/*.test.js"

# por nombre de test
node --env-file=.env --test --test-name-pattern="50 choferes" services/trips/tests/concurrencia/aceptar-50.test.js
```

## Docker

| Comando | Qué hace |
|---|---|
| `docker compose up -d --build --wait` | Construye y levanta todo, esperando los healthchecks |
| `docker compose ps` | Estado y salud (`healthy`) de los seis servicios |
| `docker compose logs -f trips` | Logs de `trips` en vivo (`--tail 20` para los últimos) |
| `docker compose stop trips` | Detiene un servicio (envía `SIGTERM`: apagado ordenado) |
| `docker compose start trips` | Lo vuelve a levantar |
| `docker compose up -d trips` | Lo recrea (después de cambiar el `.env`) |
| `docker kill rumbo-app-location-1` | Lo mata sin apagado ordenado; Docker lo levanta solo por `restart: unless-stopped` |
| `docker compose down` / `down -v` | Apaga / apaga **y borra los datos** |
| `docker stats` | Memoria y CPU de cada contenedor |
| `docker compose exec postgres psql -U rumbo -d trips_db` | Entra a la base de `trips` |
| `docker compose exec redis redis-cli keys "rumbo:trips:*"` | Mira la caché |

## SQL rápido

```bash
docker compose exec postgres psql -U rumbo -d trips_db -c "SELECT estado, count(*) FROM viajes GROUP BY estado"
docker compose exec postgres psql -U rumbo -d trips_db -c "\d viajes"
docker compose exec postgres psql -U rumbo -d identity_db -c "SELECT email, rol FROM usuarios"
docker compose exec postgres psql -U rumbo -d location_db -c "SELECT count(*) FROM ultima_ubicacion"
```

## Pedidos a mano con `curl`

```bash
# Login (guarda el token)
TOKEN=$(curl -s -X POST localhost:3001/auth/login -H "Content-Type: application/json" \
  -d '{"email":"pasajero1@rumbo.test","password":"<contraseña del README>"}' | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).token")

# Salud
curl localhost:3002/health ; curl localhost:3002/ready

# Estimar (no crea nada)
curl -X POST localhost:3002/viajes/estimacion -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"origen":{"lat":-27.4512,"lng":-58.9867},"destino":{"lat":-27.465,"lng":-58.97}}'

# Pedir un viaje (la Idempotency-Key es obligatoria)
curl -X POST localhost:3002/viajes -H "Authorization: Bearer $TOKEN" -H "Idempotency-Key: $(node -pe 'crypto.randomUUID()')" \
  -H "Content-Type: application/json" -d '{"origen":{"lat":-27.4512,"lng":-58.9867},"destino":{"lat":-27.465,"lng":-58.97}}'

# Seguimiento en tiempo real (SSE)
curl -N -H "Authorization: Bearer $TOKEN" localhost:3002/viajes/<id>/eventos

# Métricas internas (con la clave interna del .env)
curl -H "X-Internal-Key: <INTERNAL_API_KEY>" localhost:3002/metricas
```

## Qué mirar en un log

Cada línea es JSON. Para seguir un pedido: buscar su `idPedido` (o el `idCorrelacion` que devolvió un error):

```bash
docker compose logs trips | findstr <idCorrelacion>      # PowerShell / cmd
docker compose logs trips | grep <idCorrelacion>         # Git Bash
```

Campos: `tiempo`, `nivel` (`debug`, `info`, `warn`, `error`), `mensaje`, `servicio`, `idPedido`, `usuarioId`, `trace_id`, `span_id`, y los propios del evento. `Pedido terminado` trae `metodo`, `ruta`, `estado` y `duracionMs`.

## Git y entrega

| Comando | Para qué |
|---|---|
| `git log --oneline --author=<nombre>` | Qué commits son de cada uno (la defensa pregunta por los propios) |
| `git blame -w <archivo>` | Quién escribió cada línea |
| `git tag` | `congelado` y `entrega-final` |
| `gh pr list --state all` | Los pull requests y su estado |
| `gh pr checks <n>` | El CI de un PR |

## Variables de entorno que se tocan en las demos

| Variable | Valor normal | En la demo | Para qué |
|---|---|---|---|
| `BLOQUEO_VIAJES` | `on` | `off` | Mostrar la carrera sin protección |
| `COBRO_DEMORA_MS` | `0` | `5000` | Pedido lento para el apagado ordenado |
| `OFERTA_TTL_S` / `OLEADA_TAMANO` | `20` / `3` | `10` / `1` | Que la oferta venza rápido |
| `PROGRAMADO_ANTELACION_MIN` / `PROGRAMADO_MIN_ANTICIPACION_MIN` | `30` / `60` | `2` / `4` | Variante B en minutos |
| `UBICACIONES_MODO` | `ingenuo` | `optimizado` | Versión de la tarea pesada de `location` |
| `OTEL_SDK_DISABLED` | `true` | `false` | Enviar telemetría a Grafana |
| `LOGIN_LIMITE` | `5` | — | Cuántos logins por minuto por IP |
| `LOG_LEVEL` | `info` | `debug` | Más detalle |

Cada cambio en el `.env` requiere recrear el servicio: `docker compose up -d <servicio>`.
