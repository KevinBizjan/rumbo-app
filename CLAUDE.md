# Reglas para Claude (y para el equipo)

Proyecto: **Rumbo**, plataforma de viajes. TFI de Programación IV (UTN FRRe), grupo 2: Kevin, Diego y Sebas. Variante obligatoria: **B, viajes programados**. El código se defiende en una oral individual: todo lo que se escriba tiene que poder explicarse línea por línea por quien lo entrega.

## 1. Antes de escribir código

1. Leé este archivo, `docs/arquitectura.md`, `docs/modelo.md`, `docs/api.md` y la sección del módulo que te asignaron en `docs/modulos/`, junto con los documentos que ese módulo cite (por ejemplo `docs/front-demo.md` en S3). `docs/requisitos.md` tiene todo lo que exige la cátedra y es la fuente de verdad: el enunciado original no está en el repositorio.
2. Implementá **solo** lo que pide el módulo y esos documentos. Si algo no está escrito, no se hace. Si un documento es ambiguo o se contradice, preguntá antes de inventar.
3. Si cambiás el modelo, la API o una decisión, actualizá `docs/modelo.md`, `docs/api.md` o el ADR en el mismo cambio.

## 2. Stack fijo (no proponer alternativas)

Node.js 22, **JavaScript ESM** (`"type": "module"`, imports con extensión `.js`), Express 5, PostgreSQL con `pg` y SQL directo, zod, jose, argon2, helmet, cors, express-rate-limit, `node:test`. Más lo que pidió el otro profesor en K4: `pino`, OpenTelemetry (SDK y exportadores OTLP) y el cliente de Redis. Sin TypeScript, sin ORM, sin NestJS, sin otras librerías en los servicios sin acordarlo con el equipo. Un `package-lock.json` versionado; `engines.node` declarado.

El **front** (`web/`) se reescribe como app profesional (corrección del profesor): **Vue 3 + Vite**, en **JavaScript** (sin TypeScript), con estilos **Tailwind CSS + daisyUI**, diseño estilo app de viajes (mapa protagonista, mobile-first) y mapa en vivo propio en SVG sobre teselas de OpenStreetMap (ADR 0022; sin internet queda el plano sin calles). Vite genera archivos estáticos que el contenedor web sirve: lo único que el navegador baja de internet son las teselas del mapa. Para pruebas se agregan **Playwright** (end-to-end) y **K6** (carga), que se suman a la suite de `node:test`, no la reemplazan. Los componentes, vistas y composables del front se prueban con **Vitest** + **@vue/test-utils** + happy-dom (ADR 0020), sin backend ni Docker, con `npm run test:frontend`. Decisiones en los ADR 0014 (Tailwind/daisyUI), 0016 (Vue/Vite), 0017 (Playwright/K6) y el plan en `docs/modulos/fase-2-produccion.md`. Ninguna otra dependencia del front sin acordarlo con el equipo; la lógica de negocio sigue en el backend, no en la pantalla.

## 3. Arquitectura hexagonal (obligatoria, se verifica con lint y tests)

- `src/dominio/` **no importa** Express, `pg`, zod, jose, argon2, `shared` ni nada de `infra/`. Solo imports relativos dentro de `dominio/` y `node:crypto`.
- Toda dependencia externa entra por un **puerto** (`dominio/puertos/`, contrato en JSDoc) con **dos adaptadores como mínimo**: el real y uno en memoria para tests.
- Existe **un solo** `composicion.js` por servicio; es el único que conoce adaptadores concretos.
- Los casos de uso reciben sus puertos por parámetro (función que devuelve la función del caso de uso). Los que tocan varias tablas usan `UnidadDeTrabajo`.
- Los errores de negocio son `ErrorDeDominio` con `codigo` (definido en `dominio/errores.js`). Solo `infra/http` los traduce a HTTP.
- Orden de trabajo dentro de un módulo: dominio → puertos → adaptadores en memoria → tests de dominio → adaptadores pg y migraciones → HTTP → tests de integración, seguridad y concurrencia.
- Cada adaptador de persistencia tiene un test de contrato que corre la misma suite contra memoria y pg.

## 4. Estilo de código

