# Módulos de Sebas — Ubicaciones, rendimiento, front y demo

Secuencia: **S1 → S2 → S3**. Sebas es dueño del servicio `location`, de la tarea pesada de la cátedra (500 choferes) y de las mediciones. Antes de cada módulo: `CLAUDE.md`, `docs/arquitectura.md`, `docs/modelo.md`, `docs/api.md`.

---

## S1 — Servicio `location` (semanas 1–3)

**Objetivo.** Recibir ubicaciones, buscar choferes cercanos y calcular recorridos, con la **versión ingenua** de la tarea pesada implementada desde el principio.

**Depende de:** K1 (infraestructura, a partir de la semana 2; la semana 1 se trabaja en dominio puro). **Bloquea a:** D2 (candidatos), K3 (posición), S2.

### Orden de trabajo
1. **Dominio** (`services/location/src/dominio/`):
   - `errores.js`, `ubicacion.js` (valida `lat` −90..90, `lng` −180..180).
   - `distancia.js`: haversine en metros.
   - `grilla.js`: índice espacial en memoria. Celdas de `GRILLA_CELDA_M`; `actualizar(choferId, lat, lng, instante)`, `buscarCercanos(lat, lng, radioM, limite, ahora)` explorando anillos de celdas hasta cubrir el radio, ordenado por distancia, ignorando posiciones vencidas (`UBICACION_TTL_S`), y `posicionDe(choferId)`.
   - `recorrido.js`: distancia acumulada de una lista de puntos.
   - `politica-retencion.js`: decide si un punto entra al historial (a lo sumo uno cada `HISTORIAL_MIN_INTERVALO_S` por chofer) y calcula el corte de purga.
   - Puerto `Ubicaciones` (`registrar`, `cercanos`, `posicion`, `recorrido`, `purgar`) y `Reloj`.
   - Casos de uso: `registrar-ubicacion`, `buscar-candidatos`, `obtener-posicion`, `calcular-recorrido`, `purgar-historial`.
2. **Adaptador en memoria** `ubicaciones-memoria` (usa la grilla y arreglos).
3. **Tests de dominio:** haversine con distancias conocidas, grilla (devuelve los más cercanos primero, respeta radio y límite, ignora vencidos, un chofer que se mueve cambia de celda), retención (muestreo y purga), recorrido.
4. **Adaptador pg ingenuo** `ubicaciones-pg-ingenuo` (**la versión mala a propósito**): `registrar` hace un `INSERT` en el historial y un `UPSERT` en `ultima_ubicacion` por cada pedido, y `cercanos` trae **todas** las filas vigentes y calcula la distancia en JavaScript. Migración `001` con las dos tablas de `docs/modelo.md`.
5. **HTTP** (`infra/http/`): `POST /ubicaciones` (rol chofer, `choferId` siempre del token, rate limit **por usuario**, responde 202) y `GET /interno/candidatos`, `/interno/choferes/:id/posicion`, `/interno/recorrido` (clave interna). Esquemas zod estrictos. `composicion.js` elige adaptador según `UBICACIONES_MODO` (en S1 solo existe `ingenuo`; `memoria` para tests). `servidor.js` con job diario de purga.
6. **Cliente en `trips`:** adaptador `cliente-ubicaciones-http` del puerto `ClienteDeUbicaciones` de Diego (`buscarCandidatos`, `obtenerPosicion`, `obtenerRecorrido`), con el cliente interno de `shared` (timeout `UBICACIONES_TIMEOUT_MS`, `X-Internal-Key`, `X-Request-Id`). Test de contrato: la misma suite contra el adaptador en memoria de `trips` y contra este adaptador apuntando a la app de `location` levantada en el test.

### Tests obligatorios
- **Integración:** registrar y consultar candidatos contra la base real; historial y recorrido correctos; purga.
- **Seguridad:** un pasajero (403) y sin token (401) no pueden publicar ubicaciones; el `choferId` del cuerpo (campo extra) → 400; `lat` 91 o `lng` −181 → 400; `__proto__` en el cuerpo → 400; `/interno/*` sin clave → 401; inyección SQL en `?choferId` → rechazado por validación de uuid; 429 al superar el límite por usuario.
- **Contrato** del puerto `Ubicaciones` (memoria y pg ingenuo, misma suite).

### Criterios de aceptación
- [x] `trips` consigue candidatos reales de `location` con `docker compose up`.
- [x] Ningún archivo de `dominio/` importa `pg` ni Express; cambiar de adaptador es solo `composicion.js` o `UBICACIONES_MODO`.
- [x] ADR 0007 (búsqueda geográfica: grilla en memoria frente a PostGIS y a la versión ingenua, con el costo de cada una) escrito en la semana 3.

