# Front profesional (detalle de F1–F3 y T1)

Parte del plan de `fase-2-produccion.md`. Reescribe el front como app Vue con diseño estilo app de viajes. Decisiones en los ADR [0014](../adr/0014-tailwind-para-el-front.md) (Tailwind + daisyUI), [0016](../adr/0016-vue-3-y-vite-para-el-front.md) (Vue 3 + Vite) y [0015](../adr/0015-mapa-en-vivo-propio-y-posicion-del-chofer-en-operador.md) (mapa en vivo).

## Estado: F1 hecho

La app nueva vive en `frontend/` (workspace `@rumbo/frontend`) y **convive** con la web actual (`web/`, puerto 8080), que sigue sirviendo la demo hasta llegar a paridad.

- **Cómo correrla:** con los servicios levantados, `npm run dev:frontend` abre `http://localhost:5173`. `npm run build:frontend` genera `frontend/dist` (estático, sin internet en el navegador; no se versiona).
- **CORS:** `CORS_ORIGENES` incluye `http://localhost:5173` (ver `.env.example`).
- **Qué incluye:** layout estilo app de viajes (mapa protagonista, panel inferior en móvil y panel flotante en escritorio, tema claro y oscuro), router con guardas por rol, sesión, cliente de la API con `Idempotency-Key`, SSE con reconexión, mapa en vivo propio en SVG con choferes moviéndose, inicio (login, registro y accesos de demo) y la **pantalla del pasajero completa**.
- **Pantalla del pasajero:** el origen y el destino se eligen **tocando un mapa interactivo** (arrastrar, zoom, recentrar), sin listas de lugares. El mapa dibuja la zona de servicio y los choferes disponibles cerca (ADR 0018); si el origen cae fuera de la zona o no hay choferes, lo avisa antes de pedir y deshabilita el botón. La estimación se calcula sola al tener los dos puntos y los errores se muestran en lenguaje claro (`VIAJE_EXCEDE_MAXIMO` pasa a "Ese destino queda demasiado lejos"). Después de pedir: seguimiento en vivo, cancelar y pasar al viaje activo.
- **Pendiente (F3):** chofer, operador y administrador (hoy muestran una pantalla de transición que enlaza a la versión actual), agendar viajes (variante B), historial y notificaciones, y escenario, observabilidad y mediciones.
- **Pendiente (F2):** la vista del operador con todos los choferes en el mapa (necesita extender `GET /operador/viajes`, ADR 0015). La zona de servicio y los choferes cercanos ya se dibujan en el mapa del pasajero.
- **Tests:** `frontend/tests` (48, con `node:test`) cubren API y mensajes de error, SSE, formato, distancias y zonas, proyección del mapa (encuadre, arrastre y zoom), sesión y las reglas de seguridad del código fuente.

## Stack

- **Vue 3 + Vite**, en JavaScript (sin TypeScript). Componentes `.vue` con `<script setup>`.
- **Tailwind + daisyUI** para el estilo, integrados en el build de Vite.
- **Vue Router** para las vistas por rol. Pinia solo si hace falta estado compartido.
- Mapa en vivo: el SVG propio (sin tiles de internet), mejorado.

## Qué se reutiliza del front actual

La lógica que no depende del DOM se adapta a composables, no se tira:

- Cliente de la API e idempotencia (`api.js`), SSE con reconexión (`sse.js`), sesión en `sessionStorage` (`sesion.js`), formato (`formato.js`), proyección y dibujo del mapa (`mapa.js`), lugares con nombre (`puntos.js`).

## Estructura (propuesta)

- La app Vue se desarrolla en paralelo; el front actual (`web/` estático) **sigue sirviendo la demo** hasta que la app Vue llegue a paridad. Recién ahí el contenedor `web` del compose pasa a servir el build de Vite.
- Composables para la API, la sesión, el SSE y el mapa; componentes de layout (navbar, bottom sheet, tarjeta, insignia) con daisyUI; una vista por rol.

## Offline y seguridad (no cambian)

- El build no referencia nada de internet: sin Tailwind por CDN, sin Google Fonts, sin tiles de mapa externos.
- Todo texto de la API se muestra por binding de Vue (equivale a `textContent`), nunca como HTML sin escapar.
- La validación y la autorización están en el backend; la pantalla solo refleja lo que la API permite.

## Tests del front (T1)

Hoy `web/tests/seguridad-web.test.js` revisa los archivos de `web/`. Con un bundle de Vite eso no sirve (un bundle de framework contiene `innerHTML` por dentro), así que los tests pasan a revisar el **código fuente** de los componentes: que no haya URLs externas, que no se use HTML sin escapar, y que no se llame a `/interno` ni se filtren claves. Se suman pruebas de componentes y, en E1, Playwright para el flujo end-to-end.

## Coordinación

El front es el área de Sebas. La extensión de `GET /operador/viajes` toca `trips` (Diego), con su ADR, su documentación y sus tests.
