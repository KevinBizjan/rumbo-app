# 0. Guion de la presentación: qué mostrar, dónde y en qué orden

**Este es el único documento que abrís el día de la presentación y en cada ensayo.** Todo lo demás de la carpeta es para estudiar. Cada paso de acá se probó de verdad (clic por clic en el navegador y comando por comando en la terminal) y los resultados que se describen son los que se vieron.

## 1. Cómo se organiza esta carpeta (qué es qué)

| Archivo | Es... | Cuándo se usa |
|---|---|---|
| **`00-guion-de-presentacion.md` (este)** | **El guion**: qué hacer, en qué pantalla, qué se ve, qué decir | **La presentación y los ensayos** |
| `01` a `04` | **Teoría** para estudiar: qué es Rumbo, la base de datos, los módulos, los tests | Antes, en casa. No se "muestran" |
| `05-demo-y-maquina.md` | Referencia técnica de la demo y la lista de la máquina | Preparar la máquina |
| `06-defensa.md` | **Respuestas** a las preguntas del docente (predicción, diagnóstico, modificación, ADR) | Estudiar y responder cuando te pregunten |
| `07-comandos.md` | Hoja de comandos | Consulta |

## 2. Qué va a pasar ese día: dos cosas distintas

1. **La demo (lo que mostramos).** La cátedra pide ver, con el sistema corriendo, siete demostraciones y los bloques de operación (`requisitos.md` 5.8). **Esto es lo que ordena este guion.**
2. **La defensa oral (lo que nos preguntan).** El docente elige a uno de los tres y le pregunta: qué pasa si..., encontrá este error, hacé este cambio, defendé esta decisión. Se responde con lo que se estudió en `06`. Puede pedirte que corras algo del sistema en ese momento: por eso todo el sistema tiene que estar corriendo en tu máquina.

## 3. Qué es "localhost" y qué se abre en cada lugar

**Rumbo corre en tu propia computadora, dentro de Docker. No hace falta internet.** `localhost` significa "esta misma computadora". Se usan **tres lugares**:

| Lugar | Para qué | Qué se abre |
|---|---|---|
| **Navegador** (Chrome, Edge) | Es **la app que se ve**: pantallas de pasajero, chofer, operador y administrador, y las pantallas de demo | **`http://localhost:8080`** (se escribe en la barra de direcciones) |
| **Terminal** (PowerShell en la carpeta del repo) | Para lo que no tiene pantalla: **los tests**, apagar y prender servicios, ver los logs | Se escriben comandos y se lee la salida |
| **Editor** (VS Code con el repo abierto) | Para mostrar el **código** y el **SQL** cuando preguntan "¿dónde está eso?" | Archivos del repo |

Las direcciones `localhost:3001`, `3002` y `3003` son las "APIs" de cada servicio. **No se abren en el navegador**: las usa la app del puerto 8080 por detrás.

**¿Y los tests?** Son programas que prueban el sistema solos. No tienen pantalla: se corren **en la terminal** y escriben una lista de `✔` (pasó) y `✖` (falló). Mostrarlos significa correr el comando y leer esa lista.

## 4. Antes de empezar (15 minutos antes)

### 4.1 Dejar el sistema limpio (un solo comando)

Si vas a cambiar el `.env` (sección 4.2), hacelo **antes** de este paso. En la terminal, dentro de la carpeta del repositorio:

```powershell
npm run demo:preparar
```

El comando **borra los datos viejos** (así no aparecen viajes de pruebas anteriores ni los 500 "choferes simulados"), por eso te pide que escribas `si`. Después levanta todo, carga los datos de prueba y comprueba. Al final tiene que decir **`Listo para presentar`**:

```
[ok]    Servicios de Docker (6 de 6 sanos)
[ok]    identity responde /health y /ready
[ok]    trips responde /health y /ready
[ok]    location responde /health y /ready
[ok]    web responde /
[ok]    Datos de prueba cargados (usuarios, choferes, tarifa y zona)
[ok]    Valores del .env para la demo
Listo para presentar.
```

