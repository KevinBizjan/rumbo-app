# Registros de decisión de arquitectura (ADR)

Un archivo por decisión: `NNNN-titulo-en-kebab-case.md`, con el formato de `0000-plantilla.md`. Se escriben **en la semana indicada, en el momento de decidir**, con las alternativas que se discutieron de verdad. La cátedra exige como mínimo seis, cada uno con al menos dos opciones con ventajas y desventajas reales; un ADR sin alternativas descartadas no cuenta.

Las decisiones preliminares de la tabla salen del diseño de `docs/arquitectura.md`. Son el punto de partida de la discusión, **no** un ADR ya escrito: cada dueño debe evaluar las alternativas, confirmar o cambiar la decisión, y anotar los participantes.

| N.º | Título esperado de la decisión | Dueño | Semana | Decisión preliminar | Alternativas a comparar |
|---|---|---|---|---|---|
| 0001 | Usamos módulos ESM en todo el proyecto | Kevin | 1–2 | ESM | CommonJS; mezcla con justificación |
| 0002 | Usamos PostgreSQL con SQL directo (`pg`) | Kevin | 2 | SQL directo | Query builder (Knex); ORM (Prisma/Sequelize); dónde queda el SQL visible |
| 0004 | Dividimos en tres servicios con una base cada uno y un paquete compartido | Kevin | 2 | identity, trips, location | Monolito modular; más servicios (notificaciones, cobros); una base compartida; sin paquete `shared` |
| 0010 | Garantizamos la idempotencia con una tabla de claves y reserva previa | Kevin | 2–3 | Tabla `idempotencia` + `INSERT ON CONFLICT` | Clave única en cada tabla de negocio; cache en Redis; sin idempotencia en el cliente |
| 0003 | Autenticamos con JWT HS256 y verificamos el acceso por recurso en los casos de uso | Kevin | 4 | JWT HS256, 404 ante recurso ajeno | Sesiones con cookie; JWT asimétrico (RS256/EdDSA); autorización solo en middleware |
| 0007 | Buscamos choferes cercanos con una grilla en memoria | Sebas | 3 | Grilla en memoria + historial en Postgres | PostGIS con índice GiST; geohash en columna indexada; versión ingenua (traer todo y calcular en JS). Costo de cada una y medición |
| 0005 | Bloqueamos primero el viaje y después el chofer al asignar | Diego | 5–6 | Bloqueo pesimista `FOR UPDATE` en orden fijo + restricciones de base | Control optimista con versión; nivel `SERIALIZABLE` con reintentos; solo restricciones sin bloqueo; cola por viaje. Qué pasa con dos aceptaciones simultáneas y cómo se evita el interbloqueo |
| 0011 | Procesamos el vencimiento de ofertas con un worker que lee la base | Diego | 5–6 | Worker con `SKIP LOCKED` sobre `vence_en` | `setTimeout` por oferta; cola con reintentos (pg-boss/BullMQ); cron externo |
| 0009 | Usamos SSE para el seguimiento en tiempo real | Kevin | 6 | SSE con snapshot al reconectar | WebSocket; polling; long polling. Reconexión y desincronización |
| 0008 | Sacamos la escritura de ubicaciones del pedido con una cola en memoria y lotes | Sebas | 6 | Buffer + flush por lotes | Worker threads; streams; cola externa (Redis/BullMQ). Riesgo de pérdida y cómo se acepta |
| 0006 | Impedimos el solapamiento de viajes de un chofer con una restricción `EXCLUDE` | Diego | 8 | `EXCLUDE` sobre rango de tiempo + verificación de dominio | Verificar solo en la aplicación; bloqueo de agenda del chofer; tabla de bloques de tiempo |
| 0012 | Observamos los servicios con OpenTelemetry y Grafana Cloud | Kevin | 8 | Exportación OTLP directa desde cada servicio, logs con `pino` | Prometheus, Loki y Tempo autoalojados en compose; agente intermedio (Collector/Alloy); dejar solo `/metricas` y los logs actuales. Costo en memoria, cuenta externa y qué pasa sin internet |
| 0013 | Cacheamos la tarifa y las zonas en Redis | Kevin | 9 | Adaptador Redis con TTL que envuelve al de pg | Sin caché (leer la base en cada estimación); caché en memoria del proceso. Invalidación y qué pasa con Redis caído |

Son trece; la cátedra pide seis como mínimo, de los cuales cinco son obligatorios: módulos (0001), persistencia (0002), autenticación y autorización (0003), condición de carrera principal (0005) y tarea pesada (0008). Agregar más ADR es válido si el equipo discutió otra decisión de peso.

## Contenido obligatorio de dos ADR

**ADR 0005: inventario de carreras (bloque 6).** Además del mecanismo de asignación, incluye una tabla con **todas** las operaciones del sistema que pueden entrar en condición de carrera y cómo se resuelve cada una. Como mínimo:

