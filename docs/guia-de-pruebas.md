# Guía de pruebas para el corrector

Todo lo que hace Rumbo, paso a paso, con lo que se debería ver y la prueba automática que lo respalda. Está pensada para recorrerla con la aplicación levantada: primero hay que seguir [`guia-de-arranque.md`](guia-de-arranque.md).

| Parte | Qué se prueba | Necesita |
|---|---|---|
| 1 | La aplicación a mano, rol por rol (pasajero, chofer, operador, administrador) | Camino 2 de la guía de arranque |
| 2 | Escenario de concurrencia, con varios choferes a la vez | Camino 2 |
| 3 | Las reglas del servidor, con los tests automáticos | Camino 1 |
| 4 | La API sin interfaz | Camino 1 |
| 5 | Pruebas complementarias: end-to-end y de carga | Camino 2 |
| 6 | Dónde ver cada requisito del enunciado | — |

Usuarios y contraseñas: sección *Usuarios de prueba* de la guía de arranque. Conviene abrir **dos pestañas** del navegador, una para el pasajero y otra para el chofer: cada pestaña guarda su propia sesión.

## Parte 1: la aplicación a mano

Entrada: `http://localhost:8080`. En el inicio, **Accesos rápidos (modo demo)**: pide la contraseña del usuario la primera vez en cada pestaña.

### 1.0 Registrar un usuario nuevo

Además de los usuarios de prueba, se pueden crear cuentas desde la pantalla de inicio.

| Qué probar | Cómo | Qué se debería ver |
|---|---|---|
| Pasajero nuevo | En el inicio, pestaña **Registrarme**: nombre, correo, contraseña (mínimo 10 caracteres), **Quiero viajar (pasajero)** y **Crear cuenta** | La cuenta se crea y puede estimar y pedir viajes |
| Chofer nuevo | Lo mismo con **Quiero conducir (chofer)** y cargar los datos del vehículo | No puede ponerse disponible hasta que el administrador lo habilite |
| Habilitarlo | Como administrador, habilitar al chofer nuevo | Ya puede activar **Disponible** y recibir ofertas |
| Correo repetido | Registrar otra vez el mismo correo | Se rechaza (409) |
| Operador o administrador | No aparecen como opción; por la API se rechaza | Esas cuentas solo las crea el seed |

### 1.1 Viaje inmediato completo (pasajero y chofer a la vez)

| # | Quién | Qué hacer | Qué se debería ver |
|---|---|---|---|
| 1 | Pestaña B, `chofer1` | Entrar al panel del chofer y activar **Disponible para recibir viajes** | Aparece "Esperando viajes cerca tuyo…" y la posición del chofer en el mapa |
| 2 | Pestaña A, `pasajero1` | Entrar al panel del pasajero y tocar un destino en el mapa | Precio, distancia y tiempo estimados, y "N choferes disponibles cerca". El botón **Pedir viaje · $…** queda habilitado |
| 3 | Pestaña A | **Pedir viaje** | Estado "Buscando chofer" y el indicador "En vivo" (conexión SSE abierta) |
| 4 | Pestaña B | **Aceptar viaje** antes de 20 segundos (lo que dura la oferta) | En B aparece "Viaje en curso". En A, sin recargar, el estado pasa a "Chofer asignado" y se ve el vehículo |
| 5 | Pestaña B | **Voy en camino** | En A: "Chofer en camino" |
| 6 | Pestaña B | **Iniciar viaje** | En A: "En viaje" |
| 7 | Pestaña B | **Finalizar viaje** | En B el comprobante dice "Cobro aprobado". En A: "Finalizado", el precio final y el comprobante con "Pago aprobado". Aparece **Pedir otro viaje** |

Respaldo automático: `e2e/pruebas/viaje-completo.test.js`, `services/trips/tests/integracion/flujo-de-viaje.test.js`.

### 1.2 Cancelación, oferta vencida y sin choferes

