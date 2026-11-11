# Pruebas end-to-end con Playwright

Documento para la defensa. La decisión está en el [ADR 0017](adr/0017-pruebas-e2e-con-playwright-y-carga-con-k6.md); el plan, en [`fase-2-produccion.md`](modulos/fase-2-produccion.md) (módulo E1). Todo el código vive en [`e2e/`](../e2e).

## 1. Qué hace Playwright y qué cubre cada prueba

Playwright abre un **navegador real** (Chromium) contra el sistema completo ya levantado (Caddy, front, los tres servicios, Postgres y Redis) y hace lo que haría una persona: escribir, tocar botones y mirar la pantalla. Las pruebas de `node:test` y de Vitest siguen siendo las que validan las reglas; estas muestran que **todo junto funciona**, de punta a punta, en un navegador. Se suman a las otras, no las reemplazan.

Son 13 pruebas en 5 archivos (`e2e/pruebas/`):

| Archivo | Prueba | Qué comprueba, en lenguaje llano |
|---|---|---|
| `login.test.js` | el pasajero / el chofer / el operador / el administrador entra a su panel | Cada rol escribe su correo y contraseña y llega a *su* pantalla (cuatro pruebas) |
| `login.test.js` | con la contraseña incorrecta se muestra el mensaje y no se entra | El error se ve en pantalla, sigue en el inicio y no queda sesión guardada |
| `viaje-completo.test.js` | un viaje completo, del pedido al cobro | Un chofer y un pasajero a la vez, en dos navegadores: el chofer se pone disponible, el pasajero pide, el chofer acepta, va en camino, inicia y finaliza; el pasajero ve cada estado en vivo y el precio final |
| `carrera.test.js` | varios choferes aceptan a la vez el mismo viaje y gana uno solo | Dos choferes tocan "Aceptar viaje" en el mismo instante: uno queda con el viaje y el otro ve el error; el servidor confirma un solo chofer |
| `programados.test.js` | el pasajero agenda un viaje con anticipación suficiente | Variante B: agenda un viaje a futuro y lo ve como "Programado" en su historial |
| `programados.test.js` | con menos anticipación que la mínima el servidor rechaza el viaje | Si la fecha es muy cercana, el servidor lo rechaza, se ve el mensaje y no queda nada guardado |
| `validaciones.test.js` | un origen fuera de la zona de servicio no deja pedir | Aparece el aviso de zona y el botón de pedir queda deshabilitado |
| `validaciones.test.js` | sin choferes cerca el botón de pedir queda deshabilitado | Con todos los choferes desconectados, la pantalla avisa y no deja pedir |
| `validaciones.test.js` | un viaje ajeno responde 404 | Otro pasajero (y un chofer sin oferta) reciben 404; el viaje no aparece en el historial ajeno |
| `validaciones.test.js` | un pasajero no puede usar las rutas del operador | La pantalla del operador lo manda al inicio y la API del operador responde 403 |

Cada prueba deja los datos como los encontró: antes y después, el sistema queda **sin viajes abiertos y sin choferes disponibles** (se prepara y se limpia por API, cancelando como operador lo que quedó). Las pruebas no dependen unas de otras ni del orden.

## 2. Cómo correrlas

**El stack de prueba.** Es el mismo de producción, en tu máquina:

1. `npm ci`
2. `npm run produccion:local` (o `node tools/produccion-local/src/levantar.js --puerto 8088` para elegir el puerto; el 8080 es el de por defecto). Queda con datos de prueba y `MODO_DEMO=true`.
3. En `despliegue/.env` poné `URL_TESELAS=` (vacía: el mapa no baja nada de internet) y `LOGIN_LIMITE=100` (el límite de 5 logins por minuto cortaría las pruebas). Volvé a correr el paso 2 para que los servicios lean el cambio.
4. Una sola vez en la máquina: `npx playwright install chromium` (baja el navegador; en el CI se instala solo).

La dirección sale de la variable `E2E_URL` (por defecto `http://localhost:8088`). Si el stack no responde, las pruebas se detienen enseguida con un mensaje que lo dice.

**Comandos** (desde la raíz del repositorio):

| Comando | Qué hace |
|---|---|
| `npm run e2e` | Las 13 pruebas sin ventana (headless). Unos 35 segundos |
| `npm run e2e:ver` | Lo mismo con el navegador visible y ralentizado (400 ms entre acciones; se cambia con `E2E_LENTO=<milisegundos>`). Unos 2 minutos |
| `npm run e2e:reporte` | Abre el reporte HTML de la última corrida |

**Una sola prueba, o el modo interactivo.** Conviene hacerlo desde la carpeta `e2e/`, así los argumentos llegan siempre a Playwright (en PowerShell, `npm run ... -- --opcion` puede perder la opción):

