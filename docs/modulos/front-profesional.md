# Front profesional (detalle de F1–F3 y T1)

Parte del plan de `fase-2-produccion.md`. Reescribe el front como app Vue con diseño estilo app de viajes. Decisiones en los ADR [0014](../adr/0014-tailwind-para-el-front.md) (Tailwind + daisyUI), [0016](../adr/0016-vue-3-y-vite-para-el-front.md) (Vue 3 + Vite), [0015](../adr/0015-mapa-en-vivo-propio-y-posicion-del-chofer-en-operador.md) (mapa en vivo), [0018](../adr/0018-consultas-previas-al-pedido-zonas-y-choferes-cercanos.md) (zonas y choferes cercanos) y [0019](../adr/0019-el-chofer-consulta-su-propio-perfil.md) (perfil propio del chofer).

## Estado: F1, F2 y F3 hechos

La app nueva vive en `frontend/` (workspace `@rumbo/frontend`) y tiene todas las pantallas de la web actual (`web/`, puerto 8080), con otro diseño y más funciones. La web actual sigue sirviendo hasta que el contenedor `web` del compose pase a servir el build de Vite (módulo de despliegue, O1).

- **Cómo correrla:** con los servicios levantados, `npm run dev:frontend` abre `http://localhost:5173`. `npm run build:frontend` genera `frontend/dist` (estático, sin internet en el navegador; no se versiona).
- **CORS:** `CORS_ORIGENES` incluye `http://localhost:5173` (ver `.env.example`).
- **Diseño:** estilo app de viajes. El mapa ocupa toda la pantalla, las acciones van en un panel inferior en el móvil y flotante en el escritorio, con tema claro y oscuro según el sistema.
- **Mapa propio en SVG, sin internet:** se arrastra, se acerca, dibuja la zona de servicio, los choferes disponibles cerca y los choferes moviéndose en vivo.

## Pantallas

| Ruta | Rol | Qué hace |
|---|---|---|
| `/` | todos | Login, registro y, en modo demo, accesos rápidos y enlaces a las demos |
| `/pasajero` | pasajero | Elige origen y destino **tocando el mapa**; estima sola; avisa antes de pedir si el origen está fuera de la zona o si no hay choferes; pide ahora o **agenda** (variante B); sigue el viaje en vivo; cancela |
| `/mis-viajes` | pasajero | Viajes agendados e historial paginado, con cancelación |
| `/chofer` | chofer | Perfil y estado reales, interruptor de disponibilidad, ofertas con cuenta regresiva, aceptar y avanzar el viaje (en camino, iniciar, finalizar o cancelar con motivo); su posición se envía sola y se acerca al origen o al destino |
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

`frontend/tests` (con `node:test`) cubre la lógica pura y revisa el **código fuente** de la app, no el bundle: sin HTML sin escapar, sin URLs externas, sin llamadas a `/interno` ni claves del servidor, y sin contraseñas escritas. Quedan fuera de esta suite los componentes `.vue` (se prueban con el flujo end-to-end de Playwright, módulo E1).

## Coordinación

El front es el área de Sebas. Los cambios de `trips` y `location` los revisa Diego.