| Qué probar | Cómo | Qué se debería ver |
|---|---|---|
| El pasajero cancela | Pedir un viaje y tocar **Cancelar viaje** antes de que el chofer inicie | El viaje queda cancelado y el chofer deja de ver la oferta |
| La oferta vence sola | Pedir un viaje con el chofer disponible y **no** aceptar | A los 20 segundos la oferta desaparece del chofer y el viaje pasa al siguiente candidato; si no queda ninguno, queda `sin_choferes_disponibles`. Ocurre aunque el chofer haya cerrado la pestaña, porque lo procesa un proceso del servidor |
| El chofer cancela, con motivo | Con el viaje asignado, en B tocar **Cancelar el viaje** | Pide un motivo y el viaje queda cancelado por el chofer |
| Sin choferes cerca | Apagar **Disponible** en B y tocar un destino en A | La pantalla avisa que no hay choferes y **Pedir viaje** queda deshabilitado |
| Origen fuera de la zona de servicio | Tocar un origen lejos de la ciudad | Aviso de zona y el botón queda deshabilitado |

Respaldo: `services/trips/tests/concurrencia/vencimiento-vs-aceptar.test.js`, `services/trips/tests/integracion/vencimiento-de-ofertas.test.js`, `e2e/pruebas/validaciones.test.js`.

### 1.3 Variante B: viajes programados

| Qué probar | Cómo | Qué se debería ver |
|---|---|---|
| Agendar un viaje | Como pasajero: elegir destino, **Agendar**, **En 90 min**, **Agendar viaje** | Mensaje "Viaje agendado". En **Ver mis viajes** aparece como **Programado** |
| Anticipación mínima | Agendar con una hora muy cercana (menos de 60 minutos) | El servidor lo rechaza con un mensaje y no se guarda nada |
| Búsqueda anticipada | Un worker empieza a buscar chofer 30 minutos antes (`PROGRAMADO_ANTELACION_MIN`). Si no encuentra, avisa al pasajero con esa antelación | Se verifica con el test del worker |
| Sin solapamientos | Un chofer no puede tener dos viajes con ventanas que se pisan, ni uno programado que pise uno en curso | Lo impide el dominio y una restricción `EXCLUDE` de la base (ADR 0006). Se verifica con los tests de concurrencia |

Respaldo: `e2e/pruebas/programados.test.js`, `services/trips/tests/integracion/worker-de-programados.test.js`, `services/trips/tests/concurrencia/programados-solapados.test.js` y `programado-vs-inmediato.test.js`.

### 1.4 Operador

Entrar con `operador@rumbo.test`: **Centro de control**.

| Qué probar | Cómo | Qué se debería ver |
|---|---|---|
| Viajes en curso | Con un viaje abierto, mirar el panel y usar los filtros **Buscando**, **En marcha**, **Agendados** | El viaje y los choferes en el mapa |
| Cancelar con motivo | Tocar el viaje, escribir el motivo y **Cancelar este viaje** | El botón se habilita recién con un motivo; el viaje queda cancelado y el pasajero lo ve |
| Rol equivocado | Entrar como pasajero a `/operador` | Vuelve al inicio; la API del operador responde 403 |

### 1.5 Administrador

Entrar con `admin@rumbo.test`: **Administración**.

| Qué probar | Cómo | Qué se debería ver |
|---|---|---|
| Habilitar choferes | Con `chofer5@rumbo.test` (no habilitado): intentar ponerse disponible. Después habilitarlo desde el panel del administrador | Antes de habilitarlo, **Disponible** aparece deshabilitado con el aviso de que falta la habilitación (por la API responde 403 `CHOFER_NO_HABILITADO`). Después, puede ponerse disponible |
| Tarifa | Cambiar los valores de la tarifa | La próxima estimación usa la nueva tarifa (se guarda en la base y la caché de Redis vence a los 60 segundos) |
| Zonas | Editar las zonas, con vista previa en el mapa | Un origen fuera de las zonas activas se rechaza |

### 1.6 Errores y permisos

| Qué probar | Cómo | Qué se debería ver |
|---|---|---|
| Recurso ajeno | Con la API (parte 4, demo 5), pedir el viaje de otro pasajero | **404**, igual que un viaje que no existe |
| Rol no permitido | Un pasajero llama a una ruta del operador | **403** |
| Sin sesión | Llamar a una ruta protegida sin token | **401** |
| Campo no declarado | Enviar un cuerpo con un campo de más | **400**, el esquema es estricto |
| Límite de intentos | Fallar el login más de 5 veces en un minuto | **429** con `Retry-After` |