- Una línea `[aviso]` no impide presentar: te avisa de un valor del `.env` que no es el de la demo (por ejemplo, `PROGRAMADO_ANTELACION_MIN=30`, que haría esperar una hora en la escena 6).
- Una línea `[falla]` dice qué servicio o qué dato no está bien. Corregilo y volvé a correr el comando.
- **Justo antes de empezar**, corré `npm run demo:preparar -- --solo-comprobar`: no toca Docker ni los datos y confirma que todo sigue sano.
- Si no querés borrar los datos: `npm run demo:preparar -- --sin-borrar`.
- Si el script no anduviera, lo que hace por dentro son estos cuatro comandos: `docker compose down -v`, `docker compose up -d --build --wait`, `npm run setup` y `docker compose ps` (los seis servicios en `healthy`).
- Si el puerto 5432 está ocupado por otro Postgres (el de Windows), ver `02-base-de-datos.md`.

### 4.2 Valores del `.env` para la demo

Abrí el archivo `.env` (en la raíz del repo) y verificá estas líneas. **Cada vez que cambies algo del `.env`, ejecutá `docker compose up -d trips`** (o el servicio que corresponda) para que lo tome.

| Línea | Valor para la demo | Por qué |
|---|---|---|
| `UBICACIONES_MODO` | `optimizado` | Es la versión final de la tarea pesada (en `.env.example` viene `ingenuo`) |
| `PROGRAMADO_ANTELACION_MIN` | `2` | La variante B se ve en minutos y no en una hora |
| `PROGRAMADO_MIN_ANTICIPACION_MIN` | `4` | Idem (tiene que ser mayor que el anterior) |
| `OFERTA_TTL_S` y `OLEADA_TAMANO` | `20` y `3` (normales) | Solo se cambian en la escena 8 |
| `COBRO_DEMORA_MS` | `0` (normal) | Solo se cambia en la escena 11 |

### 4.3 Armar el navegador: tres pestañas

1. Abrí **tres pestañas** con `http://localhost:8080`: **A = Pasajero**, **B = Chofer**, **C = Operador / pantallas extra**.
2. **En cada pestaña**, en el bloque "Accesos rápidos (modo demo)", escribí las cuatro contraseñas de prueba (están en el README y en `docs/modelo.md` sección 7):

| Campo | Contraseña |
|---|---|
| administrador | `Admin-2026-Rumbo` |
| operador | `Operador-2026-Rumbo` |
| pasajero | `Pasajero-2026-Rumbo` |
| chofer | `Chofer-2026-Rumbo` |

   **Se guardan solo en esa pestaña**: si cerrás la pestaña, hay que volver a escribirlas.
3. Pestaña A: botón **Pasajero 1**. Pestaña B: botón **Chofer 1**. Pestaña C: botón **Operador**.
4. Arriba de cada pantalla hay un menú: **Inicio, Mi pantalla, Escenario, Observabilidad, Mediciones**.

La barra derecha de cada pantalla es la **"Consola de requests"**: muestra cada llamada (método, ruta, estado, milisegundos, la clave de idempotencia y el `id` de correlación). Hacer clic en una línea abre el detalle.

### 4.4 Reglas que evitan los problemas más comunes

- **La oferta al chofer dura 20 segundos.** Cuando se pide un viaje, tené **la pestaña del chofer a la vista** y apretá "Aceptar" enseguida. Si se vence, el viaje queda sin chofer y se pide otro.
- **El login permite 5 intentos por minuto por IP.** La "ráfaga de logins" de la escena 12 bloquea el login **un minuto**: dejala **para el final**.
- **Si un viaje queda trabado**, en la pantalla del Operador se cancela con un motivo.
- **Antes de empezar**, probá que `http://localhost:8080` muestre las cuatro tarjetas (identity, trips, location, web) en "listo".

---