```
cd e2e
npx playwright test --grep "viaje completo"     # solo las pruebas cuyo nombre contenga ese texto
npx playwright test login.test.js               # un archivo
npx playwright test --ui                        # modo interactivo: lista de pruebas, línea de tiempo y re-ejecución
npx playwright test --headed --grep "carrera"   # una prueba con el navegador visible
```

## 3. Cómo demostrarlo en la defensa

Antes de la defensa: stack levantado y `npm run e2e` pasado una vez (así el navegador y las imágenes ya están en la máquina y no hace falta internet). Para la demo se usa `npm run e2e:ver`, o una prueba por vez con `--grep`. Los tiempos son con la ralentización por defecto (400 ms) y sirven de guía:

| Orden | Comando | Tarda | Qué mirar en pantalla | Qué decir |
|---|---|---|---|---|
| 1 | `npx playwright test --headed --grep "entra a su panel"` | ~12 s (4 pruebas) | Una ventana que escribe el correo y la contraseña de cada rol y aterriza en su panel | "Cuatro roles, cuatro paneles distintos. La sesión sale del backend, no de la pantalla." |
| 2 | `npx playwright test --headed --grep "viaje completo"` | ~15 s | **Dos ventanas** (acomodarlas lado a lado apenas aparecen): chofer a un lado, pasajero al otro. El pasajero toca el mapa, pide, y su estado cambia solo cada vez que el chofer toca un botón | "Esto es el flujo real de punta a punta. El pasajero se entera por SSE, sin recargar. El precio final es el que calculó el servidor." |
| 3 | `npx playwright test --headed --grep "varios choferes"` | ~7 s | Dos paneles de chofer con la oferta; los dos botones se tocan a la vez; uno pasa a "Viaje en curso" y el otro muestra el error | "Es la carrera: un viaje, dos choferes, un solo ganador. La garantía está en la base (bloqueo y restricciones), no en el front; la prueba lo confirma consultando el viaje." |
| 4 | `npx playwright test --headed --grep "agenda un viaje\|rechaza el viaje agendado"` | ~20 s (2 pruebas) | El pasajero pasa a "Agendar", elige fecha, agenda y lo ve en "Mis viajes"; después una fecha cercana y el mensaje de rechazo | "Variante B. La regla de anticipación mínima la aplica el servidor: la pantalla solo muestra el error." |
| 5 | `npx playwright test --headed --grep "validaciones"` | ~30 s (4 pruebas) | El mapa se aleja para marcar un origen afuera de la zona; el botón queda gris; luego el 404 y el 403 | "El front ayuda, pero el backend decide: ajeno responde 404 y rol equivocado, 403." |

Detalles que conviene saber para que no sorprendan:

- Cuando el pasajero elige un punto, el cursor toca el mapa **varias veces**: las dos primeras son de calibración (el mapa es un SVG y no se puede tocar "una coordenada"; con esos dos toques se calcula dónde tocar). En "fuera de la zona" además se aleja el mapa con el botón de zoom.
- Si una prueba falla en vivo, no es un problema de la demo: es justo lo que se quiere mostrar (ver la sección 5).

## 4. Dónde se ven los resultados

- **La terminal.** Una línea por prueba con su duración y, si falla, el mensaje, el código y la línea que falló.
- **El reporte HTML** (`npm run e2e:reporte`, se abre en el navegador): cada prueba aparece como un guion de **pasos en español** ("El chofer ve la oferta y la acepta; el pasajero ve a su chofer"), con el tiempo de cada uno. En las pruebas que **fallan** se adjuntan una captura de pantalla, el **video** de la ejecución y el **trace** (una línea de tiempo con cada acción, la red y la pantalla en ese momento, que se puede recorrer paso a paso).
- **El CI de GitHub.** El job `stack-de-produccion` corre las pruebas después de la comprobación de humo. Si fallan, sube el reporte como artefacto `reporte-playwright` (en la página de la corrida, sección *Artifacts*); se descarga, se descomprime y se abre con `npx playwright show-report <carpeta>`.

**Playwright no envía nada a Grafana.** Sus resultados viven solo en la terminal, en el reporte y en el CI. Lo que sí ocurre es que las pruebas **usan el sistema de verdad**, y si Grafana está activada (`OTEL_SDK_DISABLED=false` en `despliegue/.env`, con el endpoint y las credenciales de Grafana Cloud; ver [`demo/observabilidad.md`](../demo/observabilidad.md)), el tablero muestra esa actividad mientras corren: pedidos por segundo, latencias y las trazas de los viajes de `trips`. Se puede dejar el tablero al lado de la ventana de `e2e:ver` para mostrar las dos cosas a la vez: lo que hace el usuario y lo que ve el sistema. Con la telemetría apagada (el valor por defecto) no hay nada de eso que mostrar.

