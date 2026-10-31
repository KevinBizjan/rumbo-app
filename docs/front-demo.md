# Front de la presentación (plan)

> **Nota (fase 2):** este documento describe la web mínima actual (`web/`). La app nueva en Vue (`frontend/`) tiene las mismas pantallas con otro diseño y más funciones; ver `docs/modulos/front-profesional.md`. Esta web sigue sirviendo hasta que el despliegue pase a servir la app nueva.

Qué tiene que mostrar la web el día de la demo y de la defensa, y en qué orden se construye. Lo hace Sebas en S3 (`docs/modulos/sebas.md`); Kevin aporta tres cosas chicas de la sección 7. Parte del alcance de S3 y lo amplía **por prioridades**: lo último se recorta primero.

## 1. Alcance y reglas

- El frontend **no suma nota** (`docs/requisitos.md` 1) y empezar por el front es un error frecuente de la cátedra (sección 11). Por eso el plan está ordenado en P1, P2 y P3, y no se empieza P2 hasta cerrar P1. Si el cronograma se atrasa, se recorta de abajo hacia arriba y, en el peor caso, queda solo `demo/*.http`.
- HTML, CSS y JavaScript nativos, **módulos ES sin build y sin librerías de terceros**. Sin CDN, sin fuentes ni mapas descargados: tiene que funcionar con la red desconectada (`docs/modulos/cierre.md` C4).
- **Ningún endpoint nuevo.** El front usa solo lo que está en `docs/api.md` y respeta la matriz de acceso. No llama a `/metricas` ni a `/interno/*` (piden clave interna) y no lleva ningún secreto.
- Todo texto que viene de la API (nombres, motivos, mensajes) se inserta con `textContent`, nunca con `innerHTML`: un motivo con `<script>` en el panel del operador sería un hallazgo del ataque cruzado.
- El token vive en `sessionStorage` de la pestaña: son varias páginas HTML y la memoria de una página se pierde al navegar a la siguiente. Se borra al cerrar la pestaña o al salir, y nunca va a `localStorage` ni a una cookie. `escenario.html`, que maneja cuatro sesiones a la vez, las guarda también en `sessionStorage` (clave aparte) para no agotar el límite de logins al recargar. `config.js` trae las URLs de los servicios, `MODO_DEMO` (botones de acceso rápido con los usuarios del seed; en el entorno de ataque va en `false`) y `GRAFANA_URL` (solo la URL pública del tablero, sin token).

## 2. Estructura de `web/`

```
web/
├── index.html          inicio: login, accesos rápidos, enlaces a las demos y estado de los servicios
├── pasajero.html  chofer.html  operador.html  admin.html
├── escenario.html      pantalla dividida: un pasajero y varios choferes a la vez (P2)
├── observabilidad.html servicios, cómo viaja un error, cómo se corrige (P2)
├── mediciones.html     gráficos de la tarea pesada y de la carrera (P2)
├── js/                 config.js · api.js (fetch + consola de requests) · sesion.js · sse.js · mapa.js · ui.js
├── css/estilos.css     variables de color, claro y oscuro
└── datos/              copia de solo lectura de docs/mediciones-datos (volumen de compose, sección 7)
```

## 3. Qué se muestra en cada demo

| Demo (`docs/requisitos.md` 5.8 y bloques) | Dónde se ve | Qué se ve |
|---|---|---|
| 1. Ciclo completo con seguimiento en vivo | `pasajero.html` + `chofer.html` (o `escenario.html`) | Estado, línea de tiempo, mapa con el chofer moviéndose y precio estimado frente al final |
| 2. 50 aceptaciones simultáneas | `npm run test:concurrencia` y `escenario.html` | El test con el dato final; en la web, "aceptar a la vez" con 3 choferes: 1 gana y 2 reciben `VIAJE_NO_DISPONIBLE` |
| 3. Cancelar y aceptar a la vez | `escenario.html` | Botón "cancelar y aceptar a la vez" y cuál de los dos resultados definidos ocurrió |
| 4. Oferta que vence con la app cerrada | `escenario.html` | "Cerrar app" en un chofer; su cuenta regresiva termina en el servidor y la oferta aparece en el siguiente |
| 5. Ubicación de un viaje ajeno | cualquier pantalla (consola de requests) | Pedir `/viajes/:id/seguimiento` de otro usuario: 404 sin datos |
| 6. 500 choferes y medición | `mediciones.html` | p95, lag y pedidos por segundo, versión ingenua frente a final, las tres corridas |
| 7. Variante B | `pasajero.html` + `operador.html` | Línea de tiempo del viaje agendado y aviso con antelación; la carrera con `npm run test:concurrencia` |
| B3 variable faltante, SIGTERM con pedido lento | terminal + `observabilidad.html` | La tarjeta del servicio pasa a caído y vuelve; el pedido lento termina antes |
| B4 error con correlación | `observabilidad.html` | El recorrido del error y el `idCorrelacion` hasta la línea del log |
| B5 429 y B6 idempotencia | consola de requests | `LIMITE_EXCEDIDO` con `Retry-After`; "reintentar con la misma clave" devuelve el mismo viaje sin crear otro |