La pantalla **Observabilidad** (`/observabilidad`) muestra el estado de los servicios, un error real con su identificador de correlación y cómo buscarlo en el log.

### 1.7 Observabilidad: OpenTelemetry y Grafana

Los tres servicios escriben logs en JSON con un identificador por pedido (`idCorrelacion`), que permite seguir un error desde la respuesta hasta el log: se ve con `docker compose logs trips` en el camino 1, y paso a paso en la pantalla **Observabilidad**.

El envío de métricas, trazas y logs por OpenTelemetry está **apagado por defecto** (`OTEL_SDK_DISABLED=true`): nada del sistema ni de los tests depende de él. Para verlo en un tablero hace falta una cuenta propia de Grafana Cloud (u otro receptor OTLP):

1. En `.env` (camino 1) o en `despliegue/.env` (camino 2) poner `OTEL_SDK_DISABLED=false` y completar `OTEL_EXPORTER_OTLP_ENDPOINT` y `OTEL_EXPORTER_OTLP_HEADERS` con los datos de esa cuenta.
2. Volver a levantar: `docker compose up -d` o `npm run produccion:local`.
3. En Grafana, importar el tablero [`observabilidad/tablero.json`](observabilidad/tablero.json): pedidos por segundo, tasa de errores, latencia p95 y p99, memoria, CPU, caché, logs y trazas. Las métricas llegan cada 15 segundos.

La decisión está en [`adr/0012-observabilidad-con-opentelemetry-y-grafana-cloud.md`](adr/0012-observabilidad-con-opentelemetry-y-grafana-cloud.md) y las demos de operación, en [`../demo/observabilidad.md`](../demo/observabilidad.md).

## Parte 2: varios choferes a la vez

En `/escenario` (solo con el modo demo encendido): un pasajero y tres choferes en la misma pantalla.

| Qué probar | Cómo | Qué se debería ver |
|---|---|---|
| Aceptación simultánea | Pedir el viaje y tocar **Aceptar** en los tres choferes casi a la vez | Uno queda con el viaje y los otros reciben el rechazo (409 `VIAJE_NO_DISPONIBLE`) |
| Cancelar y aceptar a la vez | Cancelar el viaje y aceptar al mismo tiempo | El resultado es uno de dos estados definidos, nunca un chofer asignado a un viaje sin pasajero |
| Cerrar la app | Cerrar la app de un chofer (opción **App cerrada**) y esperar | Su oferta vence y pasa al siguiente |

## Parte 3: las reglas del servidor, con los tests

Estos tests necesitan la base de datos del **camino 1** (`docker compose up -d` y `npm run setup`). Todos los comandos son de npm o de Node y sirven en cualquier sistema operativo. Para correr un grupo de archivos, las comillas son necesarias, y cuando los archivos comparten la base de datos se agrega `--test-concurrency=1` para que corran de a uno (es lo que hace `npm test`).

**Todo junto:**

```
npm test
```

**Solo los tests de dominio (sin base ni servidor):**

```
node --env-file=.env --test "services/*/tests/dominio/*.test.js"
```

**Cada requisito, con su comando:**