## 5. Cómo editar una prueba para explicarla

Todo lo que alguien querría cambiar está en **un solo archivo: [`e2e/datos.js`](../e2e/datos.js)**, con nombres claros y comentarios. Las pruebas lo importan; no repiten valores. Cada paso importante está dentro de `test.step('lo que hace el usuario', ...)`, así que el código se lee como el guion que aparece en el reporte.

| Qué cambiar en `datos.js` | Qué se espera | Qué prueba lo nota |
|---|---|---|
| `VIAJE.destino` a otro punto de la zona (a unos pocos km del origen) | Sigue pasando: el precio cambia pero el flujo es igual | `viaje completo`, `agendar` |
| `VIAJE.destino` igual a `VIAJE.origen` | **Falla**: el servidor responde `ORIGEN_IGUAL_DESTINO`, no hay estimación y el botón no se habilita | `viaje completo` |
| `PROGRAMADO.minutosDeAnticipacion` en `10` | **Falla**: con menos de la anticipación mínima el servidor rechaza y nunca aparece "Viaje agendado" | `agenda un viaje` |
| `PROGRAMADO.minutosInsuficientes` en `120` | **Falla**: ahora sí se acepta, y la prueba esperaba el rechazo | `rechaza el viaje agendado` |
| `CARRERA.choferesQueCompiten` en `3` | Sigue pasando: ahora compiten tres y sigue ganando uno solo | `varios choferes` |
| `CARRERA.choferesQueCompiten` en `4` | **Falla**: el servidor ofrece el viaje de a 3 choferes (`OLEADA_TAMANO`); el cuarto no recibe la oferta a tiempo | `varios choferes` |
| `ORIGEN_FUERA_DE_ZONA` igual al centro de la zona | **Falla**: ya no está afuera, no aparece el aviso | `fuera de la zona` |
| `ESPERAS.*` más bajas | Pueden aparecer fallos por impaciencia, no por errores del sistema | las que esperan al chofer |
| La variable `E2E_CLAVE_PASAJERO=otra` al correr (o `E2E_CLAVE_CHOFER`, `E2E_CLAVE_OPERADOR`, `E2E_CLAVE_ADMIN`) | **Falla**: el login rechaza la contraseña | `login` |

Para **hacer fallar una prueba a propósito** y mostrar que detecta errores: cambiar uno de esos valores, correr esa prueba con `npx playwright test --headed --grep "<nombre>"` y abrir el reporte (`npm run e2e:reporte`) para ver la captura, el video y el trace del paso que falló. Después, devolver el valor (`git restore e2e/datos.js`). Los usuarios y contraseñas de prueba son los del README; se pueden sobrescribir con las variables de arriba sin tocar el código.

Otras variables: `E2E_URL` (dirección del sistema) y `E2E_LENTO` (milisegundos de ralentización).

## 6. Límites

- **No mide carga.** Una prueba E2E es un usuario a la vez, en un navegador. El comportamiento bajo muchas aceptaciones, ubicaciones y estimaciones simultáneas es del módulo C1 (K6) y de `npm run medir:*`. La prueba de carrera de acá es *un* choque entre dos choferes, no estrés.
- **No reemplaza a `npm test`.** Las reglas de dominio, la seguridad y la concurrencia con el dato final en la base siguen siendo de `node:test`; la pantalla se prueba por componentes con Vitest. Playwright confirma la integración.
- **Cubre el navegador de escritorio** (Chromium, 1280×800), no móvil ni otros navegadores.
- **El mapa se prueba sin calles**: con `URL_TESELAS=` vacío el mapa es solo el plano, para no depender de internet. Las teselas reales de OpenStreetMap no se prueban.
- **Qué necesita el entorno:** el stack de producción local levantado y con datos de prueba (los usuarios del README), `MODO_DEMO` indistinto, `LOGIN_LIMITE=100`, Docker, Node 22 y Chromium instalado (`npx playwright install chromium`). Las pruebas **cancelan viajes y desconectan a todos los choferes** al empezar y al terminar: no apuntarlas a una base con datos que importen.
- **La sesión se carga por API**, no por pantalla, para no repetir el login en cada prueba. El front guarda la sesión en `sessionStorage` (`rumbo.sesion`), que `storageState` de Playwright no incluye, así que `e2e/apoyo/fixtures.js` la carga con `addInitScript` antes de que corra la página. El login por pantalla sí se prueba en `login.test.js`.
