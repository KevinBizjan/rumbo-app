# Pruebas de carga y estrés con K6

Documento para la defensa. La decisión está en el [ADR 0017](adr/0017-pruebas-e2e-con-playwright-y-carga-con-k6.md); el plan, en [`fase-2-produccion.md`](modulos/fase-2-produccion.md) (módulo C1). Todo el código vive en [`k6/`](../k6).

## 1. Qué mide cada escenario

K6 genera pedidos HTTP contra el sistema ya levantado y mide cuánto tarda cada uno y cuántos fallan. Se suma a la suite de `node:test` (que valida las reglas), no la reemplaza: acá se mira **cómo se comporta el sistema cuando hay muchos pedidos a la vez**.

| Escenario | Archivo | Qué hace | Qué se mira |
|---|---|---|---|
| 1. Estimaciones | `k6/escenarios/estimaciones.js` | Muchos pasajeros piden `POST /viajes/estimacion` a la vez | p95 de la respuesta, porcentaje de errores y cantidad de 429 |
| 2. Ubicaciones | `k6/escenarios/ubicaciones.js` | Muchos choferes mandan `POST /ubicaciones` (lluvia de posiciones) | Lo mismo que el 1 |
| 3. Aceptaciones simultáneas | `k6/escenarios/aceptaciones.js` | Diez choferes aceptan a la vez el mismo viaje, una y otra vez | **Corrección**, no velocidad: en cada carrera gana exactamente uno |

Los escenarios 1 y 2 usan una tasa de pedidos por segundo fija (modelo de llegadas, `arrival-rate`): K6 manda esa cantidad por segundo aunque el servidor tarde, que es lo que pasa con usuarios reales. Si el servidor no da abasto, K6 lo registra como `dropped_iterations`.

**Escenario 3, una carrera.** Cada vuelta hace: (1) renueva las ubicaciones de los diez choferes si pasaron más de 5 segundos (las ubicaciones vencen a los 15 s), (2) un pasajero pide un viaje y el sistema le ofrece el viaje a los diez a la vez, (3) los diez llaman juntos a `POST /viajes/:id/aceptar`, (4) el pasajero consulta el viaje, (5) el pasajero lo cancela para dejar libre al chofer. La vuelta es **válida** solo si hubo **una** respuesta 200, las otras **nueve** fueron 409 `VIAJE_NO_DISPONIBLE` y el viaje quedó `asignado` al chofer que ganó. Si una vuelta no es válida, el umbral `carrera_valida` (`rate==1`) corta la prueba en el momento y el log dice qué respondió cada chofer. Corre en **una sola VU**: las vueltas son una atrás de otra porque los diez choferes son los mismos.

## 2. Perfiles (`PERFIL`)

| Perfil | Escenarios 1 y 2 | Escenario 3 | Umbrales | Para qué |
|---|---|---|---|---|
| `demo` | 5 pedidos/s durante 20 s, 10 usuarios | 10 carreras | p95 < 800 ms, errores < 1 % | CI y prueba rápida |
| `carga` | 50 pedidos/s durante 2 min, 100 usuarios | 100 carreras | p95 < 400 ms, errores < 1 % | Carga sostenida, valor normal de uso |
| `estres` | Escalones de 25, 50, 100, 200, 400, 800, 1600 y 3200 pedidos/s, 40 s cada uno (más 2 s de subida), 3200 usuarios | Igual que `carga` | p95 < 1000 ms, errores < 5 % por escalón | Buscar el punto de quiebre |

`estres` usa el ejecutor `ramping-arrival-rate` y **no aplica al escenario 3**: ahí el límite no es la tasa sino que compiten diez choferes por viaje (`OLEADA_TAMANO=10`), así que usa la forma de `carga`.

**Qué es "degradarse".** Un escalón se degrada cuando su p95 supera 1000 ms, o cuando más del 5 % de sus pedidos fallan (5xx, tiempo agotado o conexión caída; el 429 **no** cuenta como error, se cuenta aparte porque es el limitador funcionando), o cuando K6 ya no consigue lanzar los pedidos (`dropped_iterations` ≥ 100). En el perfil `estres` esos umbrales usan `abortOnFail` con `delayAbortEval: '10s'`: la prueba **se corta** en el primer escalón que se degrada, para no seguir golpeando a la notebook. Por eso K6 termina con código **99** (umbral superado) y eso, en `estres`, **es el resultado buscado**, no una falla.

