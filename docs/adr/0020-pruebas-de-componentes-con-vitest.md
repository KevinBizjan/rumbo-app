# ADR 0020 — Probamos los componentes del front con Vitest

- **Estado:** propuesto
- **Fecha:** 2026-10-31
- **Participaron:** Diego (propuesta); la revisa Sebas en el pull request

## Contexto

Los 77 tests de `frontend/tests` corren con `node:test` y cubren dos cosas: la lógica pura de `frontend/src/lib` y las reglas de seguridad del código fuente. Ninguno monta un componente `.vue` ni un composable con estado reactivo, así que reglas como "el botón de pedir viaje queda deshabilitado si no hay choferes cerca", "un arrastre del mapa no elige un punto" o "una estimación vieja no pisa a una nueva" no tienen una prueba que las sostenga.

Un componente `.vue` no es JavaScript: hay que compilar su `<script setup>` y su plantilla antes de ejecutarlo, y hace falta un DOM. Restricciones: el front es JavaScript sin TypeScript, la defensa es sin internet, `npm test` tiene que seguir exactamente igual, las pruebas no pueden depender del backend ni de Docker, y lo que dependa del tiempo (consulta periódica, cuenta regresiva, espera antes de estimar) no puede resolverse durmiendo de verdad.

## Opciones consideradas

### Opción A — Vitest + @vue/test-utils + happy-dom
- Ventajas:
  - Vitest usa el mismo pipeline de Vite del proyecto: el `.vue` se compila con el mismo plugin que el build, así que se prueba lo que se despliega y no una copia de la compilación.
  - Trae lo que estas pruebas necesitan sin escribir infraestructura: reemplazo de módulos (`vi.mock` sobre `lib/api.js` y `lib/sse.js`) y relojes falsos (`vi.useFakeTimers`, `advanceTimersByTimeAsync`).
  - @vue/test-utils es la librería oficial de Vue para montar, buscar y disparar eventos; un `wrapper.find(...)` se explica solo en la oral.
  - happy-dom es liviano y rápido, y ya implementa `matchMedia`, `sessionStorage` e `history`, que usan el router y los composables.
- Desventajas:
  - Tres dependencias de desarrollo nuevas en el front, que se suman a la superficie del `npm audit`.
  - Un segundo ejecutor de tests: la lógica pura sigue en `node:test` y los componentes pasan a Vitest, con su propio comando y otra forma de escribir las aserciones.
  - happy-dom no es un navegador: no calcula el layout (`getBoundingClientRect` devuelve ceros) y su `ResizeObserver` no notifica nunca. El mapa se prueba con su tamaño por defecto y no se puede probar cómo reacciona a que cambie el tamaño de la pantalla.

### Opción B — `node:test` con jsdom y un cargador propio de archivos `.vue`
- Ventajas:
  - Un solo ejecutor y un solo comando, `npm test`.
  - Nada de Vitest.
- Desventajas:
  - `node:test` no entiende `.vue`. Habría que escribir un cargador (`module.register`) que llame al compilador de Vue y resuelva el `<script setup>`, reimplementando lo que ya hace `@vitejs/plugin-vue`. Es código del equipo que hay que mantener y defender, y se puede desviar de lo que compila el build real.
  - El reemplazo de módulos ESM en `node:test` requiere una bandera experimental, y los relojes falsos son más pobres que los de Vitest para promesas encadenadas.
  - No ahorra dependencias: jsdom y @vue/test-utils harían falta igual. Además jsdom no implementa `matchMedia`.

### Opción C — Dejar los componentes para Playwright (módulo E1)
- Ventajas:
  - Navegador real: layout, eventos de puntero y CSS verdaderos, sin simulacros.
  - No agrega dependencias a las de E1.
- Desventajas:
  - Para comprobar una regla de una pantalla hay que levantar Docker, los tres servicios, el front y los datos de prueba, y un fallo puede venir de cualquiera de ellos.
  - Muchos casos de borde no se pueden forzar con el backend real: una respuesta tardía, un error 422 de la estimación, una oferta que vence en 20 segundos o un 404 del perfil del chofer.
  - Es lento como retroalimentación mientras se programa. E1 prueba el recorrido completo; no sirve para cada regla suelta.

## Decisión

Opción A, con happy-dom como entorno de DOM. Los tests de componentes, vistas, composables y router viven en `frontend/tests-componentes/`, con configuración en `frontend/vitest.config.js` (hereda `vite.config.js`), y se corren con `npm run test:frontend`, que también entra en el CI. `npm test` no cambia. Las llamadas al backend se reemplazan en `lib/api.js` (`pedir`) y en `lib/sse.js` (`seguirViaje`) para que no haya red, y el tiempo se controla con relojes falsos.

## Consecuencias

- Las reglas de pantalla quedan cubiertas sin backend ni Docker, en pocos segundos y con casos que la API real no deja provocar.
- La carpeta `frontend/tests-componentes/` no matchea el patrón de `npm test` (`frontend/tests/**`), pero sí la recorre `seguridad-fuente.test.js`: las pruebas también cumplen las reglas de seguridad del código fuente (sin URLs externas, imports con extensión).
- `npm run audit` (umbral alto) sigue pasando, pero `@vue/test-utils` arrastra una advertencia moderada de `minimatch` a través de `js-beautify`. Es una dependencia de desarrollo que no entra en el build ni en los contenedores.
- El front pasa a tener dos ejecutores. Cada archivo nuevo se ubica según lo que prueba: lógica pura en `frontend/tests`, componentes y composables en `frontend/tests-componentes`.
- Como `pedir` está reemplazado, estas pruebas no detectan que cambie un contrato de la API ni una ruta mal escrita: eso lo cubren los tests de integración del backend y E1. Tampoco prueban estilos ni distribución en pantalla.
- Los eventos de puntero y los relojes falsos se arman en `tests-componentes/apoyo/`; ahí queda lo que cambiaría si se reemplaza el entorno de DOM.

## Qué nos haría cambiar de decisión

Que `npm run audit` marque una vulnerabilidad alta o crítica en Vitest o en happy-dom sin versión corregida; que el front deje de usar Vite (el motivo principal de la opción A); o que los simulacros del entorno crezcan hasta costar más que lo que valen, en cuyo caso se evalúa mover esa parte a las pruebas de componentes de Playwright en E1.
