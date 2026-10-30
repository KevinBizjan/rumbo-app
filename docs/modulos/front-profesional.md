# Módulo S4 — Front profesional, responsive y mapa en vivo

Origen: corrección del profesor (la app tiene que verse profesional y funcional, responsive para móvil, con mapa en vivo donde se vea a los choferes). El profesor aceptó Tailwind. Decisiones en los ADR [0014](../adr/0014-tailwind-para-el-front.md) (Tailwind) y [0015](../adr/0015-mapa-en-vivo-propio-y-posicion-del-chofer-en-operador.md) (mapa en vivo y posición del chofer en el operador).

Este módulo **no reescribe el front**: lo pule. Sigue siendo HTML + JavaScript ESM sin framework ni bundler (`CLAUDE.md` §2 y §10). Tailwind es solo la hoja de estilos; el mapa es el SVG propio que ya existe, mejorado.

## Alcance

1. **Tailwind** como única herramienta de build del front (ADR 0014).
2. **Diseño profesional y responsive**, pensado para móvil, consistente entre todas las pantallas.
3. **Mapa en vivo** más prolijo, con la zona de operación y los choferes moviéndose.
4. **Vista de control del operador**: todos los choferes en viaje, en el mapa, en tiempo real. Necesita extender `GET /operador/viajes` (ADR 0015).

Queda **fuera**: cambiar la lógica de negocio (valida y autoriza el backend, no la pantalla), agregar roles o pantallas nuevas, y tiles de mapa de internet.

## Orden de trabajo

1. **Preparación** (hecho en este módulo): ADR 0014 y 0015, `CLAUDE.md` actualizado, este documento.
2. **Toolchain de Tailwind**: `devDependency`, `tailwind.config.js`, `web/css/tailwind-input.css` con `@layer components` (botón, tarjeta, insignia, tabla, nav), salida versionada en `web/css/tailwind.css`, script `npm run build:web`, verificación en el CI de que el CSS versionado coincide con el generado.
3. **Base y componentes compartidos**: layout, encabezado con navegación responsive (menú para móvil), y las clases de componente en `ui.js`. Se mantiene el modo oscuro.
4. **Migración página por página**, verificando en el navegador y en viewport de móvil, con los tests de `web/` en verde: inicio → pasajero → chofer → operador → administrador → escenario → observabilidad → mediciones.
5. **Mapa en vivo**: mejorar `web/js/mapa.js` (zona de operación, choferes como marcadores con transición suave y etiqueta, origen/destino).
6. **Operador en vivo**: extender `GET /operador/viajes` con la posición del chofer asignado (documentar antes en `docs/api.md`), y dibujar los choferes moviéndose en su mapa.

## Reglas que no cambian

- El front no baja nada de internet: sin Tailwind por CDN, sin Google Fonts, sin tiles de mapa externos. Lo verifica `web/tests/seguridad-web.test.js`.
- Todo texto de la API se inserta con `textContent`, nunca `innerHTML`.
- La validación y la autorización están en el backend. La pantalla solo refleja lo que la API permite.
- El `tailwind.css` generado se versiona, para que la defensa no dependa de un build ni de internet.

## Reparto sugerido

El front es el área de Sebas (S1–S3). Este módulo se coordina con él. La extensión de `GET /operador/viajes` toca `trips` (Diego) y el puerto de ubicaciones; se hace con su ADR y sus tests (integración y seguridad), como cualquier endpoint.

## Relación con los otros frentes nuevos

Son módulos aparte y no dependen de este: **despliegue + CD** (que el sistema quede accesible y se despliegue solo) y **carga con K6** (mejor forma de demostrar la concurrencia, sin reemplazar los tests de `node:test`). El orden recomendado es despliegue primero (hace falta igual para la semana de ataque), y el front en paralelo.
