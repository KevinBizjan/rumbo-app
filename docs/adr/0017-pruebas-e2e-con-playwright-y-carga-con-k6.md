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

## Nota de implementación — E1 (Playwright)

- Vive en el workspace `e2e/` (`@playwright/test` como única dependencia nueva, JavaScript sin TypeScript, Chromium, un solo worker porque las pruebas comparten base). Los scripts de la raíz son `npm run e2e`, `e2e:ver` (navegador visible y ralentizado con `E2E_LENTO`) y `e2e:reporte`. La guía para correrlas, mostrarlas y editarlas está en `docs/pruebas-e2e.md`.
- Corren contra el stack de producción local (Caddy, imágenes de producción), con `URL_TESELAS=` vacía para no depender de internet y `LOGIN_LIMITE=100` para que el límite de login no corte la corrida. En el CI entran en el job `stack-de-produccion`, después de la comprobación de humo, y suben el reporte HTML como artefacto si fallan.
- Cada prueba parte y termina con el sistema sin viajes abiertos ni choferes disponibles: se prepara y se limpia por API (el operador cancela lo que quedó). La sesión se carga por API en `sessionStorage`, que es donde el front la guarda; `storageState` de Playwright no incluye `sessionStorage`. El login por pantalla se prueba aparte.
- Los valores que se cambian para explicar o romper una prueba están todos en `e2e/datos.js`.
- Consecuencia: `npm run e2e` necesita Docker, el stack levantado y Chromium instalado (`npx playwright install chromium`); no forma parte de `npm test`.