| Operación | Mecanismo esperado |
|---|---|
| Dos choferes aceptan el mismo viaje | Bloqueo del viaje |
| Un chofer acepta dos viajes a la vez | Bloqueo del chofer, índice único parcial |
| El pasajero cancela mientras un chofer acepta | Bloqueo del viaje, dos resultados definidos |
| El worker vence una oferta mientras el chofer la acepta | Bloqueo del viaje, `SKIP LOCKED` |
| Dos programados solapados se asignan al mismo chofer | Bloqueo del chofer, `EXCLUDE` (detalle en ADR 0006) |
| Un programado busca chofer mientras ese chofer acepta un inmediato | Bloqueo del chofer, `EXCLUDE` |
| Dos finalizaciones del mismo viaje (doble cobro) | Bloqueo del viaje, `UNIQUE (viaje_id)` en `cobros` |
| La misma `Idempotency-Key` llega dos veces a la vez | `PRIMARY KEY` de `idempotencia` (detalle en ADR 0010) |
| Dos registros con el mismo email | `UNIQUE` en `usuarios.email` |
| El administrador deshabilita a un chofer mientras acepta | Habilitación leída bajo bloqueo del chofer |

**ADR 0010: inventario de idempotencia (bloque 6).** Incluye la lista de operaciones que crean algo, cobran o disparan un efecto externo, y qué las hace idempotentes:

| Operación | Mecanismo |
|---|---|
| `POST /auth/registro`, `POST /viajes`, `POST /viajes/programados`, `POST /viajes/:id/aceptar`, `POST /viajes/:id/cancelar`, `POST /viajes/:id/finalizar` | `Idempotency-Key` con respuesta guardada |
| `POST /viajes/:id/en-camino`, `POST /viajes/:id/iniciar` | Transición de la máquina de estados bajo bloqueo: repetirla responde `TRANSICION_INVALIDA` sin efecto. No crean, no cobran y no notifican |
| `PUT` y `PATCH` (perfil, disponibilidad, habilitación, tarifa, zonas) | Reemplazan un valor: repetirlos deja el mismo estado |
| `POST /ubicaciones` | Muestra de telemetría: una repetición pisa la última posición y el muestreo del historial la descarta. Exigir clave a 250 pedidos por segundo es el costo que esta tarea busca evitar |

## Índice de ADR escritos

| N.º | Título | Estado |
|---|---|---|
| [0001](0001-modulos-esm.md) | Usamos módulos ESM en todo el proyecto | propuesto |
| [0002](0002-postgresql-con-sql-directo.md) | Usamos PostgreSQL con SQL directo (`pg`) | propuesto |
| [0003](0003-jwt-hs256-y-autorizacion-por-recurso.md) | Autenticamos con JWT HS256 y verificamos el acceso por recurso en los casos de uso | propuesto |
| [0004](0004-tres-servicios-y-paquete-compartido.md) | Dividimos en tres servicios con una base cada uno y un paquete compartido | propuesto |
| [0005](0005-bloqueo-del-viaje-y-despues-del-chofer.md) | Bloqueamos primero el viaje y después el chofer al asignar | propuesto |
| [0006](0006-exclude-para-impedir-el-solapamiento-de-viajes.md) | Impedimos el solapamiento de viajes de un chofer con una restricción `EXCLUDE` | propuesto |
| [0007](0007-grilla-en-memoria-para-buscar-choferes.md) | Buscamos choferes cercanos con una grilla en memoria | propuesto |
| [0008](0008-cola-en-memoria-y-escritura-por-lotes-de-ubicaciones.md) | Sacamos la escritura de ubicaciones del pedido con una cola en memoria y lotes | propuesto |
| [0009](0009-sse-para-el-seguimiento-en-tiempo-real.md) | Usamos SSE para el seguimiento en tiempo real | propuesto |
| [0010](0010-idempotencia-con-tabla-de-claves.md) | Garantizamos la idempotencia con una tabla de claves y reserva previa | propuesto |
| [0011](0011-vencimiento-de-ofertas-con-worker-persistente.md) | Procesamos el vencimiento de ofertas con un worker que lee la base | propuesto |
| [0012](0012-observabilidad-con-opentelemetry-y-grafana-cloud.md) | Observamos los servicios con OpenTelemetry y Grafana Cloud | propuesto |
| [0013](0013-cache-de-tarifa-y-zonas-en-redis.md) | Cacheamos la tarifa y las zonas en Redis | propuesto |
| [0014](0014-tailwind-para-el-front.md) | Estilamos el front con Tailwind CSS y daisyUI | aceptado |
| [0015](0015-mapa-en-vivo-propio-y-posicion-del-chofer-en-operador.md) | Mapa en vivo propio en SVG y posición del chofer en los viajes del operador | aceptado |
| [0016](0016-vue-3-y-vite-para-el-front.md) | Reescribimos el front con Vue 3 y Vite | aceptado |
| [0017](0017-pruebas-e2e-con-playwright-y-carga-con-k6.md) | Pruebas end-to-end con Playwright y de carga con K6 | aceptado |
| [0018](0018-consultas-previas-al-pedido-zonas-y-choferes-cercanos.md) | El pasajero consulta las zonas y los choferes cercanos antes de pedir | aceptado |
| [0019](0019-el-chofer-consulta-su-propio-perfil.md) | El chofer consulta su propio perfil y su estado | aceptado |
| [0020](0020-pruebas-de-componentes-con-vitest.md) | Probamos los componentes del front con Vitest | propuesto |
| [0021](0021-despliegue-con-compose-caddy-y-cd-por-ssh.md) | Desplegamos con Docker Compose, Caddy y un CD por SSH | propuesto |
| [0022](0022-mapa-de-calles-con-teselas-de-openstreetmap.md) | El mapa muestra las calles con teselas de OpenStreetMap | propuesto |
| [0023](0023-comprobante-del-viaje-con-el-cobro.md) | El pasajero y el chofer ven el cobro en el comprobante del viaje | propuesto |