Para la demo 4 conviene un `.env` con `OLEADA_TAMANO=1` y `OFERTA_TTL_S=10`; para la 7, `PROGRAMADO_ANTELACION_MIN=2` y `PROGRAMADO_MIN_ANTICIPACION_MIN=4` (`docs/arquitectura.md` 8).

## 4. Pantallas por prioridad

### P1 — núcleo (sin esto no hay demo)

| Pantalla | Contenido |
|---|---|
| Inicio y login | Login, registro de pasajero y chofer, accesos rápidos si `MODO_DEMO`, tarjetas de estado de los tres servicios (sección 5) |
| Pasajero | Origen y destino elegidos de una lista de lugares con nombre (las coordenadas exactas quedan plegadas; la lista incluye un lugar fuera de la zona y uno que excede la distancia máxima para mostrar `FUERA_DE_ZONA` y `VIAJE_EXCEDE_MAXIMO`), estimar con precio y tiempo, pedir, agendar (variante B), estado en vivo por SSE (con varios viajes, "Mi viaje" pasa al viaje activo cuando el que se seguía termina), cancelar (deshabilitado si el viaje ya terminó), historial y notificaciones |
| Chofer | Perfil del vehículo, disponibilidad (al ponerse disponible empieza solo el envío periódico de la ubicación, que se corta al dejar de estarlo), dónde está elegido de la misma lista de lugares, ofertas con "aceptar" y cuenta regresiva, en camino, iniciar y finalizar |
| Operador | Viajes en curso con estado, cancelar con motivo |
| Administrador | Habilitar choferes, tarifa y zonas |
| **Consola de requests** (panel lateral en todas) | Cada llamada: método, ruta, estado, milisegundos, `Idempotency-Key` e `idCorrelacion`; detalle del JSON; "copiar como curl" y "reintentar con la misma clave". Es la evidencia de la demo y de los bloques B5 y B6 |

### P2 — lo que más luce con poco costo

| Pantalla | Contenido |
|---|---|
| Mapa (sección 6) | Origen, destino, zonas y chofer con estela, en pasajero, chofer, operador y administrador |
| `escenario.html` | Pasajero y varios choferes en una sola pantalla, cada uno con su sesión; botones "aceptar a la vez", "cancelar y aceptar a la vez" y "cerrar app" |
| Conexión en vivo | Indicador conectado o reconectando y botón "cortar conexión": el stream se corta, reconecta y recupera el estado (`docs/api.md` 4.5) |
| `observabilidad.html` | Sección 5 |
| `mediciones.html` | Gráficos SVG de `datos/*.json`: p95 de `POST /viajes` y de `/health`, lag p99 y pedidos por segundo, ingenua frente a final, las tres corridas, con la hipótesis escrita al lado |

### P3 — detalles si sobra tiempo

Modo oscuro por `prefers-color-scheme`, diseño usable en el celular (la vista del chofer), desglose del precio (estimado, final y por qué: `recorrido_real` o `estimacion`), campana de notificaciones con avisos al llegar, "hace 5 s" en vez de fechas ISO, estados vacíos y de carga, colores fijos por estado (verde sano, ámbar degradado, rojo caído) y atajos de teclado para las acciones de la demo.

## 5. Observabilidad en el front (`observabilidad.html`)

Tres bloques que funcionan sin Grafana, más uno que lo enlaza.

