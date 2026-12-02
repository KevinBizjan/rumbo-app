# Rumbo — Plataforma de viajes

Backend en Node.js del TFI de Programación IV (UTN FRRe, 2026). Grupo 2: **Kevin Bizjan, Sebastián Flores, Diego Gómez**. Variante obligatoria: **B, viajes programados**.

- Un pasajero pide un viaje inmediato o lo agenda para más tarde; ve el precio estimado antes de confirmar.
- El sistema busca choferes cercanos, les ofrece el viaje y **el primero que acepta lo toma**: un viaje tiene un solo chofer y un chofer un solo viaje activo, aun con aceptaciones y cancelaciones simultáneas.
- Las ofertas vencen solas (aunque el chofer haya cerrado la app) y pasan al siguiente candidato; sin candidatos el viaje queda `sin_choferes_disponibles`.
- El pasajero sigue el estado y la posición del chofer en tiempo real (SSE); al terminar se calcula la tarifa final y se registra el cobro (simulado).
- Aguanta 500 choferes enviando su ubicación cada 2 s sin degradar la solicitud de viajes.

Tres servicios independientes (`identity`, `trips`, `location`), cada uno con su base PostgreSQL, sobre arquitectura hexagonal.

**Para corregir:** [`docs/guia-de-arranque.md`](docs/guia-de-arranque.md) explica cómo levantar el sistema en una máquina limpia y [`docs/guia-de-pruebas.md`](docs/guia-de-pruebas.md) recorre todo lo que hace, con lo que se debería ver y la prueba automática de cada punto.

## Ver la aplicación completa

Con Docker Desktop encendido:

```
npm ci
npm run produccion:local
```

Abrir http://localhost:8080 y entrar por **Accesos rápidos** con los usuarios de prueba (más abajo). Es la aplicación en Vue, con mapa, viaje en vivo, comprobante y los paneles de cada rol.

La pantalla que aparece con `docker compose up` (sección "Puesta en marcha") es una interfaz mínima para probar los servicios y correr los tests.

## Requisitos

Node.js 22, Docker Desktop (Docker Compose) y Git.

## Puesta en marcha

```
copy .env.example .env          # en Linux/macOS: cp .env.example .env
docker compose up -d --build
npm ci
npm run setup
npm test
```

