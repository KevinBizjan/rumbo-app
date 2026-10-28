# Módulos de Diego — Núcleo de viajes y concurrencia

Secuencia: **D1 → D2 → D3**. Diego es dueño del servicio `trips`, del problema central (asignación) y de la variante B. Antes de cada módulo: `CLAUDE.md`, `docs/arquitectura.md`, `docs/modelo.md`, `docs/api.md`.

---

## D1 — Dominio y base de `trips` (semanas 1–3)

**Objetivo.** Dejar `trips` funcionando de punta a punta para un viaje ya asignado: estimar, solicitar, cancelar, avanzar estados, finalizar con cobro simulado y perfil del chofer. Sin ofertas todavía (D2).

**Depende de:** K1 (a partir de la semana 2 para infraestructura; la semana 1 se trabaja en dominio puro). **Bloquea a:** D2, K3.

### Orden de trabajo
1. **Dominio** (`services/trips/src/dominio/`):
   - `errores.js`: `ErrorDeDominio` y subclases con `codigo` (los de `docs/api.md` sección 1 que corresponden).
   - `viaje.js`: entidad con la máquina de estados de `docs/modelo.md` sección 2. Métodos `cancelar(actor)`, `marcarEnCamino`, `iniciar`, `finalizar` y `asignar` (este último lo usa D2). Toda transición inválida lanza `TRANSICION_INVALIDA`.
   - `tarifa.js`: `calcularTarifa(params, { distanciaM, duracionS })` y `validarDistanciaMaxima`, enteros y redondeo de `docs/modelo.md` sección 4.
   - `chofer.js` y `oferta.js` (entidades simples).
   - `ventana.js`: cálculo de la ventana de un viaje y `seSolapan(a, b)` (D3 lo reutiliza).
   - `distancia.js` (haversine en metros) y `zona.js`: `contiene(zona, punto)` y `algunaContiene(zonas, punto)` sobre las zonas activas (`docs/modelo.md` sección 4).
2. **Puertos** (`dominio/puertos/`, JSDoc): `UnidadDeTrabajo`, `RepositorioViajes` (con `bloquearPorId`), `RepositorioChoferes` (con `bloquearPorId`), `RepositorioOfertas`, `RepositorioParametros`, `RepositorioZonas` (`listar`, `listarActivas`, `guardar`), `ClienteDeUbicaciones` (`buscarCandidatos`, `obtenerPosicion`, `obtenerRecorrido`; Sebas implementa el adaptador HTTP en S1), `CalculadorDeRuta`, `PasarelaDeCobro`, `Notificador`, `PublicadorDeEventos`, `Reloj`.
3. **Adaptadores en memoria** para todos los puertos, incluida una `UnidadDeTrabajo` en memoria con mutex.
4. **Casos de uso** (`dominio/casos-de-uso/`): `estimar-viaje` (valida origen ≠ destino, origen dentro de una zona activa y distancia máxima), `solicitar-viaje` (en D1 crea el viaje `solicitado` con las mismas validaciones de la estimación; la búsqueda la agrega D2), `obtener-viaje`, `cancelar-viaje`, `marcar-en-camino`, `iniciar-viaje`, `finalizar-viaje` (calcula recorrido real vía `ClienteDeUbicaciones`, fallback a estimación con `baseTarifaFinal = 'estimacion'`, registra cobro por la pasarela dentro de la misma transacción; si la pasarela falla se deshace todo y lanza `SERVICIO_NO_DISPONIBLE`), `guardar-perfil-chofer`, `cambiar-disponibilidad`.
5. **Tests de dominio** (sin HTTP ni base): cada transición válida e inválida (tabla), tarifa con casos concretos (distancia 0 → mínima; supera el máximo → error al solicitar; redondeo; estimación igual a final con los mismos datos), zonas (punto dentro, en el borde y fuera; zona inactiva no cuenta; origen fuera → `FUERA_DE_ZONA`), finalizar registra cobro una vez, finalizar con la pasarela caída deja el viaje `en_curso` y sin cobro, cancelar según actor.
6. **Migración `001`** de `trips_db` con **todo el esquema** de `docs/modelo.md` sección 6 (choferes, viajes con `CHECK`, índice único parcial y `EXCLUDE`, ofertas, cobros, notificaciones, parámetros, zonas, idempotencia).
7. **Adaptadores pg**: repositorios, `uow-pg` (una transacción por `ejecutar`, repositorios ligados al cliente, `bloquearPorId` con `FOR UPDATE`), traducción de errores `23505` y `23P01` a `CHOFER_OCUPADO`.
8. **Adaptadores externos simples:** `ruta-haversine` (×1.3, 30 km/h; usa `dominio/distancia.js`), `cobro-simulado` (aprueba siempre y espera `COBRO_DEMORA_MS` con un temporizador asíncrono de `node:timers/promises`), `notificador-pg` (inserta en `notificaciones` y loguea), `reloj-sistema`, `eventos-emitter` (lo completa Kevin en K3).
9. **HTTP** (`infra/http/`): rutas de `docs/api.md` 4.1 y 4.2 (menos ofertas, aceptar, programados, seguimiento y eventos), esquemas zod estrictos, mapa de errores → HTTP, `composicion.js`, `servidor.js`, `config.js`, `scripts/seed.js` (choferes con los mismos ids que `identity`, parámetros de tarifa iniciales y la zona inicial de `docs/modelo.md` sección 6). Los endpoints de administración de tarifa y zonas los agrega Kevin en K3 sobre estos puertos.
10. **Tests de integración y contrato:** flujo completo `asignado → chofer_en_camino → en_curso → finalizado` con cobro (el viaje `asignado` se prepara insertándolo por el repositorio); la misma suite de contrato para `RepositorioViajes` y `RepositorioChoferes` en memoria y en pg; la base rechaza dos viajes activos del mismo chofer y ventanas solapadas (se prueba insertando por SQL).

