# Front profesional (detalle de F1–F3 y T1)

Parte del plan de `fase-2-produccion.md`. Reescribe el front como app Vue con diseño estilo app de viajes. Decisiones en los ADR [0014](../adr/0014-tailwind-para-el-front.md) (Tailwind + daisyUI), [0016](../adr/0016-vue-3-y-vite-para-el-front.md) (Vue 3 + Vite), [0015](../adr/0015-mapa-en-vivo-propio-y-posicion-del-chofer-en-operador.md) (mapa en vivo), [0018](../adr/0018-consultas-previas-al-pedido-zonas-y-choferes-cercanos.md) (zonas y choferes cercanos) y [0019](../adr/0019-el-chofer-consulta-su-propio-perfil.md) (perfil propio del chofer).

## Estado: F1, F2, F3 y T1 hechos

La app nueva vive en `frontend/` (workspace `@rumbo/frontend`) y tiene todas las pantallas de la web actual (`web/`, puerto 8080), con otro diseño y más funciones. La web actual sigue sirviendo hasta que el contenedor `web` del compose pase a servir el build de Vite (módulo de despliegue, O1).

- **Cómo correrla:** con los servicios levantados, `npm run dev:frontend` abre `http://localhost:5173`. `npm run build:frontend` genera `frontend/dist` (estático, sin internet en el navegador; no se versiona).
- **CORS:** `CORS_ORIGENES` incluye `http://localhost:5173` (ver `.env.example`).
- **Mapa:** plano SVG propio con las calles de OpenStreetMap debajo (ADR 0022). Sin internet queda la cuadrícula y todo sigue funcionando.
- **Diseño:** estilo app de viajes. El mapa ocupa toda la pantalla, las acciones van en un panel inferior en el móvil y flotante en el escritorio, con tema claro y oscuro según el sistema.
- **Mapa propio en SVG, sin internet:** se arrastra, se acerca, dibuja la zona de servicio, los choferes disponibles cerca y los choferes moviéndose en vivo.

## Pantallas

| Ruta | Rol | Qué hace |
|---|---|---|
| `/` | todos | Login, registro y, en modo demo, accesos rápidos y enlaces a las demos |
| `/pasajero` | pasajero | Elige origen y destino **tocando el mapa**; estima sola; avisa antes de pedir si el origen está fuera de la zona o si no hay choferes, y dice cuántos hay cerca y a qué distancia está el más cercano; pide ahora o **agenda** (variante B); sigue el viaje en vivo; cancela; al finalizar ve el **comprobante** con el pago aprobado o rechazado, la referencia y el detalle (ADR 0023) |
| `/mis-viajes` | pasajero | Viajes agendados e historial paginado, con cancelación |
| `/chofer` | chofer | Perfil y estado reales, interruptor de disponibilidad, ofertas con cuenta regresiva, aceptar y avanzar el viaje (en camino, iniciar, finalizar o cancelar con motivo); al finalizar ve el comprobante del cobro; su posición se envía sola y se acerca al origen o al destino; el panel muestra sus coordenadas y hace cuánto se envió la última |
| `/operador` | operador | Centro de control: contadores, viajes abiertos con filtro por estado, todos los choferes moviéndose en el mapa y cancelación con motivo |
| `/admin` | administrador | Choferes (habilitar), tarifa (en pesos y kilómetros) y zonas editables sobre el mapa |
| `/escenario` | demo | Un pasajero y tres choferes con los pasos numerados: preparar, pedir, aceptar a la vez, cancelar y aceptar |
| `/observabilidad` | demo | Estado de los servicios cada 2 s, errores controlados con la respuesta real y el comando del log, guía para corregir |
| `/mediciones` | demo | Gráficos de la tarea pesada y de la carrera, con los datos empaquetados en la app |

La campana de la barra superior muestra las notificaciones del pasajero y del chofer, con un indicador de las nuevas.

## Cambios de backend que acompañaron al front

- `GET /zonas` y `GET /choferes/cercanos` (ADR 0018): la zona de servicio y los choferes disponibles cerca, para elegir en el mapa y avisar antes de pedir.
- `GET /operador/viajes` suma el chofer y su posición (ADR 0015): el mapa del operador.
- `GET /choferes/yo` (ADR 0019): el chofer ve su perfil y su estado al abrir la app.

Todos con documentación en `docs/api.md`, tests de dominio, integración y seguridad, y su entrada en la matriz de roles.

## Stack

- **Vue 3 + Vite**, en JavaScript (sin TypeScript). Componentes `.vue` con `<script setup>`.
- **Tailwind + daisyUI** para el estilo, integrados en el build de Vite.
- **Vue Router** para las vistas por rol. Sin Pinia: el estado compartido (sesión, notificaciones) vive en composables.

## Estructura de `frontend/src`

- `lib/`: lógica pura sin DOM, la que se prueba con `node:test` (API y mensajes de error, SSE, formato, geografía y zonas, proyección del mapa, dinero, sesión, salud de servicios, errores controlados, mediciones).
- `composables/`: estado y llamadas de cada pantalla (`use-viaje-pasajero`, `use-chofer`, `use-escenario`, `use-sesion`, `use-notificaciones`, `use-choferes-cercanos`, `use-zonas`, `use-salud`).
- `components/`: el mapa, la barra superior, el campo de ubicación, los paneles de administración y piezas chicas.
- `views/`: una vista por ruta.