## 5. El guion, escena por escena

Cada escena tiene: dónde se hace, los pasos exactos, **qué se ve** y **qué se dice**. Los tiempos son aproximados.

### Escena 0: apertura (1 min)

**Dónde:** terminal y navegador.

1. Terminal: `docker compose ps`. **Se ve:** seis servicios `healthy`.
2. Navegador, pestaña A, `http://localhost:8080`. **Se ve:** "Estado de los servicios" con identity, trips, location y web en "listo" y su tiempo de respuesta.

**Se dice:** "Rumbo es una plataforma de viajes hecha de tres servicios: `identity` (usuarios y login), `trips` (todo el viaje) y `location` (ubicaciones de los choferes). Todo arrancó con un solo comando y está sano."

### Escena 1: ciclo completo de un viaje con seguimiento en vivo (3 min)

**Dónde:** pestaña A (pasajero) y pestaña B (chofer), una al lado de la otra si se puede.

1. **Pestaña B (Chofer 1):** botón **Ponerme disponible**. Tildá **"Envío periódico cada 2 s"** (así el chofer manda su ubicación). **Se ve:** "Estás disponible" y "Ubicación enviada".
2. **Pestaña A (Pasajero 1):** botón **Estimar**. **Se ve:** el precio y el tiempo estimados.
3. **Pestaña A:** botón **Pedir ahora**. **Se ve:** en "Mi viaje" el estado **Buscando chofer** y "Conexión en vivo: conectado".
4. **Pestaña B:** en **Ofertas** aparece el viaje con una cuenta regresiva. Apretá **Aceptar**. **Se ve:** "Aceptaste el viaje ..." y el viaje en "Viaje actual".
5. **Pestaña A:** cambia sola a **Chofer asignado** (es el seguimiento en tiempo real, sin recargar) y la **Línea de tiempo** suma la hora.
6. **Pestaña B:** botones **En camino**, **Iniciar** y **Finalizar**, uno por uno. Mirá la pestaña A después de cada uno.
7. **Pestaña A:** estado **Finalizado**, con **"Precio estimado" frente a "Precio final ... (base: recorrido real)"** y el mapa con origen, destino y chofer.

**Se dice:** "El pasajero pide el viaje y `trips` le pide a `location` los choferes cercanos. El chofer acepta y el pasajero lo ve al instante: es SSE, un canal que queda abierto. Al finalizar se calcula el precio con el recorrido real y se cobra en la misma transacción que el cambio de estado." Señalá la consola de la derecha: "cada llamada queda registrada con su id de correlación".

**Si falla:** si la oferta se venció, apretá **Pedir ahora** de nuevo y acepta más rápido.

### Escena 2: 50 aceptaciones simultáneas (3 min)

**Dónde:** primero el navegador (1 min) y después la terminal (2 min).

**Parte 1: en la web.**

1. Pestaña C: menú **Escenario**. Botón **Preparar**. **Se ve:** "Sesiones iniciadas y choferes disponibles cerca del origen".
2. En la tarjeta del pasajero: **Pedir viaje**. **Se ve:** "Buscando chofer", y los **tres choferes** con la oferta y su cuenta regresiva.
3. Botón **Aceptar a la vez** (arriba, rápido, antes de que venzan). **Se ve** en "Resultados": **"Aceptar a la vez: 1 gana, 2 pierden"**, con `200 ok` para uno y **`409 VIAJE_NO_DISPONIBLE`** para los otros dos.

**Parte 2: en la terminal (el test de 50).**

```powershell
node --env-file=.env --test services/trips/tests/concurrencia/aceptar-50.test.js
```

**Se ve** (tarda unos 30 segundos): dos líneas con `✔` ("50 choferes aceptan el mismo viaje a la vez: uno solo gana y los otros 49 reciben VIAJE_NO_DISPONIBLE") y al final `ℹ pass 2`, `ℹ fail 0`.

**La predicción en vivo** (decí primero qué va a pasar):