1. **Estado de los servicios.** Una tarjeta por `identity`, `trips`, `location` y `web`, que consulta `/health` y `/ready` cada 2 s (son públicos) y muestra vivo, listo o caído, la latencia medida y una línea de tiempo ("`location` caído 14:02:11, de vuelta 14:03:40"). Apagar un servicio se ve en segundos, aunque el tablero de Grafana tarde más.
2. **Cómo viaja un error.** Un selector de errores controlados (campo no declarado → 400, token inválido → 401, viaje ajeno → 404, viaje ya tomado → 409, clave reutilizada → 422, ráfaga → 429) y, para el 500 real, pedir cualquier viaje con Postgres apagado. La página muestra el recorrido resaltado y, al lado, la respuesta real:

   `cliente → autenticar → validar (zod) → caso de uso → ErrorDeDominio(codigo) → mapa codigo → HTTP → manejador único → respuesta + línea de log JSON`

   Para un 4xx el camino pasa por el mapa de errores; para un 500 sale por "excepción no prevista" y devuelve `ERROR_INTERNO` genérico. Debajo: lo que recibió el cliente (sin stack ni texto de la base), el `idCorrelacion` y el comando para encontrarlo, con botón de copiar: `docker compose logs trips | findstr <idCorrelacion>`.
3. **Cómo se corrige.** Lista guiada con la misma disciplina de C3: copiar el id, buscarlo en el log, leer la causa en la línea JSON, escribir el test que reproduce el error (falla), corregir, y el botón **"repetir el pedido"** que confirma que ahora responde bien.
4. **Tablero y capturas.** Enlace a `GRAFANA_URL`, glosario de cada panel (p95, pedidos por segundo, tasa de errores, servicios activos, memoria y CPU) y las tres capturas "antes, durante y después" de `docs/observabilidad/` como respaldo cuando no hay internet.

**Guion del incidente** (el mismo de `docs/modulos/kevin.md` K4 punto 10, con lo que se ve en esta página; la página no lo muestra, se sigue desde `demo/observabilidad.md`):

| Paso | Acción | En la página | En Grafana |
|---|---|---|---|
| 1 | Carga suave (`npm run simular`) | Cuatro tarjetas verdes | Tablero sano |
| 2 | `docker compose stop location` | `location` pasa a caído; pedir un viaje devuelve `sin_choferes_disponibles` (falla cerrado) y la consola lo registra | "Servicios activos" cae y salta la alerta; log `warn` de `trips`; traza con error en el tramo a `location` |
| 3 | Diagnosticar | El `idCorrelacion` de la respuesta lleva al log | Del log a la traza por `trace_id` |
| 4 | `docker compose start location` | La tarjeta vuelve a verde y queda la hora | El servicio vuelve a figurar activo |
| 5 | Verificar | "Repetir el pedido": ahora asigna | Errores bajan y la traza muestra el tiempo de cada tramo |

## 6. Mapa

Un SVG propio en `js/mapa.js`, sin librerías ni mapas de internet (la defensa es sin red). Proyección plana alrededor del punto central: `x = (lng − lng0) · cos(lat0)` e `y = −(lat − lat0)`, con escala para que entren todos los puntos. Radio de zona en metros convertido con 111 320 m por grado.

| Pantalla | Qué dibuja | De dónde sale |
|---|---|---|
| Pasajero | Origen, destino, chofer con estela y distancia | La estimación, `GET /viajes/:id/seguimiento` y los eventos `posicion` del SSE |
| Chofer | Su posición y el origen y destino de la oferta o del viaje | Su `POST /ubicaciones` y `GET /choferes/yo/ofertas` |
| Operador | Origen y destino de cada viaje en curso, coloreados por estado | `GET /operador/viajes` |
| Administrador | Los círculos de las zonas, que se mueven al editar centro y radio | `GET /admin/zonas` |

La matriz de acceso impide un mapa con los 500 choferes: haría falta un endpoint nuevo y no se planifica. Para esa demo se usa `mediciones.html` y `npm run simular`.

## 7. Dependencias con otros módulos