**Criterios de aceptación.**
- [ ] `npm test` de `trips` verde; el dominio corre sin base ni servidor.
- [ ] Reemplazar `notificador-pg` por `notificador-memoria` toca solo `composicion.js`.
- [ ] `docs/modelo.md` y `docs/api.md` coinciden con el código.
- [ ] Control 2 (semana 5): flujos principales demostrables.

---

## D2 — Ofertas, asignación y carreras (semanas 4–6)

**Objetivo.** Resolver el **problema central**: un viaje se asigna a un solo chofer y un chofer tiene un solo viaje activo, bajo carga concurrente y con cancelaciones simultáneas.

**Depende de:** D1, K1 (idempotencia), S1 (adaptador HTTP de candidatos). **Bloquea a:** D3, S2.

### Entregables
1. **Búsqueda y ofertas** (`dominio/casos-de-uso/iniciar-busqueda.js`): obtener candidatos de `ClienteDeUbicaciones`, **filtrarlos contra la base** (habilitado, disponible, sin viaje activo ni ventana solapada), conservar el orden por distancia, crear ofertas por oleadas según `docs/modelo.md` sección 4. `solicitar-viaje` invoca la búsqueda **antes** de abrir la transacción de inserción (sin llamada de red dentro de la transacción) y luego inserta viaje y ofertas juntos. Sin candidatos, o `location` caído (falla cerrado, se registra) → `sin_choferes_disponibles`.
2. **Aceptar oferta** (`aceptar-oferta.js`): dentro de `uow.ejecutar`: bloquear viaje, bloquear chofer (orden fijo), validar oferta pendiente y vigente, chofer habilitado y sin viaje activo, asignar (calcula la ventana), marcar la oferta aceptada y cancelar las demás. Publica el evento y notifica.
3. **Vencimiento sin cliente** (`procesar-ofertas-vencidas.js` + `infra/db/worker-ofertas.js`): el worker selecciona **viajes** con ofertas vencidas (`FOR UPDATE SKIP LOCKED`, `ORDER BY id`), marca vencidas, promueve la siguiente oleada o pasa a `sin_choferes_disponibles` y notifica. Arranca en `servidor.js` con `WORKER_INTERVALO_MS` y se detiene en `detener()`. Cada ciclo captura y registra su error y el worker sigue con el siguiente.
4. **Cancelación simultánea** según los dos resultados de `docs/modelo.md` sección 4: la cancelación bloquea primero el viaje (mismo orden), cancela ofertas y libera al chofer sin tocar ningún flag (no existe).
5. **Ofertas del chofer**: `GET /choferes/yo/ofertas` con solo ofertas pendientes y vigentes.
6. **Idempotencia** con el middleware de K1 en `POST /viajes`, `/aceptar`, `/cancelar` y `/finalizar` (y rate limit en `POST /viajes`).
7. **Modo sin bloqueo** `BLOQUEO_VIAJES=off`: `composicion.js` inyecta un repositorio cuyo `bloquearPorId` es una lectura simple. Solo para medir la carrera y para la defensa; imprime advertencia. Además la aceptación debe usar un `guardar` que escriba por id (sin condición de versión), para que el fallo sin bloqueo sea visible.

