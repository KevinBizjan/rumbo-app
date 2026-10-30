# ADR 0014 — Usamos Tailwind CSS en el front con un CSS estático generado

- **Estado:** aceptado
- **Fecha:** 2026-10-30
- **Participaron:** Kevin, Diego, Sebas

## Contexto

Una corrección del profesor pide que la aplicación se vea profesional y sea responsive, pensada también para móvil. El front actual (`web/`) es HTML + JavaScript ESM sin dependencias ni build: un `web/css/estilos.css` escrito a mano. El profesor aceptó usar Tailwind.

Hay dos restricciones que no cambian: la defensa es **sin internet** (`requisitos.md` 8) y el test `web/tests/seguridad-web.test.js` falla si una página carga algo de una URL externa. Así que cualquier solución tiene que servir CSS local, sin pedir nada a la red en el navegador.

## Opciones consideradas

### Opción A — Tailwind con su CLI, que genera un CSS estático versionado
- Ventajas:
  - El CLI lee las clases de `web/**/*.{html,js}` y escribe un único `web/css/tailwind.css`. En el navegador no se baja nada: funciona sin internet y pasa el test de seguridad.
  - El build corre en desarrollo y en el CI, no en la defensa; el CSS generado se versiona, así que para presentar no hace falta buildear.
  - El JS sigue siendo vanilla: no hay framework ni bundler que transforme el código, y cada uno puede explicar lo que hay.
- Desventajas:
  - Agrega un paso de build al front (antes no había ninguno) y una `devDependency`.
  - Hay que recordar regenerar el CSS cuando cambian las clases (un script `npm run build:web`, y el CI lo verifica).

### Opción B — Tailwind por CDN (`<script src="cdn.tailwindcss.com">`)
- Ventajas: cero build, se prueba al instante.
- Desventajas: baja Tailwind de internet en cada carga. Rompe la defensa sin red y hace fallar el test de seguridad del front. Descartada.

### Opción C — CSS a mano, sin Tailwind
- Ventajas: sin dependencias nuevas ni build; es lo que había.
- Desventajas: un diseño profesional y responsive a mano es mucho más trabajo y más difícil de mantener consistente entre páginas. El profesor ya aceptó Tailwind.

### Opción D — Framework de JS (React/Svelte) + Tailwind
- Ventajas: es lo más parecido a un producto.
- Desventajas: es reescribir todo el front y los tests del front, con un bundler y más dependencias. Mucho más tiempo y riesgo justo antes de la entrega, para un front que ya funciona. No lo pide la corrección.

## Decisión

Opción A. Tailwind CLI como `devDependency`, `tailwind.config.js` que escanea `web/`, un `web/css/tailwind-input.css` con las directivas y unas pocas clases de componente (`@layer components`: botón, tarjeta, etc.) para que el marcado quede legible, y la salida en `web/css/tailwind.css`, versionada. Script `npm run build:web`. El front sigue siendo HTML + JS vanilla; Tailwind es solo la hoja de estilos. Sin otra dependencia del front sin acordarlo.

## Consecuencias

- El diseño es consistente y responsive con poco código, y el móvil sale con los breakpoints de Tailwind.
- El repositorio suma un paso de build del front, documentado en el README y verificado en el CI (el `tailwind.css` versionado tiene que coincidir con el que genera el CLI).
- Sin Google Fonts ni otros recursos externos: se usan fuentes del sistema, para no romper la regla de "sin internet".
- `CLAUDE.md` §2 y §10 se actualizan para permitir Tailwind y un front prolijo sin framework de JS.