| Quién | Qué | Tamaño |
|---|---|---|
| Kevin (K4) | `exposedHeaders` en el CORS de `shared` para `X-Request-Id`, `RateLimit-*` y `Retry-After`: sin eso el navegador no puede leerlos. Actualizar `docs/api.md` 6 y agregar un test | 1 línea y 1 test |
| Kevin (K4) | Volumen en el compose: `./docs/mediciones-datos:/usr/share/nginx/html/datos:ro` | 1 línea |
| Kevin (K4) | Capturas del tablero en `docs/observabilidad/` y la URL pública del tablero | Ya está en K4 punto 10 |
| Diego (D3) y Kevin (K3) | `GET /notificaciones`, SSE y seguimiento, que el front consume | Ya planificados |

Opcional, sin decidir: si K4 devuelve el `trace_id` en un encabezado de respuesta, `observabilidad.html` puede enlazar la traza exacta. Si no, se copia el `idCorrelacion`.

## 8. Recorte y criterios de aceptación

Orden de recorte: P3, después los gráficos de `mediciones.html`, después el mapa, después `escenario.html`, y por último `observabilidad.html` (queda el guion en `demo/observabilidad.md`). Nunca se recorta P1.

- [x] `web/` sin dependencias de terceros y sin ningún pedido a internet. `web/tests/seguridad-web.test.js` lo verifica en cada `npm test` (sin URL externas, imports locales que existen); la prueba con la red desconectada queda para el ensayo del clon limpio.
- [x] Las siete demos de `docs/requisitos.md` 5.8 y los bloques B3 a B6 se pueden mostrar desde la web o desde `demo/`. Los comandos de terminal de B3 (variable faltante, SIGTERM) están en `demo/09-bloques-de-operacion.http`; los de Grafana los completa Kevin en `demo/observabilidad.md` (K4).
- [x] Ningún archivo de `web/` contiene secretos ni llama a `/metricas` o `/interno/*`; todo texto de la API se inserta con `textContent`. Lo verifica el mismo test. Los accesos rápidos usan los emails del seed, que están en `js/usuarios-demo.js` y solo se cargan con `MODO_DEMO`; las contraseñas no están en ningún archivo (ni de `web/` ni de `demo/`): se escriben una vez por pestaña en el inicio (`sessionStorage`) y la colección `demo/` las lee de `demo/.env`. `seguridad-web.test.js` falla si aparece una contraseña escrita. En el entorno de ataque se pone `MODO_DEMO: false` en `config.js` y se borra `usuarios-demo.js`.
- [x] El incidente de la sección 5 se reproduce en menos de cinco minutos copiando los comandos. Falta el tablero de Grafana (K4); los pasos 1, 2, 4 y 5 ya se hacen desde `observabilidad.html` con `docker compose stop location` y `start location`. K4 completó el tablero: apagar `location`, verlo en rojo y recuperarlo llevó menos de cinco minutos (capturas en `docs/observabilidad/`).
- [x] La consola de requests muestra el `Idempotency-Key` y el `idCorrelacion` de cada llamada. La clave se ve siempre; el `idCorrelacion` se ve en los errores (viene en el cuerpo) y, en las respuestas exitosas, recién cuando K4 agregue `exposedHeaders` al CORS: hasta entonces el navegador no puede leer `X-Request-Id` de otro origen. La consola ya lo lee de esa cabecera. K4 agregó `exposedHeaders` al CORS: desde `http://localhost:8080` el navegador lee `X-Request-Id`, `RateLimit-*` y `Retry-After`.
- [x] El README declara qué prioridades se entregaron y cuáles se recortaron.

## 9. Estado de la entrega (S3)

| Prioridad | Estado |
|---|---|
| P1 | Entregada: inicio y login, pasajero, chofer, operador, administrador y consola de requests |
| P2 | Entregada: mapa en las cuatro pantallas, `escenario.html`, indicador y corte de conexión en vivo, `observabilidad.html` (secciones 1 a 4, sin las capturas de Grafana de K4) y `mediciones.html` |
| P3 | Parcial: modo oscuro, celular, desglose del precio, "hace N s" y estados vacíos. Sin campana de notificaciones con aviso al llegar ni atajos de teclado |

Decisiones que se apartan del plan: el token va en `sessionStorage` (sección 1), la consola de requests quedó en `ui.js` en vez de un archivo propio, y `escenario.html` usa tres choferes y un pasajero del seed. Con `LOGIN_LIMITE=5` por minuto, cambiar de usuario con los accesos rápidos más de cinco veces por minuto responde 429: para ensayar la demo conviene subirlo en el `.env` (por ejemplo `LOGIN_LIMITE=30`).