---

## S2 — Tarea pesada: simulador, versión final y mediciones (semanas 4–7)

**Objetivo.** Cumplir el bloque 7 de la cátedra con la tarea pesada de este proyecto: recepción masiva de ubicaciones combinada con la búsqueda de candidatos. Se mide la versión ingenua y la final.

**Depende de:** S1, D2 (para asignaciones de punta a punta), K1 (`/metricas`). **Bloquea a:** S3.

### Entregables
1. **Simulador** `tools/simulador` (`npm run simular -- --choferes 500 --intervalo-ms 2000 --duracion-s 180 --viajes-por-min 20`):
   - Firma los JWT con `JWT_SECRET` (no pasa por el login, así no choca con el rate limit).
   - Siembra los choferes en `trips_db` (habilitados y disponibles) con posiciones aleatorias en un radio de 5 km del centro de Resistencia.
   - Cada chofer simulado: envía su ubicación cada 2 s, consulta sus ofertas cada 2 s, acepta con una demora aleatoria de 0,5 a 1,5 s, y recorre `en-camino → iniciar → finalizar` en pocos segundos para volver a estar libre.
   - Pasajeros simulados piden viajes al ritmo indicado y miden el **tiempo hasta la asignación** (desde el `POST /viajes` hasta ver `asignado`) y la latencia del `POST /viajes`.
   - Imprime al final un resumen JSON (percentiles p50, p95 y p99, cantidades, errores).
2. **Adaptador final** `ubicaciones-grilla-lotes` en `location`: `registrar` actualiza la grilla en memoria de inmediato y encola el punto en un buffer; un temporizador cada `HISTORIAL_FLUSH_MS` vacía el buffer con **un solo** `INSERT` multi-fila (`unnest`) al historial y un `UPSERT` en lote a `ultima_ubicacion`; `cercanos` consulta la grilla; al arrancar la grilla se rellena desde `ultima_ubicacion`; `detener()` vacía el buffer antes de cerrar el pool. Estrategia de la cátedra: sacar el trabajo del pedido HTTP y ponerlo en una cola que se procesa aparte.
3. **Protocolo de medición** (`tools/medir/` y `docs/mediciones.md` sección 1), siguiendo el método de `docs/requisitos.md` 6.2:
   - Escenarios: (0) línea de base sin carga de choferes; (1) 500 choferes con `UBICACIONES_MODO=ingenuo`; (2) 500 choferes con `UBICACIONES_MODO=optimizado`. Opcional: repetir con más choferes (por ejemplo 2000) si con 500 la diferencia no se ve.
   - Al menos 30 s sostenidos por corrida (se sugieren 60 s) y **3 corridas por escenario**. Mismo volumen de datos y nada más corriendo en la máquina.
   - Métricas: latencia p50/p95/p99 de `POST /viajes` y de `/health` (con `autocannon`, a concurrencia baja) durante la carga; tiempo hasta la asignación; pedidos por segundo; **lag del event loop** (p99 y máximo) tomado de `GET /metricas` de `location` y de `trips`; memoria `rss`.
   - Los comandos quedan escritos tal cual se ejecutan.
4. **Hipótesis con números escrita y comiteada antes de medir.** Declarar además el objetivo de "tiempo razonable de asignación" que el grupo elige (por ejemplo, p95 ≤ 3 s con choferes que responden en ≤ 1,5 s). Si la hipótesis falla, se documenta igual.

### Tests obligatorios
- **Contrato** del puerto `Ubicaciones` corre también contra `ubicaciones-grilla-lotes` (misma suite que el ingenuo y el de memoria).
- **Integración:** tras registrar N ubicaciones en modo optimizado y esperar un flush, el historial y `ultima_ubicacion` contienen lo esperado (respetando el muestreo); `detener()` no pierde el buffer; el arranque rehidrata la grilla.
- **Seguridad y regresión:** los mismos tests de S1 pasan en ambos modos.

### Criterios de aceptación
- [x] `UBICACIONES_MODO=ingenuo` y `optimizado` intercambiables sin tocar código (solo variable de entorno).
- [x] Con 500 choferes cada 2 s por varios minutos las asignaciones siguen ocurriendo dentro del objetivo declarado (o se documenta con números por qué no).
- [x] Primeras mediciones con tres corridas por escenario para el Control 3 (semana 8).
- [x] ADR 0008 (estrategia de la tarea pesada: cola en memoria con escritura por lotes frente a worker threads, streams y cola externa, con el riesgo de perder hasta un intervalo de historial) escrito en la semana 6.

