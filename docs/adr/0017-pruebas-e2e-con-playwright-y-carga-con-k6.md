# ADR 0017 — Pruebas end-to-end con Playwright y de carga con K6

- **Estado:** aceptado
- **Fecha:** 2026-10-30
- **Participaron:** Kevin, Diego, Sebas

## Contexto

La corrección del profesor pide **Playwright** para pruebas end-to-end y **K6** para pruebas de estrés. El proyecto ya tiene una suite grande en `node:test` que exige la cátedra: dominio sin base ni servidor, integración contra la base real, seguridad, concurrencia y contratos. Esa suite **sigue siendo la fuente de verdad de las validaciones**; Playwright y K6 se suman, no la reemplazan.

## Opciones consideradas

### End-to-end (el flujo real en un navegador)
- **A — Playwright.** Maneja un navegador real, simula al usuario (login, pedir viaje, aceptar, finalizar) y verifica lo que se ve. Lo pidió el profesor. Descarga binarios de navegador (internet al instalar y en el CI, no en la defensa si se corre antes). Corre contra el front y los servicios levantados.
- **B — Cypress.** Similar, pero el profesor pidió Playwright.
- **C — Seguir solo con `node:test` + `fetch`.** Prueba la API, no la pantalla; no cubre el flujo visual que se quiere demostrar.

### Carga y estrés (muchos pedidos a la vez)
- **D — K6.** Binario aparte, scripts en JS, con umbrales (p95, tasa de error) y reportes. Lo pidió el profesor. Escenarios: aceptaciones simultáneas del mismo viaje, lluvia de ubicaciones, estimaciones concurrentes.
- **E — Artillery o el simulador propio (`tools/simulador`).** El simulador ya existe y sirve para la medición, pero no da los umbrales ni los reportes de una herramienta de carga; se mantiene para la demo de la tarea pesada.

## Decisión

Playwright para E2E y K6 para carga, **aditivos**. La suite de `node:test` no cambia y sigue siendo lo que la cátedra corre con `npm test`. Playwright vive en su carpeta con su propio comando; K6 en scripts versionados que se corren con el binario de K6. Ambos entran en el CI (Playwright con los servicios y el front levantados; K6 como job de carga con umbrales que hacen fallar el pipeline si se superan).

## Consecuencias

- Se demuestra el flujo real en el navegador (Playwright) y el comportamiento bajo estrés con números (K6), que es lo que pide la corrección.
- Playwright necesita descargar navegadores al instalar; se corre antes de la defensa, que es sin internet. K6 es un binario que se instala en la máquina de la demo.
- La suite de `node:test` que exige la cátedra queda intacta; estas herramientas no son excusa para bajar su cobertura.
- Se documentan como módulos propios (ver `docs/modulos/fase-2-produccion.md`), con sus comandos en el README.

## Qué nos haría cambiar de decisión

Que las pruebas de navegador o de carga vuelvan el CI demasiado lento o inestable (se correrían aparte o a demanda), o que la carga a generar no entre en una sola máquina (K6 distribuido).

## Nota de implementación — E1 (Playwright)

- Vive en el workspace `e2e/` (`@playwright/test` como única dependencia nueva, JavaScript sin TypeScript, Chromium, un solo worker porque las pruebas comparten base). Los scripts de la raíz son `npm run e2e`, `e2e:ver` (navegador visible y ralentizado con `E2E_LENTO`) y `e2e:reporte`. La guía para correrlas, mostrarlas y editarlas está en `docs/pruebas-e2e.md`.
- Corren contra el stack de producción local (Caddy, imágenes de producción), con `URL_TESELAS=` vacía para no depender de internet y `LOGIN_LIMITE=100` para que el límite de login no corte la corrida. En el CI entran en el job `stack-de-produccion`, después de la comprobación de humo, y suben el reporte HTML como artefacto si fallan.
- Cada prueba parte y termina con el sistema sin viajes abiertos ni choferes disponibles: se prepara y se limpia por API (el operador cancela lo que quedó). La sesión se carga por API en `sessionStorage`, que es donde el front la guarda; `storageState` de Playwright no incluye `sessionStorage`. El login por pantalla se prueba aparte.
- Los valores que se cambian para explicar o romper una prueba están todos en `e2e/datos.js`.
- Consecuencia: `npm run e2e` necesita Docker, el stack levantado y Chromium instalado (`npx playwright install chromium`); no forma parte de `npm test`.

## Nota de implementación — C1 (K6)

- Vive en `k6/` (JavaScript sin dependencias nuevas de Node: K6 es un binario aparte; `preparar.js` usa `pg` y `argon2`, que ya están). Tres escenarios (`estimaciones`, `ubicaciones`, `aceptaciones`), tres perfiles (`demo`, `carga`, `estres`; el estrés usa `ramping-arrival-rate` con escalones de 25 a 3200 pedidos por segundo, que duplican la tasa en cada uno, y corta con `abortOnFail`) y dos destinos (`desarrollo`, directo a 3001-3003, y `produccion`, por el proxy en 8088). Guía, perfiles y límites en `docs/pruebas-de-carga.md`.
- Los pedidos fallidos no incluyen el 429: el limitador funcionando se cuenta aparte. El escenario 3 mide corrección (un solo ganador y el viaje asignado a él), en una sola VU, y corta la prueba ante la primera carrera inválida.
- `npm run produccion:carga` levanta el stack de producción con `despliegue/docker-compose.carga.yml`, que publica Postgres solo en `127.0.0.1:5433` para `k6/preparar.js`, y fija `LOGIN_LIMITE`, `URL_TESELAS` vacía y `OLEADA_TAMANO` en `despliegue/.env`. Ese compose no se usa en el despliegue real ni en el CI del stack de producción.
- El CI (`carga.yml`) corre el perfil `demo` contra `desarrollo` con K6 `v2.3.0` instalado con checksum. El perfil `estres` y el destino `produccion` son para correr a mano y para la defensa. Los números absolutos de una notebook son pesimistas (K6, Docker y los servicios comparten CPU): sirven para ver la forma de la curva y el punto de quiebre.