> "Si desactivamos el bloqueo, varios choferes se van a quedar con el mismo viaje."

```powershell
$env:BLOQUEO_VIAJES='off'
node --env-file=.env --test services/trips/tests/concurrencia/aceptar-50.test.js
Remove-Item Env:BLOQUEO_VIAJES
```

**Se ve:** dos líneas con `✖` y el mensaje **`ronda 1: 10 respuestas 200 para un solo viaje`**. Y diez es justo el tamaño del pool de conexiones. (No olvides la última línea: restaura el valor.)

**En el editor** (si preguntan dónde está la protección): abrí `services/trips/src/dominio/casos-de-uso/aceptar-oferta.js` y mostrá la **línea 8 (bloquea el viaje)** y la **línea 17 (después, el chofer)**.

**Se dice:** "Con el bloqueo, las 50 aceptaciones se turnan sobre la fila del viaje: gana una y las otras ven que ya está asignado. Sin el bloqueo, cada una lee 'disponible' antes de que otra escriba. Se bloquea siempre primero el viaje y después el chofer, para que nunca haya interbloqueo."

### Escena 3: cancelar y aceptar a la vez (1 min)

**Dónde:** pestaña C, pantalla **Escenario**.

1. Si hay un viaje activo, **Cancelar viaje**. Después **Pedir viaje** (esperá a ver las ofertas).
2. Botón **Cancelar y aceptar a la vez**.
3. **Se ve** en "Resultados": `Cancelar y aceptar: cancelar 200 ok, aceptar 200 ok, estado final cancelado_pasajero`.

**Se dice:** "Las dos operaciones piden primero el bloqueo del viaje, así que se ejecutan una detrás de otra y hay solo dos resultados válidos. En este caso ganó la aceptación y enseguida la cancelación cerró el viaje. Si hubiera ganado la cancelación, la aceptación habría recibido un 409. Nunca queda un viaje asignado sin pasajero."

### Escena 4: ver el viaje de otro pasajero (1 min)

**Dónde:** pestaña C, entrando como **Pasajero 2**.

1. Necesitás el **id completo** de un viaje del Pasajero 1. En la pestaña A, hacé clic en una línea `POST /viajes` de la consola de requests y copiá el `"id"` de la respuesta. (O en la terminal: `docker compose exec postgres psql -U rumbo -d trips_db -tAc "SELECT id FROM viajes ORDER BY creado_en DESC LIMIT 1"`.)
2. Pestaña C: menú **Inicio**, botón **Pasajero 2**. Bajá al final de la pantalla: **"Consultar el seguimiento de un viaje por id"**. Pegá el id y apretá **Consultar**.
3. **Se ve:** **`404 NO_ENCONTRADO`**, sin ningún dato del viaje.

**Se dice:** "Para el Pasajero 2 ese viaje responde igual que uno que no existe: un 404, no un 403, para no revelar que existe. La autorización se comprueba en el caso de uso contra la relación real."

### Escena 5: idempotencia (1 min)

**Dónde:** pestaña A.

1. **Agendar para**: botón **+5 min** y **Agendar**. (Es un pedido que crea algo; necesita su clave. Con los valores normales del `.env`, que piden 60 minutos de anticipación, usá **+65 min**.)
2. En la consola de requests, **clic** en la línea `POST /viajes/programados`. **Se ve** el detalle (cuerpo, respuesta) y dos botones: **Copiar como curl** y **Reintentar con la misma clave**.
3. Apretá **Reintentar con la misma clave**. **Se ve:** una línea nueva con la **misma clave** y **el mismo viaje**. En el historial hay **un solo** viaje.

**Se dice:** "Reenviar el pedido con la misma `Idempotency-Key` devuelve la respuesta guardada y no crea otro viaje. Es lo que protege de un doble clic o de un reintento de red."

### Escena 6: la variante B, viajes programados (5 min, con espera)