### Tests obligatorios
- **Dominio (memoria):** oleadas (la segunda se promueve al vencer la primera), agotamiento → `sin_choferes_disponibles`, oferta vencida no se acepta, chofer no habilitado no acepta, chofer con viaje activo no acepta otro.
- **`tests/concurrencia/aceptar-50.test.js`:** un viaje con 50 ofertas `pendiente` a 50 choferes distintos; 50 `POST /aceptar` simultáneos (Promise.all). Se verifica: **exactamente 1** respuesta 200 y 49 con `409 VIAJE_NO_DISPONIBLE`; en la base, un solo `chofer_id` y una sola oferta `aceptada`.
- **`cancelar-vs-aceptar.test.js`:** N rondas (≥ 20) de cancelar y aceptar en paralelo. En cada ronda el estado final es exactamente uno de los dos resultados definidos (A o B), sin viajes `asignado` sin pasajero y sin choferes con un viaje activo ajeno a un viaje terminal.
- **`chofer-un-viaje.test.js`:** un chofer con dos viajes ofertados los acepta a la vez → uno 200 y otro `CHOFER_OCUPADO`; un chofer con viaje activo no puede aceptar otro.
- **`sin-interbloqueo.test.js`:** muchos choferes y pocos viajes, aceptaciones y cancelaciones cruzadas en paralelo; ninguna respuesta 500 ni error `40P01`.
- **`idempotencia.test.js`:** `POST /viajes` dos veces con la misma clave → un solo viaje; 10 simultáneas con la misma clave → un solo viaje; aceptar, cancelar y finalizar igual (un solo cobro, una sola notificación de cancelación).
- **Worker (integración):** un ciclo que falla queda registrado y el ciclo siguiente se ejecuta ("el worker sigue después de un ciclo fallido").
- **Vencimiento sin cliente (integración):** con `OFERTA_TTL_S` bajo o reloj inyectado, sin ninguna llamada del chofer la oferta vence y el viaje pasa a la siguiente oleada y luego a `sin_choferes_disponibles`.
- **Seguridad:** un chofer sin oferta no puede aceptar (404 `NO_ENCONTRADO`, igual que un viaje que no existe; `OFERTA_INVALIDA` queda para una oferta vencida, resuelta o en espera); un pasajero no puede aceptar (403).

### Criterios de aceptación
- [ ] Los tests de `tests/concurrencia/` pasan repetidos 10 veces seguidas sin fallar.
- [ ] Con `BLOQUEO_VIAJES=off` el test de 50 aceptaciones **falla** (más de una respuesta 200); con `on` pasa. Es la predicción de la defensa.
- [ ] Ninguna operación toma el bloqueo del chofer antes que el del viaje.
- [ ] ADR 0005 (asignación: qué se bloquea, en qué orden, por qué no hay doble asignación ni interbloqueo) y ADR 0011 (vencimiento de ofertas con worker persistente) escritos. El ADR 0005 incluye el inventario de todas las operaciones con condición de carrera (`docs/adr/README.md`). Control 3 (semana 8).

---

## D3 — Viajes programados (variante B) y medición de la carrera (semanas 7–9)

**Objetivo.** Implementar **nuestra variante obligatoria** con sus dos carreras propias y medir la condición de carrera principal.

**Depende de:** D2. **Bloquea a:** S3 (front y demo).