- Nombres de funciones, variables, archivos, carpetas, tablas y campos de la API en **español**, sin tildes ni `ñ` en identificadores. Archivos en `kebab-case.js`, funciones en `camelCase`, clases en `PascalCase`. Coincidí con los nombres de `docs/`.
- **Casi sin comentarios.** El código se explica con buenos nombres y funciones chicas. Comentá solo el *por qué* de algo no evidente (un orden de bloqueo, una restricción de la base), en una línea. Nada de JSDoc por función, ni comentarios que repiten el código, ni bloques decorativos. La única excepción son los contratos de los puertos (`@typedef` con sus métodos).
- Funciones cortas, un solo nivel de abstracción, sin herencia salvo `ErrorDeDominio`. Sin patrones ni capas que el modelo no pida.
- Sin código muerto, sin `TODO` dentro del código entregado, sin `console.log` (usar el logger), sin emojis.
- Importes de dinero **siempre enteros en centavos**. Nunca `number` con decimales para plata.
- Fechas: `Date`/ISO 8601 en UTC. El tiempo se obtiene del puerto `Reloj`, no de `Date.now()` dentro del dominio.

## 5. Seguridad: checklist para cada endpoint nuevo

- [ ] Autenticado (JWT) salvo que `docs/api.md` diga público.
- [ ] Rol verificado con `requerirRol`.
- [ ] **Propiedad del recurso verificada en el caso de uso**, contra la relación real. Recurso ajeno → 404.
- [ ] Cuerpo, ruta, query y encabezados propios (`Idempotency-Key`) validados con un esquema zod `.strict()`. Los ids son `uuid` validados.
- [ ] Rate limit si es login, registro, estimación, solicitud de viaje o ubicación.
- [ ] `Idempotency-Key` si crea algo, cobra o dispara un efecto externo.
- [ ] SQL **siempre parametrizado** (`$1, $2`). Nunca concatenar valores en una consulta.
- [ ] La respuesta no incluye hashes, tokens, stacks ni mensajes de la base.
- [ ] Hay un test negativo (ajeno, rol equivocado, campo extra, valor límite).

## 6. Concurrencia y event loop

- Prohibido leer, decidir y escribir sin protección. Toda decisión sobre un dato compartido se hace bajo `SELECT ... FOR UPDATE`, con restricción de la base, o ambas.
- **Orden de bloqueo global: viaje, luego chofer.** Nunca bloquear un chofer y después un viaje. Al bloquear varios viajes: `ORDER BY id` o `SKIP LOCKED`.
- No hacer llamadas de red dentro de una transacción salvo que el módulo lo indique.
- Nada sincrónico pesado en el camino de un pedido: sin `*Sync` (fs, crypto), sin bucles largos, sin `JSON.parse` de datos enormes. El hasheo va con `argon2` asíncrono.
- Los vencimientos se guardan como fecha en la base y los procesa un worker; no se usa `setTimeout` por entidad.
- Los tests de concurrencia verifican **el dato final** en la base, no solo la ausencia de errores.

## 7. Tests

- `node:test` + `node:assert/strict`. Un comando: `npm test`. No se comitea un test fallando ni con `.skip`.
- Carpetas por servicio: `tests/dominio` (sin HTTP ni base), `tests/integracion` (base real), `tests/seguridad`, `tests/concurrencia`, `tests/contratos`, más `tests/arquitectura.test.js`.
- Los tests de dominio usan adaptadores en memoria y `Reloj` manual; no duermen (`sleep`) para esperar tiempo.
- Cada test de integración deja la base en estado conocido al empezar (truncar las tablas que usa).
- Se testean las reglas difíciles y los bordes, no la cobertura por número.
- Los tests HTTP levantan la app en un puerto efímero y usan `fetch`.

## 8. Configuración y operación

- Toda configuración sale de variables de entorno, validadas con zod al arrancar (mensaje con el nombre exacto de la variable, `process.exit(1)`). Ningún valor de conexión, clave ni URL en el código. Toda variable nueva se agrega a `.env.example` y a la tabla de `docs/arquitectura.md`.
- `/health` y `/ready` distintos. Apagado ordenado por `detener()`.
- Logs JSON con `idPedido` desde `AsyncLocalStorage`. Nunca loguear contraseñas, tokens ni la clave interna.
- Scripts npm escritos en Node o npm puro (el equipo desarrolla en Windows). Nada de bash.