**Preparación:** `.env` con `PROGRAMADO_ANTELACION_MIN=2` y `PROGRAMADO_MIN_ANTICIPACION_MIN=4`.

1. Pestaña B (Chofer 1): **Ponerme disponible** y tildar **Envío periódico** (tiene que seguir mandando ubicación).
2. Pestaña A (Pasajero 1): **+5 min** y **Agendar**. **Se ve:** estado **Programado**, la hora, y el mapa con el origen.
3. Pestaña C: menú **Inicio**, botón **Operador**. **Se ve:** el viaje **Programado** en la lista, con botón Cancelar.
4. **Esperá entre 2 y 3 minutos.** El sistema empieza a buscar chofer **2 minutos antes de la hora agendada**: el botón "+5 min" agenda unos 4 a 5 minutos hacia adelante, así que la búsqueda arranca a los 2 o 3 minutos de apretar Agendar. **Mientras esperás**, mostrá en la terminal la restricción de la base:

```powershell
docker compose exec postgres psql -U rumbo -d trips_db -c "\d viajes"
```

   y buscá `viajes_sin_solapamiento` (EXCLUDE). Explicá el ADR 0006 con eso a la vista.
5. A la hora de búsqueda aparece la oferta en la **pestaña B**. **Tenés 20 segundos**: **Aceptar**, **En camino**, **Iniciar**, **Finalizar**.
6. **Pestaña A:** la línea de tiempo muestra **Programado, Chofer asignado, Chofer en camino, En curso, Finalizado**.

**Se ve (probado):** agendado a las 11:19:55, oferta a las 11:22:00, finalizado a las 11:22:32: **2 min 37 s** de principio a fin.

**Si se te pasan los 20 segundos:** el viaje queda en "Sin choferes disponibles" y el pasajero recibe la notificación **"No encontramos un chofer disponible para tu viaje programado"**: es el aviso con antelación que pide la variante B. Podés mostrarlo y agendar otro.

**La carrera propia de la variante B (terminal):**

```powershell
node --env-file=.env --test services/trips/tests/concurrencia/programados-solapados.test.js
```

**Se dice:** "El viaje programado no ocupa al chofer hasta que se acepta; un worker lo busca con antelación. Dos viajes programados con ventanas de tiempo solapadas no pueden asignarse al mismo chofer: lo garantiza el `EXCLUDE` de la base, aunque el código fallara."

### Escena 7: la medición de la tarea pesada (2 min)

**Dónde:** pestaña C, menú **Mediciones**.

**Se ve:** gráficos de barras con las tres corridas de cada escenario (base, ingenua, final) y **la hipótesis escrita al lado**:

- **POST /viajes p95:** base 54 a 59 ms; **ingenua 1,3 a 8,8 segundos**; **final 105 a 276 ms**.
- **Lag del event loop de location (p99):** base ~15 ms; **ingenua 86 a 186 ms**; **final ~15 a 20 ms**.
- **Pedidos por segundo:** final ~600 contra ~300 a 500 de la ingenua.
- Más abajo: la **carrera principal**, con "viajes con más de una aceptación": **sin bloqueo 97 de 100; con bloqueo 0**.

**Se dice:** "Con 500 choferes mandando su ubicación cada 2 segundos, la versión ingenua escribe en la base por cada pedido y frena el event loop. La versión final actualiza una grilla en memoria y escribe por lotes. Una hipótesis no se cumplió: esperábamos 30 ms de línea base y dio el doble. Está escrito así a propósito."

**Opcional, en vivo (3 min):** con los servicios arriba, en otra terminal `npm run simular -- --choferes 500 --intervalo-ms 2000 --duracion-s 180 --viajes-por-min 20` y, mientras corre, mirar la memoria y el lag: `docker stats`.

### Escena 8: la oferta que vence con la app del chofer cerrada (2 min)

**Preparación (cambio de `.env`):** `OLEADA_TAMANO=1` y `OFERTA_TTL_S=10`, y después:

```powershell
docker compose up -d trips
```

1. Pestaña C, menú **Escenario**. **Preparar**. En la tarjeta del pasajero, **Pedir viaje**.
2. **Se ve:** **un solo chofer** (el más cercano, normalmente el Chofer 1) con la oferta y una cuenta regresiva de 10 s.
3. En ese chofer, botón **Cerrar app**. **Se ve:** "App cerrada: no consulta ofertas ni envía ubicación".
4. **Esperá unos 10 segundos.** **Se ve:** la oferta del Chofer 1 pasa a "vence en 0 s" y **aparece en otro chofer** (en la prueba pasó al Chofer 3).

**Al terminar, volver `OLEADA_TAMANO=3` y `OFERTA_TTL_S=20` en el `.env` y `docker compose up -d trips`.**

**Se dice:** "La app del chofer está cerrada, no hay nadie respondiendo, y aun así la oferta pasó al siguiente. El vencimiento no es un temporizador en la memoria de una app: es una fecha en la base (`ofertas.vence_en`) que lee un worker. Sobrevive aunque `trips` se reinicie."

### Escena 9: error con correlación (2 min)

**Dónde:** pestaña C, menú **Observabilidad**, y la terminal.

1. En "2. Cómo viaja un error", elegí **"Clave de idempotencia reutilizada -> 422"** y apretá **Ejecutar**. **Se ve** en "Respuesta real": un JSON con `"estado": 422`, `"codigo": "IDEMPOTENCIA_CLAVE_REUTILIZADA"` y un **`idCorrelacion`**. Más abajo, el comando **"Buscarlo en el log"**.
2. Elegí **"Falla no prevista -> 500 (con Postgres apagado)"**. En la terminal: `docker compose stop postgres`. Volvé al navegador y **Ejecutar** (tarda unos 5 segundos). **Se ve:** `500` con **`"mensaje": "Error interno"`** y un `idCorrelacion`. **Ningún dato de la base.**
3. Apretá **Copiar comando** y pegalo en la terminal. Tiene esta forma:

```powershell
docker compose logs trips | findstr <idCorrelacion>
```

   **Se ve:** la **línea JSON** con `"nivel":"error"` y el **error real** (la falla de conexión), con el mismo `idPedido`, y debajo la línea `Pedido terminado` con `estado: 500`.
4. Dejá todo como estaba: `docker compose start postgres` (esperá unos 10 segundos antes de seguir).

**Se dice:** "El cliente nunca ve la causa: ve un identificador. Con ese identificador buscamos en los logs y encontramos la línea con el detalle, que el cliente no recibió. El `idCorrelacion` es el `idPedido` de todos los logs de ese pedido, y vive en `AsyncLocalStorage`."

### Escena 10: variable de entorno faltante (1 min)

**Dónde:** terminal.

```powershell
Copy-Item .env .env.demo
(Get-Content .env.demo) | Where-Object { $_ -notmatch '^JWT_SECRET=' } | Set-Content .env.demo
Remove-Item Env:JWT_SECRET -ErrorAction SilentlyContinue
node --env-file=.env.demo services/identity/src/servidor.js
echo $LASTEXITCODE
Remove-Item .env.demo
```

**Se ve:** una línea JSON con `"variable":"JWT_SECRET"`, `"detalle":"falta"` y `"mensaje":"Variable de entorno faltante o inválida"`, y el código de salida **`1`**. El servicio no llega a abrir el puerto.

**Se dice:** "Toda la configuración sale del entorno y se valida al arrancar. Si falta una variable, el proceso falla enseguida con el nombre exacto y no arranca a medias."

### Escena 11: apagado ordenado con un pedido lento (3 min)

**Preparación (cambio de `.env`):** `COBRO_DEMORA_MS=5000`, y `docker compose up -d trips`.

