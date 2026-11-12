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
| `estres` | Escalones de 25, 50, 100, 200 y 400 pedidos/s, 40 s cada uno (más 2 s de subida), 500 usuarios | Igual que `carga` | p95 < 1000 ms, errores < 5 % por escalón | Buscar el punto de quiebre |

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

**Preparar los datos.** `k6/preparar.js` recibe la base según el destino: en `produccion` se conecta a `127.0.0.1:5433` con `POSTGRES_USER` y `POSTGRES_PASSWORD` de `despliegue/.env`; en `desarrollo`, a `IDENTITY_DATABASE_URL` y `TRIPS_DATABASE_URL` del `.env` de la raíz. Deja 500 pasajeros (`carga-pasajero-0001@rumbo.test` …), 500 choferes (`carga-chofer-0001@rumbo.test` …) y 10 choferes de carrera (`carga-carrera-0001@rumbo.test` …, habilitados y disponibles), todos con la clave de prueba `Carga-2026-Rumbo`. Además borra los viajes que dejó una corrida cortada, que si no dejarían choferes ocupados. Se puede repetir las veces que haga falta y no toca a los usuarios del seed. Correr un escenario a la vez: dos corridas juntas compartirían el límite de login y las ubicaciones frescas.

## 5. Reportes

Cada corrida escribe en `k6/resultados/` (no se versiona), con el nombre `<escenario>-<perfil>-<destino>`:

| Archivo | Qué tiene |
|---|---|
| `.html` | Reporte del panel integrado de K6: **la curva en el tiempo** (pedidos por segundo, duración de las respuestas, usuarios virtuales y errores). Se abre con el navegador. Mientras corre, el mismo panel está en `http://localhost:5665` |
| `.md` | La tabla por escalón (la de abajo) y los umbrales que no se cumplieron |
| `.json` | Todos los datos del resumen |

En el CI, estos archivos se suben como artefacto `resultados-k6`.

## 6. Resultado de la prueba de estrés

> **Pendiente.** Esta sección se completa con la primera corrida real de `npm run k6:estres` sobre `produccion` en la máquina que se usa para la defensa. No se escriben números que no salgan de una corrida: pegar acá la tabla de `k6/resultados/estimaciones-estres-produccion.md` y de `k6/resultados/ubicaciones-estres-produccion.md`, y escribir la conclusión.

Escenario 1 (estimaciones):

| Escalón (pedidos/s objetivo) | Pedidos/s logrados | p95 (ms) | Errores (%) | 429 |
|---|---|---|---|---|
| 25 | — | — | — | — |
| 50 | — | — | — | — |
| 100 | — | — | — | — |
| 200 | — | — | — | — |
| 400 | — | — | — | — |

Escenario 2 (ubicaciones): la misma tabla.

Conclusión: en qué escalón se degrada y qué se rompe primero (_pendiente_). Cómo leer la tabla: si bajan los *pedidos/s logrados* antes de que suba el p95, K6 es el que se satura; si sube el p95 y después los errores, es el servicio (o el Postgres); si aparecen 429, es el limitador. En el escalón donde se corta la prueba, los pedidos/s logrados son un promedio parcial.

## 7. Límites

- **Los números son pesimistas y no son la capacidad de un servidor.** K6, Docker (con Caddy, los tres servicios, Postgres y Redis) y el navegador comparten la CPU y la memoria de la notebook. Un servidor real, con la carga y los servicios en máquinas separadas, aguanta más. Los números absolutos sirven para ver **la forma de la curva y el punto de quiebre**, no como capacidad de un servidor.
- Los valores de los umbrales (p95 de 800, 400 y 1000 ms; 1 % y 5 % de errores) son un punto de partida razonable, no una medición: se ajustan con la primera corrida en la máquina de la defensa.
- Toda la carga sale de una sola IP: por eso `produccion:carga` sube `LOGIN_LIMITE`. Los límites por usuario de trips y location (60 y 30 por minuto) están fijos en el código y no se tocan.
- El escenario 3 no escala con `estres` y usa una sola VU: mide que la regla "gana uno solo" se cumpla bajo simultaneidad, no cuántas aceptaciones por segundo aguanta el sistema.
- Los escenarios son independientes y se corren de a uno. El escenario 3 necesita las ubicaciones frescas de sus diez choferes y no se mezcla con una corrida de ubicaciones.
- K6 es un binario aparte (no se instala con `npm ci`) y el reporte HTML necesita una corrida de más de 3 segundos para tener gráficos.
- Si la prueba de estrés se corta por un umbral, la documentación de K6 no dice si el `.html` se escribe igual. El `.md` y el `.json` los arma `handleSummary`; si alguno falta después de un corte, la tabla se puede reconstruir con el log de la consola.