Después de `setup` los tres servicios quedan listos (`/ready` responde 200) y se puede ejecutar la colección de la demo en `demo/`. El front (http://localhost:8080) no necesita nada más: arma las URLs de los servicios con el host desde el que se abre.

Para ensayar la demo conviene un `.env` con `LOGIN_LIMITE=30` (con 5 por minuto, los accesos rápidos de la web agotan el límite de logins), y para las demos 4 y 7 los valores de `docs/front-demo.md` sección 3.

| Componente | URL |
|---|---|
| identity | http://localhost:3001 |
| trips | http://localhost:3002 |
| location | http://localhost:3003 |
| web (front mínimo) | http://localhost:8080 |

Cada servicio expone `/health` (proceso vivo) y `/ready` (base disponible y migraciones aplicadas).

## Front y demo

HTML, CSS y JavaScript nativos (módulos ES), sin build ni librerías, servido por nginx. No sube la nota: sirve para mostrar el sistema.

| Página | Qué muestra |
|---|---|
| `index.html` | Login, registro, accesos rápidos con los usuarios de prueba (`MODO_DEMO` en `web/js/config.js`), estado de los cuatro servicios y guion de la demo |
| `pasajero.html` | Estimar, pedir, agendar (variante B), estado en vivo por SSE con mapa, cancelar, historial, notificaciones y consulta de un viaje por id (404 si es ajeno) |
| `chofer.html` | Perfil, disponibilidad, ubicación (punto de prueba y envío periódico), ofertas con cuenta regresiva, en camino, iniciar, finalizar |
| `operador.html` | Viajes en curso con mapa y cancelación con motivo |
| `admin.html` | Habilitar choferes, tarifa y zonas con vista previa en el mapa |
| `escenario.html` | Un pasajero y tres choferes a la vez: aceptar a la vez, cancelar y aceptar a la vez, cerrar app |
| `observabilidad.html` | Estado de los servicios con línea de tiempo, recorrido de un error con su `idCorrelacion`, guion del incidente |
| `mediciones.html` | Gráficos de la tarea pesada y de la carrera a partir de `docs/mediciones-datos/` |

Todas tienen la consola de requests (método, ruta, estado, milisegundos, `Idempotency-Key`, `idCorrelacion`, copiar como curl y reintentar con la misma clave). **Prioridades entregadas** (`docs/front-demo.md` sección 9): P1 completa, P2 completa, P3 parcial (modo oscuro, celular, desglose del precio, "hace N s"); sin campana de notificaciones ni atajos de teclado.

Los accesos rápidos de `index.html` piden una vez, por pestaña, las contraseñas de los usuarios de prueba (las de la tabla de abajo): no están escritas en el código del front. La carpeta `demo/` tiene la colección de requests (`.http`, extensión REST Client de VS Code; copiar `demo/.env.example` a `demo/.env` y completar las contraseñas) numerada para probar las reglas del sistema una por una: ciclo completo, 50 aceptaciones, cancelación simultánea, oferta que vence, viaje ajeno, variante B, idempotencia, 429, bloques de operación y carga de 500 choferes.

## Roles y permisos

| Acción | pasajero | chofer | operador | administrador |
|---|---|---|---|---|
| Registrarse / iniciar sesión | sí | sí | — (lo crea el seed) | — (lo crea el seed) |
| Estimar, pedir y agendar viajes | sí | — | — | — |
| Ver un viaje | el suyo | el asignado u ofertado | cualquiera | — |
| Cancelar un viaje | el suyo (antes de en curso) | el asignado (antes de en curso, con motivo) | cualquiera no terminal, con motivo | — |
| Aceptar oferta, en camino, iniciar, finalizar | — | el asignado u ofertado | — | — |
| Perfil del vehículo, disponibilidad, ubicación | — | sí | — | — |
| Seguimiento en tiempo real | el suyo | el asignado | — | — |
| Historial y notificaciones | los suyos | los suyos | — | — |
| Viajes en curso (panel) | — | — | sí | — |
| Habilitar choferes, configurar la tarifa y las zonas | — | — | — | sí |

La verificación se hace en el servidor: un recurso ajeno responde 404 y un rol no permitido responde 403.

## Usuarios de prueba

Creados por `npm run setup`.

| Email | Rol | Contraseña |
|---|---|---|
| `admin@rumbo.test` | administrador | `Admin-2026-Rumbo` |
| `operador@rumbo.test` | operador | `Operador-2026-Rumbo` |
| `pasajero1@rumbo.test`, `pasajero2@rumbo.test` | pasajero | `Pasajero-2026-Rumbo` |
| `chofer1@rumbo.test` … `chofer4@rumbo.test` | chofer (habilitados) | `Chofer-2026-Rumbo` |
| `chofer5@rumbo.test` | chofer (no habilitado) | `Chofer-2026-Rumbo` |

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev:identity`, `dev:trips`, `dev:location` | Arranca un servicio en el host con recarga |
| `npm run start:identity`, `start:trips`, `start:location` | Producción |
| `npm run migrar` / `seed` / `setup` | Esquema, datos de prueba, ambos |
| `npm test` | Todos los tests (incluye `web/tests`: SSE, mapa, consola de requests y reglas de seguridad del front) |
| `npm run test:concurrencia` | Solo las carreras |
| `npm run test:frontend` | Componentes, vistas, composables y router del front con Vitest (no necesita Docker ni los servicios) |
| `npm run lint` | ESLint |
| `npm run audit` | `npm audit` (altas y críticas) |
| `npm run simular` | Simulador de 500 choferes |
| `npm run demo:preparar` | Deja el sistema listo para la demo: reinicia con datos limpios (pide confirmación), carga el seed y comprueba servicios, datos y `.env`. `-- --sin-borrar` conserva los datos y `-- --solo-comprobar` no toca Docker |
| `npm run medir:solicitud`, `medir:carrera` | Mediciones con autocannon |
| `npm run produccion:local` | Levanta el stack de producción (Caddy, imágenes de producción, datos de prueba) en esta máquina. `npm run produccion:tunel` lo publica con ngrok y `npm run produccion:bajar` lo apaga. Ver `docs/despliegue.md` |
| `npm run humo -- --url <direccion>` | Comprobación de humo de un despliegue: front, salud de los servicios, rutas internas cerradas y un login real. Ver `docs/despliegue.md` |
| `npm run dev:frontend` | App Vue nueva en modo desarrollo (`http://localhost:5173`, con recarga). Necesita los servicios levantados |
| `npm run e2e` | Pruebas end-to-end con Playwright en un navegador real (Chromium, sin ventana) contra el stack de producción local (`npm run produccion:local`, con `URL_TESELAS=` vacía y `LOGIN_LIMITE=100` en `despliegue/.env`). Dirección con `E2E_URL` (por defecto `http://localhost:8088`). La primera vez: `npx playwright install chromium`. Ver `docs/pruebas-e2e.md` |
| `npm run e2e:ver` | Las mismas pruebas con el navegador visible y ralentizado, para la demo (`E2E_LENTO` en milisegundos, 400 por defecto) |
| `npm run e2e:reporte` | Abre el reporte HTML de la última corrida (pasos, capturas, video y trace de lo que falló) |
| `npm run produccion:carga` | `produccion:local` listo para K6: puerto 8088, `LOGIN_LIMITE` alto, `URL_TESELAS` vacía, `OLEADA_TAMANO=10` y Postgres publicado solo en `127.0.0.1:5433`. Ver `docs/despliegue.md` |
| `npm run k6:preparar`, `k6:preparar:desarrollo` | Deja los usuarios, los choferes de la carrera y la base limpia para las pruebas de carga (producción local o compose de la raíz) |
| `npm run k6:demo`, `k6:carga`, `k6:estres` | Pruebas de carga y estrés con K6 contra producción local, con reporte HTML en `k6/resultados/`. Necesitan K6 instalado. `node k6/correr.js <escenario> --perfil <demo|carga|estres> --destino <desarrollo|produccion>` elige a mano. Ver `docs/pruebas-de-carga.md` |
| `npm run build:frontend` | Genera la app Vue en `frontend/dist` (archivos estáticos; lo único que el navegador baja de internet son las teselas del mapa, ADR 0022) |

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/guia-de-arranque.md`](docs/guia-de-arranque.md) | Cómo levantar el sistema en una máquina limpia (Windows, macOS o Linux), con lo que se debería ver en cada paso |
| [`docs/guia-de-pruebas.md`](docs/guia-de-pruebas.md) | Todo lo que hace la aplicación, rol por rol, con la prueba automática que respalda cada punto |
| [`docs/requisitos.md`](docs/requisitos.md) | Lo que exige la cátedra (reemplaza al enunciado) |
| [`docs/arquitectura.md`](docs/arquitectura.md) | Servicios, hexagonal, puertos, configuración, ciclo de vida |
| [`docs/modelo.md`](docs/modelo.md) | Entidades, invariantes, estados y esquema SQL |
| [`docs/api.md`](docs/api.md) | Endpoints, errores y contrato SSE |
| [`docs/planificacion.md`](docs/planificacion.md) | Reparto por integrante y cronograma |
| [`docs/modulos/`](docs/modulos) | Módulos de Kevin, Diego y Sebas, y módulo de cierre |
| [`docs/front-demo.md`](docs/front-demo.md) | Qué muestra la web en la presentación y en qué orden se construye |
| [`docs/adr/`](docs/adr) | Decisiones de arquitectura |
| [`docs/pruebas-e2e.md`](docs/pruebas-e2e.md) | Pruebas end-to-end con Playwright: qué cubren, cómo correrlas, cómo mostrarlas en la defensa y cómo editarlas |
| [`docs/pruebas-de-carga.md`](docs/pruebas-de-carga.md) | Pruebas de carga y estrés con K6: escenarios, perfiles, destinos, cómo correrlas, reportes y límites |
| [`docs/despliegue.md`](docs/despliegue.md) | Cómo publicar en un servidor, actualizar, volver atrás, respaldar y el CD |
| [`docs/mediciones.md`](docs/mediciones.md) | Informe de medición |
| [`demo/observabilidad.md`](demo/observabilidad.md) | Demos de operación, Grafana Cloud y el servicio caído (el tablero está en `docs/observabilidad/tablero.json`) |
| [`docs/ataque.md`](docs/ataque.md) | Fase de ataque cruzado: estado a la fecha de entrega y formato de la bitácora |
| [`docs/entorno-ataque.md`](docs/entorno-ataque.md) | Hoja que se entrega al grupo atacante |
| [`CLAUDE.md`](CLAUDE.md) | Reglas de trabajo para Claude y el equipo |

## Declaraciones

- **Vulnerabilidades de `npm audit` sin corregir:** ninguna alta ni crítica. Quedan ocho moderadas, todas en herramientas de desarrollo y prueba que ningún servicio importa en producción: `autocannon` (a través de `hyperid` y `uuid`; solo corre cuando se ejecutan las mediciones) y `@vue/test-utils` (a través de `js-beautify`, `editorconfig`, `glob` y `minimatch`).
- **Revisión de pull requests:** la mayoría tiene comentarios o revisión de otro integrante en GitHub. En #3 y #23 no quedó un comentario escrito: los integró otro integrante (Diego Gómez y Sebastián Flores).
- **Código reutilizado de otra materia o trabajo:** ninguno.
- **Reducción de alcance:** no corresponde (grupo de tres integrantes).