---

## S3 — Front mínimo, demo y cierre de mediciones (semanas 7–9)

**Objetivo.** Poder mostrar todo el sistema funcionando en la demo con el mínimo de interfaz, y cerrar el informe de mediciones.

**Depende de:** D3 (viajes programados), K3 (SSE), S2. 

### Entregables
1. **Front mínimo** en `web/` (HTML + JavaScript sin frameworks ni build; sin diseño más allá de lo legible; servido por nginx en compose). Un archivo `config.js` arma las URLs de los servicios con `location.hostname` y los puertos, para que el mismo front funcione en `localhost` y en el host del entorno de ataque. Las operaciones que lo exigen envían `Idempotency-Key`. Vistas del núcleo (P1); el alcance completo para la presentación, con mapa, pantalla dividida, observabilidad y gráficos de mediciones, está en `docs/front-demo.md` por prioridades, y lo último se recorta primero:
   - **Login** (guarda el token en memoria de la página) y registro de pasajero/chofer.
   - **Pasajero:** elegir origen y destino de una lista de lugares con nombre (coordenadas exactas plegadas), estimar y pedir viaje, agendar viaje programado, ver el estado en vivo (lee el stream SSE con `fetch`, reconecta si se corta), cancelar, historial y notificaciones.
   - **Chofer:** perfil del vehículo, disponibilidad (al ponerse disponible empieza el envío periódico de la ubicación), dónde está (lista de lugares con nombre), lista de ofertas con "aceptar", y botones para en camino, iniciar y finalizar.
   - **Operador:** lista de viajes en curso y cancelar con motivo.
   - **Administrador:** habilitar choferes, editar la tarifa y editar las zonas (nombre, centro, radio, activa).
   El objetivo es que cada demo de `docs/requisitos.md` 5.8 se pueda mostrar desde la interfaz o desde `demo/`.
2. **Colección de requests** `demo/*.http`, en el orden del guion de la demo: ciclo completo de un viaje; 50 aceptaciones (apunta al comando `npm run test:concurrencia`); cancelación simultánea; oferta que vence con la app del chofer cerrada; intento de ver la ubicación de un viaje ajeno (404); variante B; idempotencia (dos veces la misma clave); 429 por rate limit; variable faltante, SIGTERM con pedido lento, error con correlación en logs y servicio caído detectado en Grafana (comandos escritos por Kevin en K4); carga de 500 choferes con la medición antes y después (apunta a `npm run simular` y `npm run medir:solicitud`).
3. **Cierre de `docs/mediciones.md`:** sección 1 completa (tarea pesada), con hipótesis, entorno, comando exacto, tablas de las tres corridas por escenario (ingenua y final), unidades, conclusión honesta. La sección 2 (carrera) la aporta Diego; Sebas revisa que ambas cumplan el formato de `docs/requisitos.md` 6.2.
4. **Ensayo de clon limpio (semanas 9 y 12):** clonar el repositorio en otra máquina y ejecutar la secuencia del README sin tocar nada más que `.env`; anotar y corregir todo lo que falle.

### Criterios de aceptación
- [x] Ningún archivo de `web/` supera lo necesario para la demo; sin dependencias de terceros. Lo verifica `web/tests/seguridad-web.test.js`.
- [x] Se cumplen los criterios de `docs/front-demo.md` sección 8: P1 completo, sin pedidos a internet, sin secretos y con el texto de la API insertado como texto.
- [x] Todos los pasos del guion de la demo se pueden reproducir con la colección `demo/` (los comandos de Grafana los completa Kevin en `demo/observabilidad.md`, K4).
- [x] `docs/mediciones.md` completo y verificado (los comandos se copian y se ejecutan). La revisión del formato y la comprobación de los comandos están en la sección 3 del informe.
- [ ] El clon limpio funciona en una máquina distinta a la de desarrollo. Falta hacerlo en otra máquina (semanas 9 y 12); el ensayo en un directorio limpio de esta máquina está anotado en el PR.

---

## Después de la semana 9

Semanas 10 a 13: módulo de cierre, `docs/modulos/cierre.md`. Sebas tiene a su cargo el despliegue desde clon limpio en la máquina del entorno, la conservación de logs, las hipótesis de validación y degradación en el ataque, los hallazgos de `location` y del front, las mediciones que un arreglo altere y el clon limpio final. En la defensa debe poder explicar la grilla, el buffer con escritura por lotes, qué mide el lag del event loop y por qué la versión ingenua degrada.