| Requisito | Comando | Qué verifica |
|---|---|---|
| 50 aceptaciones simultáneas sobre un viaje | `node --env-file=.env --test services/trips/tests/concurrencia/aceptar-50.test.js` | Exactamente una tiene éxito y las otras 49 reciben un rechazo claro; se verifica el dato final en la base |
| Cancelar y aceptar a la vez | `node --env-file=.env --test services/trips/tests/concurrencia/cancelar-vs-aceptar.test.js` | El viaje termina en uno de los dos estados documentados |
| Un chofer, un solo viaje activo | `node --env-file=.env --test services/trips/tests/concurrencia/chofer-un-viaje.test.js` | Un chofer ocupado no puede aceptar otro viaje |
| Sin interbloqueos (orden de bloqueo) | `node --env-file=.env --test services/trips/tests/concurrencia/sin-interbloqueo.test.js` | Viaje y después chofer, siempre en ese orden (ADR 0005) |
| Doble cobro | `node --env-file=.env --test services/trips/tests/concurrencia/finalizar-doble-cobro.test.js` | Finalizar dos veces cobra una sola |
| Idempotencia | `node --env-file=.env --test services/trips/tests/concurrencia/idempotencia.test.js` | La misma `Idempotency-Key` produce el efecto una sola vez |
| Variante B | `node --env-file=.env --test --test-concurrency=1 "services/trips/tests/concurrencia/programado*.test.js"` | Dos programados que se solapan, y un programado contra uno inmediato |
| Ubicaciones simultáneas | `node --env-file=.env --test services/location/tests/concurrencia/registro-simultaneo.test.js` | Muchos choferes enviando ubicación a la vez |
| Solo las carreras | `npm run test:concurrencia` | Todas las anteriores |

**Seguridad:**

| Requisito | Comando | Qué verifica |
|---|---|---|
| Recurso ajeno | `node --env-file=.env --test services/trips/tests/seguridad/acceso-ajeno.test.js` | Un viaje ajeno responde 404 |
| Roles | `node --env-file=.env --test services/trips/tests/seguridad/matriz-de-roles.test.js` | Cada rol solo accede a lo suyo (403) |
| Contaminación de prototipo | `node --env-file=.env --test services/trips/tests/seguridad/contaminacion-de-prototipo.test.js` | `__proto__` y `constructor.prototype` se rechazan y no contaminan |
| Límite de solicitudes | `node --env-file=.env --test services/trips/tests/seguridad/limite-de-solicitudes.test.js` | 429 con encabezados informativos |
| Login y contraseñas | `node --env-file=.env --test --test-concurrency=1 "services/identity/tests/seguridad/*.test.js"` | Hash con argon2, límite de intentos, no filtra datos |
| Ubicación ajena | `node --env-file=.env --test services/location/tests/seguridad/ubicaciones.test.js` | Nadie ve la ubicación de un chofer que no es su chofer asignado |
| Logs sin secretos | `node --env-file=.env --test --test-concurrency=1 "services/*/tests/seguridad/auditoria-de-logs.test.js"` | Los logs no incluyen contraseñas, tokens ni la clave interna |
| Encabezados y CORS | `node --env-file=.env --test --test-concurrency=1 "services/*/tests/seguridad/endurecimiento.test.js"` | Helmet y CORS restringido |
| Dependencias | `npm run audit` | Sin vulnerabilidades altas ni críticas |

**Arquitectura, configuración y ciclo de vida:**

| Requisito | Comando | Qué verifica |
|---|---|---|
| El dominio no importa Express ni `pg` | `node --env-file=.env --test "services/*/tests/arquitectura.test.js"` | Falla si el dominio importa algo de infraestructura |
| Variables de entorno validadas | `node --env-file=.env --test packages/shared/tests/config.test.js` | Si falta o es inválida una variable, el proceso termina con el nombre exacto |
| `/health` y `/ready`, y apagado ordenado | `node --env-file=.env --test --test-concurrency=1 packages/shared/tests/salud.test.js packages/shared/tests/servidor.test.js` | `/health` y `/ready` son distintos; al recibir la señal de apagado, termina los pedidos en curso antes de salir |
| Manejo de errores | `node --env-file=.env --test packages/shared/tests/errores.test.js` | Un único formato de error, con `idCorrelacion` y sin stack |
| Lint | `npm run lint` | Sin errores |

**Ver `/health` y `/ready` a mano:** abrir `http://localhost:3002/health` y `http://localhost:3002/ready` en el navegador (y lo mismo con los puertos 3001 y 3003).

## Parte 4: la API sin interfaz

La carpeta [`demo/`](../demo) tiene los pedidos listos, en el orden de la demo. Con *REST Client* de VS Code, copiar `demo/.env.example` a `demo/.env`, completar las contraseñas y ejecutar cada archivo:

| Archivo | Qué muestra |
|---|---|
| `01-ciclo-completo.http` | Estimar, pedir, aceptar, en camino, iniciar y finalizar |
| `02-aceptaciones-simultaneas.http` | Varios choferes aceptan el mismo viaje |
| `03-cancelacion-simultanea.http` | Cancelar y aceptar a la vez |
| `04-oferta-vence.http` | Una oferta que vence y pasa al siguiente chofer |
| `05-viaje-ajeno.http` | Un pasajero intenta ver el viaje de otro: 404 |
| `06-variante-b-programados.http` | Agendar y los rechazos de la variante B |
| `07-idempotencia.http` | La misma clave dos veces |
| `08-limite-429.http` | El límite de intentos del login |
| `09-bloques-de-operacion.http` | Variable de entorno faltante, apagado ordenado con un pedido lento, error con `idCorrelacion` y servicio caído (los comandos de terminal están en los comentarios del archivo) |
| `10-carga-500-choferes.http` | La carga de 500 choferes |

El contrato completo de los endpoints, con sus códigos de respuesta y errores, está en [`api.md`](api.md).

## Parte 5: pruebas complementarias (end-to-end y de carga)

Son complementarias: no hace falta correrlas para corregir, porque la secuencia de corrección es `npm test`. Muestran el flujo completo en un navegador real y el comportamiento bajo carga. Necesitan el **camino 2** levantado (`npm run produccion:local`).

| Qué | Comando | Qué verifica |
|---|---|---|
| End-to-end con Playwright | `npm run e2e` | 13 pruebas en un navegador real: login de los cuatro roles, viaje completo, la carrera de dos choferes, variante B, validaciones, 404 y 403. Unos 35 segundos. La primera vez: `npx playwright install chromium` |
| Lo mismo, con el navegador visible | `npm run e2e:ver` | Se ve cada paso |
| Reporte | `npm run e2e:reporte` | Pasos y capturas de la última corrida |
| Carga con K6 (demo) | `npm run k6:demo` | Tres escenarios; en el último, diez choferes aceptan el mismo viaje, diez veces: gana exactamente uno cada vez. Necesita K6 instalado |

Antes de `npm run e2e` hay que poner en `despliegue/.env` los valores `URL_TESELAS=` (vacía) y `LOGIN_LIMITE=100`, y volver a correr `npm run produccion:local`. El detalle está en [`pruebas-e2e.md`](pruebas-e2e.md) y [`pruebas-de-carga.md`](pruebas-de-carga.md).

## Parte 6: dónde ver cada requisito del enunciado

| Requisito | Dónde |
|---|---|
| Bloque 1: arranque en máquina limpia | [`guia-de-arranque.md`](guia-de-arranque.md), camino 1 |
| Bloque 2: arquitectura hexagonal | [`arquitectura.md`](arquitectura.md); `services/*/tests/arquitectura.test.js` |
| Bloque 3: configuración y ciclo de vida | `packages/shared/tests/config.test.js`, `salud.test.js` y `servidor.test.js` |
| Bloque 4: errores y logs | `packages/shared/tests/errores.test.js` y `logger.test.js`; pantalla **Observabilidad** |
| Bloque 5: seguridad | Parte 3, tabla de seguridad |
| Bloque 6: concurrencia e idempotencia | Parte 3, tabla de concurrencia; [`adr/`](adr) 0005, 0006 y 0010 |
| Bloque 7: event loop y tarea pesada | [`mediciones.md`](mediciones.md); `npm run medir:solicitud` y `npm run medir:carrera` |
| Bloque 8: tests | `npm test` |
| Tiempo real | [`adr/0009-sse-para-el-seguimiento-en-tiempo-real.md`](adr/0009-sse-para-el-seguimiento-en-tiempo-real.md); contrato en [`api.md`](api.md), sección 4.5 |
| Búsqueda de choferes cercanos | [`adr/0007-grilla-en-memoria-para-buscar-choferes.md`](adr/0007-grilla-en-memoria-para-buscar-choferes.md) |
| Política de retención de ubicaciones | `services/location/tests/dominio/politica-retencion.test.js` y `HISTORIAL_RETENCION_DIAS` |
| Variante B | Parte 1, sección 1.3 |
| Modelo de dominio | [`modelo.md`](modelo.md) |
| Decisiones de arquitectura | [`adr/`](adr) |