**Cuántos usuarios.** Trips y location limitan por usuario (60 estimaciones por minuto, 60 ubicaciones por minuto, 30 viajes por minuto). Con pocos usuarios, el 429 taparía lo que se quiere medir. Por eso cada perfil usa al menos tantos usuarios como pedidos por segundo en su escalón más alto: cada uno queda por debajo de 1 pedido por segundo (un test de `k6/tests/config.test.js` lo exige). Para ver el limitador en acción, bajar los usuarios en `PERFILES_DE_TASA` de `k6/config.js` y mirar la columna 429.

## 3. Destinos (`DESTINO`)

| Destino | A dónde apunta | Cuándo |
|---|---|---|
| `desarrollo` | Directo a los servicios del compose de la raíz: `localhost:3001` (identity), `3002` (trips) y `3003` (location) | CI y desarrollo |
| `produccion` | Al stack de `despliegue/` **por el proxy**, en `http://localhost:8088`, con las rutas `/api/identity`, `/api/trips` y `/api/location` | **Recomendado para la defensa**: es lo que ven los usuarios reales (pasa por Caddy, compresión y límites del proxy) |

Las URLs salen de `k6/config.js` y se pueden cambiar con variables de entorno, nunca están escritas en los escenarios: `URL_PRODUCCION` (por defecto `http://localhost:8088`) y `URL_IDENTITY`, `URL_TRIPS`, `URL_LOCATION` (para `desarrollo`).

## 4. Cómo correrlas