1. Dejá un viaje **en curso** (como en la escena 1): Pasajero 1 **Pedir ahora**, Chofer 1 **Aceptar**, **En camino**, **Iniciar**.
2. En la pestaña B apretá **Finalizar** (el cobro simulado tarda 5 segundos) y, **enseguida**, en la terminal:

```powershell
docker compose stop trips
docker compose logs trips --tail 20
```

3. **Se ve en el log, en este orden:**
   1. `Apagado iniciado`
   2. `Pedido terminado` del `finalizar`, estado **200**, unos 5000 ms
   3. `Proceso terminado` con **`codigo 0`**
4. Volvé `COBRO_DEMORA_MS=0` en el `.env` y `docker compose up -d trips`.

**Se dice:** "Le dijimos al servicio que se apague en medio de un pedido. No lo cortó: dejó de aceptar conexiones nuevas, esperó a que ese pedido terminara, cerró el pool de la base y recién ahí salió con código 0. Si usáramos un `kill`, ese cobro se habría perdido a medias."

### Escena 12: rate limit (1 min, **siempre al final de las escenas con login**)

**Dónde:** pestaña C, menú **Observabilidad**.

1. Elegí **"Ráfaga de logins -> 429 (bloquea el login 1 minuto)"** y **Ejecutar**.
2. **Se ve:** `429`, `LIMITE_EXCEDIDO`, "Demasiados pedidos; probá de nuevo más tarde".

**Se dice:** "El login admite 5 intentos por minuto por IP y por email. Pasado el límite, 429 con `Retry-After`. Protege contra la fuerza bruta de contraseñas."

### Escena 13: servicio caído con el tablero de Grafana (4 min, opcional con internet)

**Requisitos:** Grafana abierto en otra pestaña del navegador con tu sesión iniciada (`https://chipperpond625.grafana.net/d/rumbo/rumbo`) y `OTEL_SDK_DISABLED=false` con el endpoint y el token en el `.env` (ver `demo/observabilidad.md`). **Sin internet o sin cuenta, usá las tres capturas de `docs/observabilidad/` (`antes.jpg`, `durante.jpg`, `despues.jpg`): cuentan lo mismo.**

1. Terminal: `npm run simular` (carga suave). En Grafana, tablero **Rumbo**: los tres servicios en verde **ACTIVO**.
2. Terminal: `docker compose stop location`.
3. En menos de un minuto: en Grafana, **"Servicios activos"** de `location` pasa a rojo **CAÍDO** y salta la alerta "Sin datos de location". En la pantalla **Observabilidad** de la app, la tarjeta de `location` pasa a caído. Si se pide un viaje, queda **`sin_choferes_disponibles`** (trips falla cerrado). En `trips` aparecen líneas `warn`: "location no respondió".
4. Terminal: `docker compose start location`. **Se ve:** el servicio vuelve a figurar activo.
5. (Opcional) En Grafana, **Explore** con la fuente de trazas: una traza de `POST /viajes` muestra `trips` y adentro `location`.

**Se dice:** "Cada servicio manda métricas, trazas y logs a Grafana con OpenTelemetry. Los gráficos de memoria hacen de latido: si dejan de llegar, el servicio está caído. El `trace_id` une la línea del log con la traza del mismo pedido. Y si Grafana se cae, nada del sistema depende de él."

### Escena 14: los tests (2 min)

**Dónde:** terminal.

```powershell
node --test "services/trips/tests/dominio/**/*.test.js"
```

**Se ve:** una lista larga de `✔` y al final **`ℹ tests 316`, `ℹ pass 316`, `ℹ fail 0`** en pocos segundos: **sin base de datos ni servidor**. Se dice: "Las reglas de negocio se prueban con adaptadores en memoria. Por eso el dominio no depende de nada de afuera."

- **La suite completa** es `npm test`: **1156 tests, 0 fallas, unos 3 minutos**. **Corrélo antes de la presentación** y dejá el resultado en una terminal visible, o corrélo cuando el docente pregunte. No la corras en medio de otra demo (usa la base y la CPU).
- **Las carreras:** `npm run test:concurrencia` (35 tests, ~45 s).