## 9. Git y entrega

- Una rama por módulo o tarea, creada desde `dev`: `modulo/D2-asignacion`, `fix/…`. Los PR van a `dev`; `dev` pasa a `main` por PR cuando junta una entrega más completa. **No** se trabaja directo en `dev` ni en `main`.
- Dos tags: `congelado` (commit desplegado para el ataque cruzado, semana 10) y `entrega-final` (lo que se corrige, semana 12).
- Commits chicos con el título en formato **Conventional Commits**: `tipo(alcance): descripción`, en español, en imperativo y en minúscula (`fix(trips): bloquear el viaje antes que el chofer al aceptar oferta`). Tipos: `feat`, `fix`, `test`, `refactor`, `docs`, `chore`, `ci`, `build`. Alcance: el servicio o paquete (`identity`, `trips`, `location`, `shared`, `web`) o el área (`docker`, `deps`); se omite si no aplica. El cuerpo dice qué cambió y por qué. Todos los integrantes commitean su propio trabajo.
- Todo entra por pull request revisado por otro integrante con comentarios reales. Rotación: los PR de Kevin los revisa Diego; los de Diego, Sebas; los de Sebas, Kevin.
- Nunca secretos reales en el repo ni en el historial. `.env` está ignorado; `.env.example` lleva valores de ejemplo.
- No se sube `node_modules`. No se reescribe el historial de `main`.
- GitHub Actions (`.github/workflows/ci.yml`) corre en cada PR y push a `dev` y `main` la secuencia de corrección en una máquina limpia: `.env.example → .env`, compose, `npm ci`, lint, audit y tests. GitHub no puede bloquear el merge en este plan: **no se mergea con el CI en rojo**.
- Un módulo está **terminado** cuando: `npm test` y `npm run lint` pasan, `npm run audit` no marca altas ni críticas, el CI del PR está en verde, los docs afectados están actualizados, el ADR que corresponde está escrito, y el PR fue revisado.

## 10. Qué no hacer

- No agregar funcionalidades, endpoints, roles ni tablas que no estén en `docs/`. Si el equipo decide una capacidad nueva (por ejemplo exponer la posición del chofer en los viajes del operador para el mapa en vivo), se documenta antes en `docs/api.md`, `docs/modelo.md` y un ADR, y recién después se implementa.
- El front es una app Vue 3 + Vite con Tailwind y daisyUI, prolija, responsive y estilo app de viajes, pero **sin lógica de negocio**: valida y autoriza el backend, no la pantalla. Sigue siendo una vista sobre la API. Nada que la pantalla decida reemplaza a una validación del servidor.
- No crear abstracciones "por si acaso", ni configuración que nadie pidió, ni capas intermedias.
- No desarrollar herramientas ni código para atacar al grupo 3: ese ataque se ejecuta en clase. Sí se prepara todo lo demás de `docs/modulos/cierre.md`: el entorno de ataque, la respuesta a los hallazgos recibidos con su test y el material de la defensa.
- No usar `any` de librerías nuevas ni copiar código que el equipo no pueda explicar.

## 11. Comandos útiles

```
npm ci                    instalar dependencias
docker compose up -d      postgres + servicios + web
npm run setup             migrar y cargar datos de prueba
npm test                  todos los tests
npm run test:concurrencia solo carreras
npm run test:frontend     componentes, vistas y composables del front (Vitest)
npm run produccion:local  stack de producción en localhost:8080 (--puerto 8088 para otro)
npm run e2e               pruebas end-to-end con Playwright (necesita el stack de producción local)
npm run e2e:ver           las mismas con el navegador visible y ralentizado (E2E_LENTO en ms)
npm run e2e:reporte       abre el reporte HTML de la última corrida
npm run produccion:carga  stack de producción en localhost:8088 listo para K6 (publica Postgres en 127.0.0.1:5433)
npm run k6:preparar       usuarios y choferes de la carga (producción local); k6:preparar:desarrollo para el compose de la raíz
npm run k6:demo           pruebas de carga con K6 (también k6:carga y k6:estres), reporte HTML en k6/resultados
npm run k6:verificar      después de la carga, comprueba en la base que el dato final es consistente (k6:verificar:desarrollo para la raíz)
npm run lint
npm run audit
```