### Alcance de la variante B (`docs/requisitos.md` 5.7)
1. **Agendar:** `POST /viajes/programados` (idempotente, con rate limit). Aplica las mismas validaciones de la estimación (incluida la zona) y valida `programadoPara` entre `ahora + PROGRAMADO_MIN_ANTICIPACION_MIN` y 30 días, calcula `busqueda_desde = programado_para − PROGRAMADO_ANTELACION_MIN`. Estado `programado`.
2. **Búsqueda con antelación** (`iniciar-busqueda-programados.js` + `infra/db/worker-programados.js`): el worker toma con `SKIP LOCKED` los programados con `busqueda_desde <= ahora` y `busqueda_iniciada_en` nulo, marca la búsqueda, busca candidatos **cuya agenda no tenga ventanas solapadas** y crea ofertas con la misma lógica de oleadas de D2. La búsqueda y la creación de ofertas ocurren en una sola transacción (bajo volumen; se documenta en el ADR).
3. **Asignación:** reutiliza `aceptar-oferta`, ahora con la ventana `[programado_para − margen, programado_para + duración + margen]`. La restricción `EXCLUDE` es la red de seguridad; el dominio verifica antes y devuelve `CHOFER_OCUPADO`.
4. **No pisar viajes en curso:** un chofer con un viaje inmediato activo no puede recibir un programado cuya ventana se solape con la de ese viaje, y un chofer con un programado asignado no puede aceptar un viaje inmediato cuya ventana se solape con él.
5. **Aviso con antelación:** si no hay candidatos o se agotan las oleadas, el viaje pasa a `sin_choferes_disponibles` y se notifica al pasajero en ese momento (≥ `PROGRAMADO_ANTELACION_MIN` antes de la hora pedida). `GET /notificaciones`.
6. **Cancelar un programado** (pasajero, antes de asignarse o ya asignado) y **en-camino** de un programado solo desde `programado_para − PROGRAMADO_INICIO_ANTICIPACION_MIN`.

### Carreras propias (obligatorias, con test)
- **(a)** Dos viajes programados con ventanas solapadas se ofrecen al mismo chofer y este los acepta a la vez → exactamente uno se asigna, el otro responde `CHOFER_OCUPADO` y queda ofertable a otro chofer.
- **(b)** Un programado empieza su búsqueda mientras el chofer candidato acepta un viaje inmediato cuya ventana se solapa → exactamente uno gana; el otro recibe rechazo claro; el chofer nunca queda con ventanas solapadas.

### Tests obligatorios
- **Dominio:** `seSolapan` (bordes: contiguas, contenidas, iguales), validación de fecha (muy cercana, muy lejana), construcción de ventana, aviso cuando no hay candidatos, transición `programado → asignado`, guardas de `en-camino`.
- **Integración con reloj controlado:** agendar → avanzar el reloj hasta `busqueda_desde` → el worker crea ofertas → un chofer acepta → viaje `asignado` con ventana; y el caso sin choferes → notificación con antelación.
- **Concurrencia:** `programados-solapados.test.js` (a), `programado-vs-inmediato.test.js` (b), y un intento por la API de asignar dos programados solapados al mismo chofer → rechazado. En todos se verifica el dato final: ningún chofer con ventanas solapadas (consulta SQL de verificación).
- **Seguridad:** un pasajero no ve ni cancela el programado de otro; `programadoPara` inválido → 422.

### Medición de la carrera principal (`docs/mediciones.md`, sección 2)
- Script `tools/medir/carrera.js` (`npm run medir:carrera`): 50 aceptaciones simultáneas sobre un mismo viaje, repetidas en 100 viajes, con `BLOQUEO_VIAJES=off` y `on`.
- **Hipótesis con números escrita y comiteada antes de medir** (por ejemplo: sin bloqueo se producirán entre 2 y 50 aceptaciones exitosas por viaje; con bloqueo exactamente 1 en los 100 viajes, y el p95 de la aceptación no supera X ms).
- Métricas: aceptaciones exitosas por viaje (distribución), p50/p95/p99 de `aceptar`, pedidos por segundo, lag del event loop (p99 y máximo, de `GET /metricas` de `trips`) y memoria. Tres corridas por escenario. Entorno y comando exactos en el informe.

### Criterios de aceptación
- [ ] La variante B funciona de punta a punta y se demuestra en menos de cinco minutos.
- [x] Los tests de concurrencia (a) y (b) pasan 10 veces seguidas.
- [x] ADR 0006 (solapamiento de ventanas con `EXCLUDE` frente a verificar en la aplicación o con bloqueo de agenda) escrito.
- [x] Sección 2 de `docs/mediciones.md` completa con hipótesis previa, tabla y conclusión honesta.

---

## Después de la semana 9

Semanas 10 a 13: módulo de cierre, `docs/modulos/cierre.md`. Diego tiene a su cargo los tests de concurrencia en la máquina del entorno, el procedimiento de recuperación, las hipótesis de consistencia en el ataque (doble asignación, doble cobro, reintentos), los hallazgos de consistencia y la revisión final de idempotencia. En la defensa debe poder explicar el orden de bloqueos, predecir qué pasa con `BLOQUEO_VIAJES=off` y justificar el ADR 0005 frente a la alternativa descartada.