### Cierre (1 min)

"El sistema resuelve la carrera principal con un bloqueo en orden fijo y restricciones de la base, tiene idempotencia, apagado ordenado, errores con correlación, medición de la tarea pesada con dos versiones, la variante B y observabilidad. Todo está documentado en los ADR y en `docs/`, y se puede arrancar desde un clon con los comandos del README."

---

## 6. Versión corta y versión completa

| Escena | Tiempo | Corta (15 min) | Completa (35 min) |
|---|---|---|---|
| 0 Apertura | 1 | Sí | Sí |
| 1 Ciclo completo | 3 | **Sí** | Sí |
| 2 50 aceptaciones (web y terminal, con la predicción) | 3 | **Sí** | Sí |
| 3 Cancelar y aceptar | 1 | Sí | Sí |
| 4 Viaje ajeno | 1 | **Sí** | Sí |
| 5 Idempotencia | 1 | Sí | Sí |
| 6 Variante B | 5 | Agendar y operador; el test de la carrera | **Completa** |
| 7 Medición | 2 | **Sí** | Sí |
| 8 Oferta que vence | 2 | Opcional | Sí |
| 9 Error con correlación | 2 | **Sí** | Sí |
| 10 Variable faltante | 1 | Sí | Sí |
| 11 Apagado ordenado | 3 | **Sí** | Sí |
| 12 Rate limit | 1 | Opcional | Sí |
| 13 Servicio caído con Grafana | 4 | Con capturas | Sí |
| 14 Tests | 2 | **Sí** | Sí |

## 7. Quién muestra qué (sugerido)

Cada uno muestra lo que más conoce, así puede responder las preguntas de esa parte (según `cierre.md` C4):

| Quién | Escenas |
|---|---|
| **Diego** | 1 (ciclo completo), 2 (50 aceptaciones), 3 (cancelar y aceptar), 6 (variante B), 8 (oferta que vence) |
| **Sebas** | 7 (medición de la tarea pesada), y la explicación de la grilla y el buffer por lotes |
| **Kevin** | 0 (apertura), 4 (viaje ajeno), 5 (idempotencia), 9 (error con correlación), 10 (variable faltante), 11 (apagado ordenado), 12 (rate limit), 13 (Grafana), 14 (tests) |

**Aviso:** el docente puede preguntarle a cualquiera sobre cualquier escena. Los tres tienen que poder explicar todas.

## 8. Si algo falla en vivo

| Qué pasó | Qué hacer |
|---|---|
| La oferta se venció antes de aceptar | Pedí el viaje otra vez; tené la pestaña del chofer a la vista |
| Pantalla en blanco o vuelve al inicio | La pestaña perdió la sesión: Inicio, escribir las contraseñas y el acceso rápido otra vez |
| "Falta la contraseña de prueba de ..." | Escribí las cuatro contraseñas en el Inicio de **esa** pestaña |
| `429` al entrar | Esperá un minuto (límite de logins) |
| Un servicio figura caído | `docker compose ps` y `docker compose logs <servicio> --tail 30`; `docker compose up -d` |
| La demo de la variante B no ofrece el viaje | El chofer dejó de mandar ubicación (tildá "Envío periódico") o no estaba disponible; agendá otro |
| No hay internet | No hace falta para nada, salvo Grafana: usá las capturas de `docs/observabilidad/` |
| No sabés qué viene | Volvé a esta página: cada escena tiene sus pasos |

## 9. Al terminar

Restaurá los valores normales del `.env` (`OLEADA_TAMANO=3`, `OFERTA_TTL_S=20`, `COBRO_DEMORA_MS=0`, y si querés `PROGRAMADO_ANTELACION_MIN=30` y `PROGRAMADO_MIN_ANTICIPACION_MIN=60`) y ejecutá `docker compose up -d`. Revocá el token de Grafana si ya no lo usás.