**Una sola vez en la máquina:** instalar K6 ([instrucciones](https://grafana.com/docs/k6/latest/set-up/install-k6/); en Windows, `winget install k6`). El CI usa la versión `v2.3.0`.

**Contra producción local (recomendado):**

```
npm ci
npm run produccion:carga     # stack de producción en localhost:8088, listo para la carga
npm run k6:preparar          # usuarios, choferes y limpieza de viajes de corridas anteriores
npm run k6:demo              # los tres escenarios, perfil demo
npm run k6:carga             # los tres escenarios, perfil carga
npm run k6:estres            # estimaciones y ubicaciones, perfil estres
```

`produccion:carga` es `produccion:local` más lo que necesita K6 (puerto 8088, `LOGIN_LIMITE` alto, `URL_TESELAS` vacía, `OLEADA_TAMANO=10`, Postgres publicado solo en `127.0.0.1:5433`); el detalle y el porqué están en [`docs/despliegue.md`](despliegue.md). Todos los scripts de npm van sin argumentos porque en PowerShell `npm run x -- --opcion` puede perder la opción.

**Contra desarrollo** (el compose de la raíz):

1. En el `.env` de la raíz: `LOGIN_LIMITE=5000` (el login limita por IP y toda la carga sale de una) y `OLEADA_TAMANO=10` (igual a los choferes que compiten en el escenario 3).
2. `docker compose up -d --build --wait` y `npm run setup`.
3. `npm run k6:preparar:desarrollo`.
4. `node k6/correr.js todos --perfil demo --destino desarrollo`

**Elegir escenario, perfil y destino a mano** (con `node` directo las opciones llegan siempre):

```
node k6/correr.js estimaciones --perfil estres --destino produccion
node k6/correr.js ubicaciones aceptaciones --perfil carga --destino produccion
node k6/correr.js todos --perfil demo --destino desarrollo
```

`k6/correr.js` llama a `k6 run` con `PERFIL` y `DESTINO` y activa el reporte HTML. Sin él, el mismo escenario se corre con `k6 run -e PERFIL=carga -e DESTINO=produccion k6/escenarios/estimaciones.js` (sin reporte HTML).

**Preparar los datos.** `k6/preparar.js` recibe la base según el destino: en `produccion` se conecta a `127.0.0.1:5433` con `POSTGRES_USER` y `POSTGRES_PASSWORD` de `despliegue/.env`; en `desarrollo`, a `IDENTITY_DATABASE_URL` y `TRIPS_DATABASE_URL` del `.env` de la raíz. Deja 3200 pasajeros (`carga-pasajero-0001@rumbo.test` …), 3200 choferes (`carga-chofer-0001@rumbo.test` …) y 10 choferes de carrera (`carga-carrera-0001@rumbo.test` …, habilitados y disponibles), todos con la clave de prueba `Carga-2026-Rumbo`. Además borra los viajes que dejó una corrida cortada, que si no dejarían choferes ocupados. Se puede repetir las veces que haga falta y no toca a los usuarios del seed. Correr un escenario a la vez: dos corridas juntas compartirían el límite de login y las ubicaciones frescas.

**Verificar el dato final.** Después de una carga, K6 solo vio respuestas HTTP: no sabe qué quedó guardado. `npm run k6:verificar` (o `k6:verificar:desarrollo` contra el compose de la raíz) consulta la base de `trips` y comprueba las invariantes que no pueden romperse aunque haya habido cientos de aceptaciones a la vez: ningún chofer con dos viajes activos ni con ventanas solapadas, todo viaje activo con exactamente su oferta aceptada y sin ofertas abiertas, ningún viaje con dos ofertas aceptadas ni con más de un cobro, y todo viaje finalizado con su cobro. Imprime `[ok]` o `[falla]` por comprobación (con ejemplos de los casos) y sale con código 1 si algo falla. Es lo que pide `CLAUDE.md` §6: verificar el dato final y no solo la ausencia de errores. Corre en el CI justo después del perfil demo. Los mismos chequeos están como `assert` en los tests de concurrencia de `trips` (`verificarConsistencia`).

## 5. Reportes

Cada corrida escribe en `k6/resultados/` (no se versiona), con el nombre `<escenario>-<perfil>-<destino>`:

| Archivo | Qué tiene |
|---|---|
| `.html` | Reporte del panel integrado de K6: **la curva en el tiempo** (pedidos por segundo, duración de las respuestas, usuarios virtuales y errores). Se abre con el navegador. Mientras corre, el mismo panel está en `http://localhost:5665` |
| `.md` | La tabla por escalón (la de abajo) y los umbrales que no se cumplieron |
| `.json` | Todos los datos del resumen |

En el CI, estos archivos se suben como artefacto `resultados-k6`.

## 6. Resultado de la prueba de estrés

Corrida del 12 de noviembre de 2026 con `npm run produccion:carga` y K6 v2.3.0, en una notebook con Intel Core i5-1135G7 (4 núcleos, 8 hilos) y 15,8 GB de RAM, Docker Desktop con 8 CPU y 8 GB. K6, Docker y los servicios compartían esa máquina. Cada escenario se corrió una vez con esta configuración (`k6/resultados/<escenario>-estres-produccion.md`).

Escenario 1 (estimaciones):

| Escalón (pedidos/s objetivo) | Pedidos/s logrados | p95 (ms) | Errores (%) | 429 |
|---|---|---|---|---|
| 25 | 25.0 | 8 | 0.00 | 0 |
| 50 | 49.4 | 6 | 0.00 | 0 |
| 100 | 98.8 | 4 | 0.00 | 0 |
| 200 | 197.5 | 4 | 0.00 | 0 |
| 400 | 395.0 | 5 | 0.00 | 0 |
| 800 | 789.9 | 56 | 0.00 | 0 |
| 1600 | 909.8 | 209 | 0.00 | 0 |

Escenario 2 (ubicaciones):

| Escalón (pedidos/s objetivo) | Pedidos/s logrados | p95 (ms) | Errores (%) | 429 |
|---|---|---|---|---|
| 25 | 25.0 | 7 | 0.00 | 0 |
| 50 | 49.4 | 5 | 0.00 | 0 |
| 100 | 98.8 | 3 | 0.00 | 0 |
| 200 | 197.5 | 3 | 0.00 | 0 |
| 400 | 395.0 | 3 | 0.00 | 0 |
| 800 | 789.9 | 20 | 0.00 | 0 |
| 1600 | 1011.7 | 74 | 0.00 | 0 |

En los dos escenarios la prueba se cortó en el escalón de **1600** por `dropped_iterations` (K6 terminó con código 99) y el de 3200 no llegó a correr. Los pedidos/s logrados en el escalón de 1600 son un promedio parcial, de lo que alcanzó a correr antes del corte. La columna de logrados sale de dividir los pedidos del escalón por los segundos que avanzó, así que la diferencia chica contra el objetivo en los escalones que se completaron (por ejemplo 395,0 de 400) viene de ese cálculo y de la subida entre escalones; ninguno de ellos superó el umbral de pedidos descartados.

**En qué escalón se degrada.** En el de 1600 pedidos/s. Hasta 400 el p95 queda entre 3 y 8 ms; en 800 sube (56 ms en estimaciones, 20 ms en ubicaciones) pero el sistema sostiene la tasa y no supera el umbral de 1000 ms; en 1600 solo se sostienen unos 900 a 1000 pedidos/s y el p95 casi se cuadruplica contra el escalón anterior.

**Qué se rompe primero.** La capacidad de proceso del servicio que atiende el endpoint, no la base ni los errores. Durante el escalón de 1600, con `docker stats` y la carga de CPU de Windows muestreados más o menos cada 3 segundos (en `docker stats`, 100 % es un núcleo):

| | Trips (estimaciones) | Location (ubicaciones) |
|---|---|---|
| CPU del servicio en 800 pedidos/s | 53 a 68 % | 36 % |
| CPU del servicio en 1600 pedidos/s | 102 a 113 % | 78 a 120 % |
| CPU del proxy (Caddy) en 1600 pedidos/s | 67 a 130 % | 57 a 80 % |
| CPU de Postgres en 1600 pedidos/s | 0,2 % | 0,7 a 1,8 % |
| CPU de toda la máquina en 1600 pedidos/s | 48 a 71 % | 50 a 71 % |

El servicio que atiende el pedido llega a un núcleo entero, que es lo que usa un proceso de Node con un solo hilo de ejecución, mientras la máquina todavía tiene CPU libre y Postgres casi no trabaja. Después viene el proxy. Eso es consistente con que el primer cuello sea el hilo del servicio y no el hardware, aunque no se hizo un perfil del proceso que lo confirme. Con 1600 pedidos/s no hubo errores 5xx ni 429: la degradación se ve como latencia que crece y K6 sin poder lanzar los pedidos a tiempo (`dropped_iterations`), no como fallas.

**Variación entre corridas.** Las mismas pruebas se corrieron más de una vez durante el desarrollo y los números absolutos cambian: el p95 de estimaciones en 800 pedidos/s fue de 29 a 56 ms y en 1600 de 152 a 209 ms. Lo que se repite es el escalón donde se corta (1600), el sentido de la curva y el orden del cuello.

**Cómo leer la tabla.** Si bajan los *pedidos/s logrados* antes de que suba el p95, K6 es el que se satura; si sube el p95 y después los errores, es el servicio (o el Postgres); si aparecen 429, es el limitador. En el escalón donde se corta la prueba, los pedidos/s logrados son un promedio parcial.

## 7. Límites

- **Los números son pesimistas y no son la capacidad de un servidor.** K6, Docker (con Caddy, los tres servicios, Postgres y Redis) y el navegador comparten la CPU y la memoria de la notebook. Un servidor real, con la carga y los servicios en máquinas separadas, aguanta más. Los números absolutos sirven para ver **la forma de la curva y el punto de quiebre**, no como capacidad de un servidor.
- Los valores de los umbrales (p95 de 800, 400 y 1000 ms; 1 % y 5 % de errores) son un punto de partida razonable, no una medición. En la corrida de la sección 6 el corte lo produjo `dropped_iterations` y no el p95: ningún escalón llegó a los 1000 ms antes.
- El perfil `estres` preasigna 400 usuarios virtuales (de 800 como máximo) para que K6 no tenga que crearlos en pleno aumento de la tasa. Con 50 preasignados el corte también fue en el escalón de 1600, con números parecidos.
- Toda la carga sale de una sola IP: por eso `produccion:carga` sube `LOGIN_LIMITE`. Los límites por usuario de trips y location (60 y 30 por minuto) están fijos en el código y no se tocan.
- El escenario 3 no escala con `estres` y usa una sola VU: mide que la regla "gana uno solo" se cumpla bajo simultaneidad, no cuántas aceptaciones por segundo aguanta el sistema.
- Los escenarios son independientes y se corren de a uno. El escenario 3 necesita las ubicaciones frescas de sus diez choferes y no se mezcla con una corrida de ubicaciones.
- K6 es un binario aparte (no se instala con `npm ci`) y el reporte HTML necesita una corrida de más de 3 segundos para tener gráficos.
- Si la prueba de estrés se corta por un umbral, los tres archivos (`.html`, `.md` y `.json`) se escriben igual: se comprobó en la corrida de la sección 6, que terminó con código 99.
