# ADR 0016 — Reescribimos el front con Vue 3 y Vite

- **Estado:** aceptado
- **Fecha:** 2026-10-30
- **Participaron:** Kevin, Diego, Sebas

## Contexto

La corrección del profesor pide un **framework de frontend** y un diseño profesional y atractivo, estilo app funcional (tipo Uber): mapa como protagonista, mobile-first, choferes moviéndose en vivo. El front actual es HTML + JavaScript ESM sin framework. Un "framework de frontend" es de JavaScript (React, Vue, Svelte, Angular); Tailwind es CSS y no cuenta como tal.

Restricciones que no cambian: la defensa es **sin internet**, la oral exige explicar el código línea por línea, y el proyecto es en JavaScript (sin TypeScript). El backend no cambia.

## Opciones consideradas

### Opción A — Vue 3 con Vite, en JavaScript
- Ventajas:
  - Las plantillas son muy parecidas al HTML actual, así que la migración y, sobre todo, la explicación en la oral son directas.
  - `<script setup>` en JS puro, sin TypeScript, consistente con el backend.
  - Vite genera archivos estáticos (JS/CSS) que el contenedor web sirve: funciona sin internet; el build es en desarrollo y en el CI, no en la defensa.
  - Integra con Tailwind y daisyUI (ADR 0014).
- Desventajas:
  - Reescribir `web/` como componentes y rehacer la forma de los tests del front.
  - Un empaquetador y varias dependencias nuevas (antes no había ninguna en el front).

### Opción B — React con Vite
- Ventajas: el más estándar y con más material.
- Desventajas: JSX y hooks son más conceptos para defender en la oral; más distancia del HTML actual.

### Opción C — Svelte
- Ventajas: el que menos código necesita, compila a JS sin runtime.
- Desventajas: comunidad más chica; la compilación "mágica" es más difícil de justificar que una plantilla explícita.

### Opción D — Seguir con HTML + JS vanilla
- Descartada: no cumple el pedido de usar un framework de frontend.

## Decisión

Opción A: Vue 3 con Vite, en JavaScript puro. Componentes `.vue` con `<script setup>`, Vue Router para las vistas por rol, y Pinia solo si hace falta estado compartido (si no, se mantiene simple). La lógica que ya existe y no depende del DOM (cliente de la API, SSE, sesión, formato, proyección del mapa) se reutiliza adaptada a composables. El contenedor web sirve el build de Vite.

## Consecuencias

- El front pasa a ser una app de componentes, con un diseño estilo Uber (mapa protagonista, mobile-first, panel de acciones), sin cambiar la regla de que la validación y la autorización están en el backend.
- Los tests del front (`web/tests/seguridad-web.test.js` y los demás) se rehacen para revisar el **código fuente** de los componentes, no el bundle (un bundle de framework contiene `innerHTML` por dentro). Se suman tests E2E con Playwright (ADR 0017).
- El contenedor `web` del compose pasa a servir el build de Vite en vez de los archivos sueltos; el build se versiona o se genera en el CI, para que la defensa no dependa de internet.
- Se hace en una rama de módulo y en paralelo: el front actual sigue funcionando hasta que el nuevo llegue a paridad.
- `CLAUDE.md` §2 y §10 se actualizan para permitir el framework y el empaquetador en el front.

## Qué nos haría cambiar de decisión

Que el front necesite renderizado en el servidor o posicionamiento en buscadores, o que crezca tanto que la falta de tipos cause errores repetidos: se evaluaría Nuxt o sumar TypeScript.