## Reglas que no cambian

- El build no referencia nada de internet: sin Tailwind por CDN, sin Google Fonts, sin tiles de mapa externos.
- Todo texto de la API se muestra por binding de Vue (equivale a `textContent`), nunca como HTML sin escapar.
- La validación y la autorización están en el backend; la pantalla solo refleja lo que la API permite.
- El dinero viaja en centavos enteros: la pantalla muestra pesos y convierte al enviar, leyendo el texto exacto (más de dos decimales se rechaza en lugar de redondearse).
- Al usuario nunca se le muestra un código de error: se traduce o se muestra el texto en español de la API.

## Tests del front (T1)

El front tiene dos suites. Se corren por separado y las dos entran en el CI.

| Suite | Comando | Carpeta | Qué prueba |
|---|---|---|---|
| `node:test` | `npm test` | `frontend/tests` | La lógica pura de `frontend/src/lib` y el **código fuente** de la app, no el bundle: sin HTML sin escapar, sin URLs externas, sin llamadas a `/interno` ni claves del servidor, sin contraseñas escritas |
| Vitest + @vue/test-utils + happy-dom | `npm run test:frontend` | `frontend/tests-componentes` | Los componentes `.vue`, las vistas, los composables con estado y las guardas del router (ADR [0020](../adr/0020-pruebas-de-componentes-con-vitest.md)) |

### Cómo están hechos los tests de componentes

- **Sin backend ni Docker.** `pedir` de `lib/api.js` y `seguirViaje` de `lib/sse.js` se reemplazan con `vi.mock`, y las respuestas de cada ruta se declaran con `simularRutas` (`apoyo/rutas.js`). Los errores se simulan con `ErrorApi` reales, así que los mensajes amables son los de producción.
- **Sin esperas reales.** Los relojes son falsos en todos los tests (`apoyo/entorno.js`): el sondeo, la cuenta regresiva y las esperas se avanzan con `avanzar(ms)`. `promesaPendiente` deja decidir en qué orden llegan dos respuestas.
- **Ayudantes en `apoyo/`:** `montar` (con `RouterLink` reemplazado), `montarComposable` (corre un composable dentro de un componente, como lo haría una vista), `iniciarSesionDePrueba` y los datos de ejemplo (`datos.js`).
- **Carpetas:** `componentes/`, `vistas/`, `composables/` y `router.test.js`. Cada archivo se llama como lo que prueba.

### Qué se prueba

| Área | Reglas que quedan sostenidas |
|---|---|
| `mapa-vivo` | Un toque corto emite `elegir` con la latitud y la longitud del punto; un arrastre de 6 px o más no emite y desplaza la vista desde donde empezó el gesto; zoom con límites; con `seguir` no se arrastra ni se elige; un marcador por chofer y un círculo por zona |
| Piezas chicas | Color y texto por estado del viaje, estado de cada servicio, campo de ubicación (activar, limpiar, error) y proporción de las barras |
| Paneles de administración | La tarifa se muestra en pesos y kilómetros, se convierte a centavos y metros al guardar y rechaza importes con más de dos decimales; el interruptor de choferes manda `PATCH` con el valor correcto; tocar el mapa mueve solo la zona seleccionada |
| `pasajero-vista` | "Pedir viaje" deshabilitado sin choferes cerca, con el origen fuera de la zona o sin estimación; `VIAJE_EXCEDE_MAXIMO` se muestra como texto amable; agendar pide la fecha y llama a `/viajes/programados` |
| `chofer-vista` | La acción cambia con el estado del viaje; cancelar exige motivo; el interruptor depende de la habilitación; cuenta regresiva de las ofertas |
| `operador-vista`, `historial-vista` | Cancelar exige motivo; el filtro de estado vuelve a consultar; pestaña de agendados y paginación con cursor |
| Composables | Un viaje programado no ocupa la pantalla del viaje actual; al terminar se pasa al viaje activo; una estimación o una consulta de choferes vieja no pisa a la nueva; perfil inexistente (404); la ubicación solo se envía disponible o con viaje |
| `router` | Las guardas mandan a `/` si no hay sesión, si venció o si el rol no corresponde |

### Qué queda afuera a propósito

- El recorrido completo en un navegador real (login, pedir, aceptar, finalizar, viaje ajeno 404, variante B): módulo E1 con Playwright.
- Los estilos y la distribución en pantalla: happy-dom no calcula el layout. Tampoco cómo reacciona el mapa a un cambio de tamaño, porque su `ResizeObserver` no notifica.
- Que la API real cumpla el contrato: como `pedir` está reemplazado, esta suite no detecta una ruta que cambie en el backend. Lo cubren los tests de integración del backend y E1.
- La barra superior, el inicio y las pantallas de demostración (`escenario`, `observabilidad`, `mediciones`).

## Coordinación

El front es el área de Sebas. Los cambios de `trips` y `location` los revisa Diego.
