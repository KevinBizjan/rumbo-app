# Fase 2 — Producto profesional

Origen: corrección del profesor. La base pedida (tres servicios, concurrencia, seguridad, tests, observabilidad) ya está lista y entregada. Esta fase la lleva a un **producto funcional y profesional**: front con framework y diseño estilo app de viajes, mapa en vivo, despliegue, y pruebas E2E y de carga.

## Lo que no cambia

- El **backend** (identity, trips, location) se mantiene. Único agregado: extender `GET /operador/viajes` con la posición del chofer para el mapa (ADR 0015), con su documentación y tests.
- La **suite de `node:test`** (dominio, integración, seguridad, concurrencia, contratos) sigue siendo la fuente de verdad de las validaciones que exige la cátedra. Playwright y K6 se **suman**, no la reemplazan.
- Las reglas de siempre: validación y autorización en el backend, español sin tildes en identificadores, SQL parametrizado, dinero en centavos, el front no baja nada de internet.

## Módulos

| Módulo | Qué incluye | Dueño | Depende de |
|---|---|---|---|
| **F1 — Front base** (hecho) | Vue 3 + Vite + Tailwind + daisyUI. Layout estilo app de viajes (mapa protagonista, mobile-first), router por rol, sesión, cliente de la API y SSE como composables. El front actual sigue vivo hasta que este llegue a paridad | Sebas + Kevin | ADR 0014, 0016 |
| **F2 — Mapa en vivo** (hecho) | Mapa SVG propio mejorado: zona, origen/destino y choferes moviéndose en tiempo real. Backend: extender `GET /operador/viajes` con la posición del chofer (api.md, modelo.md, tests) | Sebas + Diego | F1, ADR 0015 |
| **F3 — Pantallas por rol** (hecho; detalle en `front-profesional.md`) | Migrar a Vue: pasajero, chofer, operador, administrador, y escenario/observabilidad/mediciones, con el diseño nuevo | Sebas | F1 |
| **T1 — Tests del front** (hecho) | Rehacer `web/tests` para el código fuente de los componentes (no el bundle): seguridad del front y pruebas de componentes | Sebas | F1 |
| **F4 — Mapa con calles** (hecho; ADR 0022) | Teselas de OpenStreetMap debajo del mapa SVG, sin dependencias nuevas y con el plano sin calles como respaldo | Kevin | F2 |
| **F5 — Comprobante del viaje** (hecho; ADR 0023) | `GET /viajes/:id` devuelve el cobro al pasajero dueño y al chofer asignado; el pasajero y el chofer ven un comprobante con el pago aprobado o rechazado, la referencia y el detalle del precio | Kevin | F3 |
| **F6 — Paneles de posición** (hecho) | El panel del chofer muestra sus coordenadas y hace cuánto envió su posición; el del pasajero, cuántos choferes hay cerca y a qué distancia está el más cercano. Solo front, sin cambios en la API | Kevin | F5 |
| **E1 — Playwright** (hecho; detalle en `docs/pruebas-e2e.md`) | Pruebas end-to-end del flujo real en el navegador (login, pedir, aceptar, finalizar, viaje ajeno 404, variante B, carrera de aceptaciones) contra el stack de producción local, en `e2e/`. En el CI, después de la comprobación de humo | Kevin + Sebas | F3, ADR 0017 |
| **C1 — K6** (hecho; la tabla y la conclusión del estrés están en `docs/pruebas-de-carga.md` sección 6) | Pruebas de carga y estrés en `k6/`: estimaciones concurrentes, lluvia de ubicaciones y aceptaciones simultáneas, con perfiles `demo`, `carga` y `estres`, destinos `desarrollo` y `produccion`, umbrales y reporte HTML. En el CI corre el perfil `demo` contra `desarrollo` (`carga.yml`) | Kevin + Diego | ADR 0017 |
| **O1 — Despliegue + CD** (hecho; detalle en `docs/despliegue.md`) | Compose de producción con Caddy como única entrada y HTTPS con dominio, imágenes en GHCR, CD por SSH con vuelta atrás, comprobación de humo y respaldos | Kevin | ADR 0021 |

## Orden recomendado

1. **O1 (despliegue)** y **F1 (front base)** en paralelo; O1 no depende del front.
2. **F2 (mapa en vivo)** y **F3 (pantallas)** sobre F1, con **T1** acompañando cada pantalla.
3. **E1 (Playwright)** cuando el flujo está en Vue.
4. **C1 (K6)** en paralelo; no depende del front.

## Diseño (estilo app de viajes)

- El **mapa es el protagonista**: ocupa el centro, con los choferes como marcadores que se mueven y el viaje encima.
- **Mobile-first**: un panel inferior (bottom sheet) con las acciones (pedir, estimar, estado del viaje); en escritorio, panel al costado.
- daisyUI para los componentes (botones, tarjetas, alertas, navbar), con una paleta propia para que no se vea genérico.
- Claridad antes que adorno: estados del viaje con color e insignia, y el precio y el tiempo siempre visibles.

## Cuándo está terminado cada módulo

`npm test` y `npm run lint` pasan, el audit no marca altas ni críticas, el CI del PR está en verde, los docs y el ADR afectados están actualizados, y el PR fue revisado. Para F1–F3, además: funciona en viewport de móvil y de escritorio, y el front no pide nada a internet (lo verifica T1).
