# 6. La defensa oral: los cuatro tipos de pregunta

El docente elige quién responde y puede preguntar sobre cualquier parte del sistema. Se evalúa **el razonamiento, no solo el acierto**: decir en voz alta qué se espera y por qué, y recién después ejecutar. Si algo sale distinto de lo que dijiste, es una pregunta más (¿por qué?), no un fracaso.

Esta guía cubre los cuatro tipos (`requisitos.md` 8.2): **predicción**, **diagnóstico**, **modificación en vivo** y **justificación** de un ADR. Al final hay preguntas generales por tema y un plan de ensayo para los tres.

---

## A. Predicción: "¿qué pasa si...?"

Se predice en voz alta con justificación y después se ejecuta. Todas las respuestas de esta tabla se comprobaron contra el sistema.

| Situación | Qué pasa y por qué | Cómo comprobarlo |
|---|---|---|
| 50 choferes aceptan el mismo viaje a la vez, **con** bloqueo | **Uno** recibe `200`; los otros 49, `409 VIAJE_NO_DISPONIBLE`. Todos piden el bloqueo del viaje y se turnan: el primero lo asigna, los demás lo encuentran ya asignado | `aceptar-50.test.js` |
| Lo mismo con `BLOQUEO_VIAJES=off` | **Varios** reciben `200` (hasta 10: el tamaño del pool de conexiones) y en la base el viaje queda con más de una oferta `aceptada`. Sin el bloqueo, cada uno lee "el viaje está disponible" antes de que otro escriba | `BLOQUEO_VIAJES=off` sobre el mismo test: falla con "10 respuestas 200 para un solo viaje" |
| Cancelar y aceptar a la vez | Dos resultados válidos: **A** gana la cancelación (`cancelado_pasajero`, sin chofer, la aceptación recibe `409`); **B** gana la aceptación (`asignado` y enseguida cancelado, chofer conservado como historia, ambas `200`). Nunca un viaje asignado sin pasajero ni un chofer bloqueado | `cancelar-vs-aceptar.test.js` (40 rondas) |
| Un chofer acepta a la vez dos viajes que le ofrecieron | Uno `200` y el otro `409 CHOFER_OCUPADO` | `chofer-un-viaje.test.js` |
| Dos viajes programados con ventanas solapadas, el mismo chofer los acepta a la vez | Uno se asigna; el otro `CHOFER_OCUPADO` y queda ofertable a otro. Si el dominio fallara, el `EXCLUDE` de la base lo rechaza | `programados-solapados.test.js` |
| Diez `finalizar` simultáneos del mismo viaje | Uno cobra; los demás `409 TRANSICION_INVALIDA`; queda **un solo cobro** (bloqueo del viaje y `UNIQUE (viaje_id)`) | `finalizar-doble-cobro.test.js` |
| La misma `Idempotency-Key` dos veces | La segunda devuelve **la respuesta guardada** y no ejecuta nada de nuevo (un solo viaje). Con la misma clave y **otro cuerpo**: `422 IDEMPOTENCIA_CLAVE_REUTILIZADA`. Si la primera todavía corre: `409 IDEMPOTENCIA_EN_PROCESO`. Sin la cabecera: `400` | `idempotencia.test.js`; `demo/07-idempotencia.http` |
| La pasarela de cobro falla o no responde al finalizar | No se finaliza: se **deshace la transacción**, el viaje sigue `en_curso`, responde `503 SERVICIO_NO_DISPONIBLE` y se registra. Como fue 5xx, la clave de idempotencia se libera y se puede **reintentar con la misma clave** | `tests/dominio/finalizar-viaje.test.js` |
| Se rechaza una promesa y nadie la captura | `unhandledRejection`: se registra con nivel `error` y se llama a `detener()` con código 1; compose reinicia el contenedor (`restart: unless-stopped`) | `packages/shared/tests/servidor.test.js` |
| `SIGTERM` durante un pedido lento | El servidor deja de aceptar conexiones, **espera el pedido en curso**, cierra el pool y sale con código 0. El log muestra `Apagado iniciado` → `Pedido terminado` (`200`) → `Proceso terminado` | Demo B3 (`05-demo-y-maquina.md`) |
| Un pedido termina en error: ¿en qué orden salen los logs? | Primero la línea del **error** (nivel `error`, con el detalle y la pila) y **al final** `Pedido terminado` con `estado: 500`, porque esa línea se escribe cuando la respuesta se cierra (`res.on('close')`). Todas llevan el mismo `idPedido` y `trace_id` | Demo B4 |
| Se cae Postgres y llega `GET /viajes` | `500` genérico con `idCorrelacion`, sin ningún texto de la base; `/ready` pasa a `503`; el detalle está en el log, no en la respuesta | Demo B4 |
| Se cae `location` y se pide un viaje | `trips` **falla cerrado**: no asigna nada y el viaje queda `sin_choferes_disponibles` (nunca se asigna a ciegas). El seguimiento devuelve `posicion: null`. Si cae en `finalizar`, se cobra el **precio estimado** con `base_tarifa_final = 'estimacion'` | Verificado en vivo con `docker compose stop location` |
| Se cae Redis | `trips` registra `warn` y **lee de la base**; el pedido no falla. El cobro nunca usó la caché | `cache-de-tarifa-y-zonas.test.js` |
| Se cae Grafana o no hay internet | Se pierde telemetría; los servicios siguen. Con `OTEL_SDK_DISABLED=true` ni siquiera se intenta | `observabilidad.test.js` |
| Un pasajero pide `GET /viajes/:id` de otro | **404 `NO_ENCONTRADO`**, igual que un id inexistente: no se revela que existe | `acceso-ajeno.test.js` |
| Un pasajero llama a `POST /viajes/:id/aceptar` | **403 `PROHIBIDO`** (rol equivocado; se rechaza antes de mirar el recurso) | `matriz-de-roles.test.js` |
| Llega un cuerpo con un campo que el esquema no declara | `400 VALIDACION_FALLIDA` con `Campo no permitido`. Es `.strict()`, no una lista negra | `endurecimiento` y `seguridad` de cada servicio |
| Llega `{"__proto__": {...}}` o `constructor.prototype` | `400`, y `Object.prototype` queda intacto | `contaminacion-de-prototipo.test.js` |
| Un token con `alg: none` o vencido | `401 NO_AUTENTICADO`: la verificación fija `algorithms: ['HS256']` y exige `exp` | `tests/seguridad` de `identity` y `auth.test.js` |
| Se reinicia `trips` con una oferta pendiente | Al arrancar, el primer ciclo del worker procesa lo atrasado: el vencimiento es una **fecha en la base** (`ofertas.vence_en`), no un temporizador en memoria | Tests de integración del worker |
| El worker de ofertas lanza un error a mitad de un ciclo | La transacción no deja nada escrito; el error se registra y el ciclo siguiente **reintenta**. El worker no muere | "el worker sigue después de un ciclo fallido" |
| Se supera `LOGIN_LIMITE` | `429 LIMITE_EXCEDIDO` con `Retry-After` y `RateLimit-*` | `demo/08-limite-429.http` |
| 500 choferes con la versión ingenua | Cada ubicación hace un `INSERT` y un `UPSERT` y la búsqueda trae todas las filas: el lag del event loop de `location` sube a 86 a 186 ms (p99) y `POST /viajes` a segundos. Con la versión final, la grilla en memoria y el buffer por lotes lo dejan en 15 a 20 ms | `docs/mediciones.md` sección 1 |

### Cómo razonar una predicción

1. **¿Qué recursos comparten?** (la fila del viaje, la fila del chofer, el event loop, el pool).
2. **¿Quién toma qué bloqueo y en qué orden?** (siempre viaje y después chofer).
3. **¿Qué dato final queda en la base?** (un solo `aceptada`, un solo cobro, un solo chofer por viaje).
4. **¿Qué ve el cliente?** (qué código y qué error).
5. **¿Qué queda en el log?** (`idPedido`, `trace_id`, nivel).

---

## B. Diagnóstico: "algo está roto, encontralo"

El docente introduce una falla en una copia del repositorio y hay que **encontrarla por el síntoma**: tests que fallan, logs, respuestas. Las fallas que menciona la cátedra (`requisitos.md` 8.2) son: quitar un `await`, quitar el bloqueo de la asignación, aflojar una validación de esquema, invertir una condición de autorización, cambiar el orden de dos middlewares y quitar el manejo de un error asíncrono.

**Se ensayaron las seis en el código real** (cada una se introdujo, se corrieron los tests y se revirtió). Resultados:

| # | Falla introducida | Dónde | Tests que fallan | Síntoma que se ve |
|---|---|---|---|---|
| 1 | Quitar un `await` | `aceptar-oferta.js`, `await ofertas.guardar(oferta)` (línea 27) | `dominio/aceptar-oferta`: "si la asignación falla no queda nada escrito ni se avisa a nadie" | Si guardar falla, el caso de uso **ya no falla**: el error queda como promesa rechazada que nadie captura y el pedido sigue como si hubiera salido bien |
| 1b | Quitar un `await` | `aceptar-oferta.js`, `await viajes.guardar(actual)` (línea 26) | **Ninguno, hasta que se agregó** `dominio/aceptar-oferta`: "la oferta se marca aceptada recién cuando el viaje ya terminó de guardarse" | Con Postgres las consultas de una conexión se ejecutan en orden, así que el resultado final es el mismo; lo que cambia es el **orden de escritura** y el manejo de errores. Era una laguna del conjunto de tests, y el ensayo la encontró |
| 2 | Quitar el bloqueo de la asignación | `BLOQUEO_VIAJES=off` | `concurrencia/aceptar-50` (2 tests) | "ronda 1: 10 respuestas 200 para un solo viaje"; en la base, un viaje con más de una oferta `aceptada` |
| 3 | Aflojar una validación | `esquemas.js`, quitar `.max(90)` a la latitud | `seguridad/viajes`: "los valores fuera de rango, los tipos equivocados y los ids mal formados responden 400" | Una latitud de 91 deja de dar `400` y llega al dominio |
| 4 | Invertir una condición de autorización | `autorizacion.js`, negar `esParticipante` | `seguridad/acceso-ajeno` (4 de 8: `GET /viajes/:id`, seguimiento, cancelar...) y `dominio/autorizacion` (9) | Un pasajero ajeno ve el viaje (`200` en vez de `404`) y el dueño recibe `404` |
| 5 | Cambiar el orden de dos middlewares | `rutas.js`, `requerirRol` antes de `autenticar` en `POST /viajes` | `seguridad/matriz-de-roles`: "POST /viajes: los roles pasajero pasan" y "toda ruta exige autenticación: sin token es 401" | Sin `req.usuario` el rol se evalúa mal: un pasajero autenticado recibe `403` y un pedido sin token no da `401` |
| 6 | Quitar el manejo de un error asíncrono | `worker-periodico.js`, sacar el `try/catch` del ciclo | `integracion/worker-de-ofertas` y `worker-de-programados`: "el worker sigue después de un ciclo fallido" | El error de un ciclo se propaga como `unhandledRejection`: el servidor lo registra y se apaga con código 1 (compose lo reinicia). Se pierde el servicio entero por un fallo pasajero de un ciclo |

**Lecciones del ensayo:**

- **Un `await` faltante no siempre cambia el resultado.** Con una base real, el síntoma puede ser solo el manejo de errores o el orden. Por eso se agregó el test de orden de escritura (fila 1b).
- **`puedeVerViaje` está exportada pero la usa solo un test**: el código de producción usa `vistaDelViaje` (`obtener-viaje.js`). Negar `puedeVerViaje` no rompe ningún endpoint. Si el docente toca `autorizacion.js`, lo que importa es `vistaDelViaje` y `esParticipante`. Es código que conviene limpiar (la regla del proyecto es "sin código muerto").
- **La falla 5 es silenciosa en un solo pedido:** hay que mirar la matriz completa, por eso el test cubre *todas* las combinaciones y exige que cada ruta figure en ella.

### Cómo buscar una falla (método)

1. **Corré `npm test` y mirá qué falla.** El nombre del test dice el área: `seguridad` (validación o autorización), `concurrencia` (bloqueo), `dominio` (regla), `integracion` (adaptador o worker).
2. **Reproducí con un solo archivo** (`node --env-file=.env --test <archivo>`) y leé el mensaje de la aserción.
3. **Si no falla ningún test**, mirá los logs: `docker compose logs <servicio>` (buscá `error` y `warn`), y el `idCorrelacion` de una respuesta rara.
4. **Mirá el diff contra el commit de la entrega:** `git diff entrega-final -- services/` te muestra qué cambió.
5. **Decí en voz alta la hipótesis** antes de abrir el archivo: "el síntoma es X, así que sospecho de Y porque Z".

### Síntomas típicos y a dónde mirar

| Síntoma | Sospechá de | Mirá |
|---|---|---|
| Dos choferes con el mismo viaje; `200` múltiples | El bloqueo de la asignación | `BLOQUEO_VIAJES`, `uow-pg.js`, `bloquearPorId` en `repositorio-viajes-pg.js` |
| Un usuario ve lo de otro | Una condición de autorización invertida o ausente | `dominio/autorizacion.js`, el caso de uso del endpoint |
| `500` o promesas sin capturar en el log | Un `await` faltante o un error sin capturar | El caso de uso y los workers (`worker-periodico.js`) |
| Un campo extra o un valor raro entra | Un esquema aflojado | `infra/http/esquemas.js`, `validar(...)` en `rutas.js` |
| Un `401` o `403` que no corresponde | Orden de middlewares | `rutas.js`: `autenticado` primero, `requerirRol` después |
| Las ofertas no vencen | El worker | `worker-ofertas.js`, `worker-periodico.js`, el log de `trips` |
| Un cobro duplicado | La unicidad o el bloqueo del viaje | `cobros UNIQUE (viaje_id)`, `finalizar-viaje.js` |
| Cobro con una tarifa que no es la de la estimación | El caché o `calcularTarifa` | `tarifa.js` (una sola función) y `composicion.js` |

---

## C. Modificación en vivo

Un cambio chico de requisito que toca el dominio o un adaptador. Se evalúa si **la arquitectura permite el cambio en pocos lugares** y si se corre `npm test` después. Los cuatro cambios de abajo son los del plan de ensayo (`cierre.md` C4): cada uno se hace una vez en una rama descartable, midiendo el tiempo y contando los archivos que se tocan.

### C1. Un notificador que escribe en un archivo

**Por qué es fácil:** `trips` solo conoce el puerto `Notificador` (`notificar` y `listarDelUsuario`). `composicion.js` línea 70 elige el adaptador: `const notificador = externos.notificador ?? crearNotificadorPg({ pool, logger })`.

1. Crear `services/trips/src/infra/externos/notificador-archivo.js` con `crearNotificadorArchivo({ ruta, logger })`: `notificar` agrega una línea JSON con `appendFile`; `listarDelUsuario` lee el archivo, filtra por `usuarioId`, ordena del más nuevo al más viejo y corta en `limite`. Nunca debe rechazar al notificar (el contrato dice "mejor esfuerzo": capturar el error y registrarlo, como hace `notificador-pg.js`).
2. En `composicion.js`, cambiar la línea 70 para usar el adaptador nuevo.
3. Sumar el adaptador a la suite de contrato `services/trips/tests/contratos/notificador.test.js` (la misma que ya corre sobre memoria y pg).

**Archivos que se tocan:** el adaptador nuevo, `composicion.js` y el test de contrato. **El dominio y los casos de uso no cambian.** Es justo lo que pide la cátedra (`requisitos.md` B2): pocas líneas y en un solo lugar.

### C2. Una regla de negocio nueva en el dominio, con su test

**Ejemplo:** un pasajero no puede tener más de un viaje `solicitado` a la vez (`409`, por ejemplo `VIAJE_EN_BUSQUEDA`).

1. Agregar el código de error en `dominio/errores.js` y mapearlo en `infra/http/mapa-de-errores.js`.
2. En `dominio/casos-de-uso/solicitar-viaje.js`, dentro de la unidad de trabajo, consultar los viajes del pasajero (el puerto `RepositorioViajes` ya tiene `listarDelUsuario`) y rechazar si ya hay uno `solicitado`.
3. Test en `tests/dominio/` con los adaptadores en memoria y `Reloj` manual (sin base ni HTTP).
4. Documentar el código en `docs/api.md` (el test `api-documentada` solo compara rutas, pero la regla es sumar el error a la tabla).

### C3. Un rol nuevo con permisos limitados

**Ejemplo:** `supervisor`, que solo puede leer `GET /operador/viajes`.

1. Migración nueva en `identity` que amplíe el `CHECK` de `usuarios.rol` (una migración `003_...sql`, no editar la `001`).
2. Sumar el rol donde se valida el token: `packages/shared/src/auth.js` línea 9, `z.enum(['pasajero', 'chofer', 'operador', 'administrador'])` (si no, todo token con el rol nuevo es `401`). El registro público **no** debe permitirlo: su esquema (`services/identity/src/infra/http/esquemas.js`) solo acepta `pasajero` y `chofer`, y el rol nuevo se crearía por el seed.
3. En `services/trips/src/infra/http/rutas.js`, `requerirRol('operador', 'supervisor')` en la ruta que corresponda.
4. Sumar la fila a `matriz-de-roles.test.js`: esa matriz prueba **todas las combinaciones rol por endpoint**, así que falla hasta que el rol nuevo esté contemplado en cada ruta.

### C4. Cambiar el criterio de orden de los candidatos

**Ejemplo:** ordenar por posición más reciente en vez de por distancia, o por distancia con desempate por antigüedad.

1. El orden sale de `location` (`dominio/grilla.js`, función de búsqueda de cercanos: ordena por distancia) y se **conserva** en `trips` (`iniciar-busqueda.js` filtra y respeta el orden; la columna `ofertas.orden` lo guarda).
2. Cambiar el criterio en la grilla (y en la versión ingenua `ubicaciones-pg-ingenuo.js` si se quiere que ambos modos coincidan, porque comparten la **suite de contrato**).
3. Correr `services/location/tests/dominio/` y la suite de contrato: si los dos adaptadores no ordenan igual, el contrato falla.

**Lo que el docente mira:** que se encuentre el lugar correcto rápido, que el cambio sea chico, que se agregue o ajuste un test y que `npm test` siga verde.

---

## D. Justificación de un ADR

El docente argumenta a favor de la alternativa descartada. Vale **sostener la decisión con las consecuencias escritas** o **reconocer que hoy se decidiría distinto y por qué**. No vale no recordar que hubo una decisión. Cada ADR está en `docs/adr/` con sus opciones, y la sección "Qué nos haría cambiar de decisión" es la mejor respuesta final.

| ADR | Decidimos | El docente defiende | Nuestra respuesta | Cuándo cambiaríamos |
|---|---|---|---|---|
| **0001** | ESM en todo el proyecto | CommonJS, más compatible | ESM es el estándar actual de Node, permite `import` estático y todas las dependencias lo soportan. Mezclar formatos agrega ambigüedad: Node decide el formato por el `package.json` más cercano, por eso `"type": "module"` está en **cada** workspace | Una dependencia indispensable que solo funcione con `require` |
| **0002** | PostgreSQL con SQL directo (`pg`) | Un ORM (Prisma) o Knex | La cátedra exige poder **mostrar el SQL que se ejecuta**; con SQL directo cada consulta está a la vista y parametrizada (`$1, $2`), y los bloqueos (`FOR UPDATE`, `SKIP LOCKED`) y el `EXCLUDE` no se expresan bien en un ORM | Que las tablas y consultas simples crezcan tanto que la conversión manual sea la mayor fuente de errores |
| **0003** | JWT HS256 de vida corta, verificado en cada servicio; autorización por recurso en los casos de uso | Sesiones con cookie, o JWT asimétrico, o autorización solo en middleware | Verificar la firma localmente evita llamar a `identity` en cada pedido. La autorización **solo en middleware** no alcanza: el middleware no conoce al dueño del recurso; por eso los casos de uso comparan contra la relación real (dueño, chofer asignado u ofertado) | Que comprometer `trips` o `location` permita emitir tokens (pasar a RS256: solo `identity` firma), o que haga falta **revocar** sesiones al instante |
| **0004** | Tres servicios, una base cada uno y un paquete compartido | Un monolito modular | `location` tiene otro perfil de carga (cientos de escrituras por segundo) y `identity` otro ciclo de vida y seguridad. `trips` **no** se parte porque la regla central necesita una transacción sobre viaje y chofer. Una base compartida rompería el aislamiento. `shared` acopla, y se acepta por el tamaño | Que una operación necesite consistencia fuerte entre dos servicios (no sería una transacción distribuida: se redibuja el límite) |
| **0005** | Bloqueo `FOR UPDATE` en orden fijo (viaje, chofer) más restricciones de la base | Control optimista con `version`, o `SERIALIZABLE` con reintentos | El bloqueo pesimista da **una sola ejecución por viaje** sin reintentos ni errores de serialización bajo contención; el orden global evita el interbloqueo; las restricciones son la segunda línea. La medición mostró el costo: p50 de aceptar de ~71 a ~120 ms y un tercio menos de pedidos por segundo | Que la medición muestre que la cola por viaje es el cuello de botella: se podría asignar con un `UPDATE ... WHERE estado = 'solicitado'` atómico y bloquear al chofer solo si gana |
| **0006** | `EXCLUDE` sobre el rango de tiempo más verificación de dominio bajo el bloqueo del chofer | Verificar solo en la aplicación | Verificar solo en la aplicación deja una ventana de carrera: dos transacciones leen "libre" y escriben. El `EXCLUDE` es una garantía de la base que **ninguna** ruta de código puede saltear | Pasar a una base sin `EXCLUDE`, o que las estimaciones de duración sean tan malas que las ventanas no representen la realidad |
| **0007** | Grilla en memoria con historial en Postgres | PostGIS con índice GiST | La grilla se actualiza en cada ubicación sin escribir en la base ni consultar. PostGIS obliga a una consulta por cada búsqueda y a escribir cada posición. La medición (500 choferes) lo respalda. **Concesión:** solo sirve con una instancia de `location` | Más de una instancia de `location` (pasar a PostGIS o particionar), operar cerca de los polos, o que la medición no muestre mejora |
| **0008** | Buffer en memoria con escritura por lotes | Worker threads o una cola externa (BullMQ) | Un `INSERT` por lote cada segundo saca la escritura del pedido sin otro proceso ni otra infraestructura. **Riesgo aceptado y declarado:** un corte pierde a lo sumo un lote, y es historial de telemetría, no un dato de negocio | Que el historial pase a ser un dato que no se puede perder (por ejemplo, para cobrar) o que haya más de una instancia |
| **0009** | SSE con snapshot al conectar | WebSocket o polling | El canal es de **un solo sentido** (servidor a cliente), SSE es HTTP común (pasa por la misma autenticación), se reconecta solo y el snapshot evita la desincronización. La autorización se resuelve **antes** de abrir el stream | Que el cliente tenga que mandar mensajes por el mismo canal (un chat) o que `trips` tenga más de una instancia (hace falta un bus externo) |
| **0010** | Tabla `idempotencia` con reserva previa y middleware compartido | Una columna única en cada tabla, o caché en Redis | Un solo mecanismo para todas las operaciones, con `PRIMARY KEY (usuario_id, clave)` como árbitro de la carrera. Redis perdería claves al reiniciarse y mezclaría disponibilidad con corrección. **Riesgo aceptado:** la respuesta se guarda después de ejecutar el efecto | Que el riesgo deje de ser aceptable (un cobro real): guardar la respuesta en la misma transacción que el efecto |
| **0011** | Worker que lee `vence_en` con `SKIP LOCKED` | Un `setTimeout` por oferta | El vencimiento es un **dato**: sobrevive a un reinicio y se prueba con un reloj manual. Un `setTimeout` se pierde al reiniciar y deja ofertas `pendiente` para siempre. **Costo:** una oferta vencida tarda hasta `WORKER_INTERVALO_MS` en promoverse, pero nunca se acepta ni se muestra vencida | Que el TTL se acerque al intervalo del worker, o que haga falta reintentar con espera creciente (ahí, una cola como pg-boss) |
| **0012** | OpenTelemetry directo a Grafana Cloud | Prometheus, Loki y Tempo propios, o un Collector | Menos infraestructura y un único estándar; con `OTEL_SDK_DISABLED=true` no depende de nadie. **Riesgo:** la cuenta es de prueba por 14 días; el sistema sigue igual sin ella | Que la cuenta gratuita no alcance o no queramos depender de un tercero: autoalojado, con el mismo protocolo |
| **0013** | Caché de tarifa y zonas en Redis con TTL | Sin caché, o caché en la memoria del proceso | Se leen en cada estimación y casi no cambian. La caché es **opcional** (sin `REDIS_URL` se usa la base) y **nunca decide cobro ni seguridad**. **Riesgo:** puede servir una tarifa vieja hasta 60 s en una estimación | Que se cacheen datos que sí deciden dinero o seguridad: ahí hace falta otra invalidación |

### Cómo defender

1. **Nombrá el problema** que resuelve la decisión (no la tecnología).
2. **Nombrá la alternativa fuerte** y reconocé su ventaja real.
3. **Decí qué se sacrificó** (el costo medido o declarado).
4. **Decí qué lo cambiaría.** Reconocer que "hoy decidiríamos distinto si..." es válido y suma.

---

## E. Preguntas generales por tema

**Arquitectura**
- *¿Por qué el dominio no importa `pg` ni Express?* Para que las reglas de negocio se puedan probar sin base ni servidor (316 tests de dominio corren sin ninguna variable de entorno) y para poder cambiar un adaptador tocando solo `composicion.js`. Lo impide ESLint y `tests/arquitectura.test.js`.
- *¿Qué es un puerto y qué es un adaptador?* Contrato en JSDoc dentro de `dominio/puertos/` y una implementación en `infra/`. Cada puerto tiene al menos dos adaptadores, el real y uno en memoria.
- *¿Dónde se arma todo?* En `composicion.js`, un solo archivo por servicio.
- *¿Qué es la `UnidadDeTrabajo`?* La transacción: `uow.ejecutar` abre `BEGIN`, entrega los repositorios ligados a esa conexión, hace `COMMIT` o `ROLLBACK`. Ahí se toman los bloqueos.

**Seguridad**
- *Autenticación frente a autorización:* quién sos (JWT) frente a qué podés hacer (rol en el middleware y relación con el recurso en el caso de uso).
- *¿Por qué 404 y no 403 para un recurso ajeno?* Para no revelar que existe.
- *¿Cómo se evita la inyección SQL?* Toda consulta es parametrizada (`$1, $2`); nunca se concatenan valores.
- *¿Cómo se evita la prototype pollution?* Los esquemas zod son **estrictos**: cualquier clave no declarada (incluidas `__proto__` y `constructor`) es un `400`. No es una lista negra.
- *¿Qué pasa con las contraseñas?* argon2id con costo configurable; el hash nunca sale en una respuesta ni en un log; el login tarda lo mismo si el usuario no existe.
- *¿Qué hace `helmet`? ¿Y CORS?* Cabeceras de seguridad; solo los orígenes de `CORS_ORIGENES` y, con `exposedHeaders`, el navegador puede leer `X-Request-Id`, `RateLimit-*` y `Retry-After`.
- *¿Cómo se comparan las claves internas?* Con `timingSafeEqual` sobre el sha256 de cada lado, así ni el tiempo ni el largo revelan la clave.

**Concurrencia y event loop**
- *¿Un solo hilo evita las carreras?* No. Node tiene un hilo, pero los `await` ceden el control: dos pedidos pueden leer "disponible" antes de que alguno escriba. La carrera está entre las **transacciones de la base**, no entre hilos.
- *¿Por qué primero el viaje y después el chofer?* Orden global de bloqueo: sin ciclo de espera no hay interbloqueo.
- *¿Qué es `SKIP LOCKED`?* Saltear las filas bloqueadas por otro: los workers no esperan ni procesan dos veces.
- *¿Qué bloquea el event loop?* Cualquier trabajo síncrono pesado (`*Sync`, bucles largos, `JSON.parse` de datos enormes). Por eso el hash va con `argon2` asíncrono y la escritura de ubicaciones va por lotes.
- *¿Por qué `setTimeout` encadenado y no `setInterval` en el worker?* Para que dos ciclos nunca se solapen.

**Idempotencia y errores**
- *¿Qué operaciones son idempotentes y cómo?* El inventario está en el ADR 0010: las que crean, cobran o disparan un efecto usan `Idempotency-Key`; `en-camino` e `iniciar` se resuelven por la máquina de estados; los `PUT` reemplazan un valor.
- *¿Cómo se sigue un error?* El cliente recibe `idCorrelacion`; ese id es el `idPedido` de los logs (vive en `AsyncLocalStorage`); con él se busca la línea con el detalle.
- *¿Por qué `AsyncLocalStorage` funciona a través de operaciones asíncronas?* Porque Node propaga el contexto a las promesas y callbacks creados dentro de `almacen.run(...)`.

**Tests**
- *¿Qué se testea y por qué?* Las reglas difíciles y los bordes, no la cobertura por número. Ver `04-tests.md`.
- *¿Qué verifica un test de concurrencia?* **El dato final en la base** (un solo `aceptada`, un solo cobro), no solo la ausencia de errores.
- *¿Qué es un test de contrato?* La misma suite corre contra todos los adaptadores de un puerto (memoria y pg), para que sean intercambiables.

**Observabilidad**
- *¿Cómo se relacionan métricas, trazas y logs?* Por `servicio`, tiempo y `trace_id`.
- *¿Cómo se sabe que un servicio se cayó?* Memoria y CPU se publican cada 15 s y hacen de latido; si dejan de llegar (ventana de 30 s), el tablero lo marca CAÍDO y salta la alerta de "sin datos".
- *¿Por qué hace falta el hook de `import-in-the-middle`?* Con ESM, `import express` no pasa por `require` y OpenTelemetry no puede enganchar Express.

---

## F. Errores frecuentes que la cátedra penaliza (`requisitos.md` 11)

Empezar por el frontend; dejar la seguridad para el final; confundir autenticación con autorización; escribir los ADR después de decidir; medir una vez con tres pedidos sin línea de base; **creer que un hilo evita carreras**; usar `number` para dinero (nosotros: enteros en centavos); que un solo integrante escriba todo el historial de Git (cada uno commitea lo suyo).

## G. Autoevaluación de la cátedra (se recorre una semana antes)

- [ ] Clon limpio en otra máquina: la secuencia 2.3 funciona tocando solo `.env`.
- [ ] Todos los tests pasan con un comando único.
- [ ] Borramos una variable y el proceso falla con mensaje claro.
- [ ] `SIGTERM` durante un pedido lento: el pedido termina antes de salir.
- [ ] Recurso ajeno → 404, con test.
- [ ] El test de la carrera principal verifica el dato final.
- [ ] La misma operación dos veces con la misma `Idempotency-Key` → efecto una sola vez.
- [ ] Tarea pesada medida en dos versiones, con números y comandos en `docs/mediciones.md`.
- [ ] Al menos 6 ADR con alternativas descartadas (hay 13).
- [ ] Bitácora de ataque completa y hallazgos respondidos con tests (**pendiente: semanas 11 y 12**).
- [ ] Sin secretos en el repositorio ni en el historial (verificado: el token de Grafana nunca se versionó).
- [ ] `npm audit` sin altas ni críticas (hay 3 moderadas de `autocannon`, declaradas en el README).
- [ ] Cada integrante explica sin ayuda el fragmento más complicado del sistema.

---

## H. Plan de ensayo para los tres

**Reparto de "mi fragmento más complicado"** (cada uno lo explica sin ayuda, y además uno de cada compañero; `cierre.md` C4):

| Quién | Fragmento propio | Un fragmento de cada compañero |
|---|---|---|
| **Kevin** | Idempotencia (`packages/shared/src/idempotencia.js`) y apagado ordenado (`packages/shared/src/servidor.js`) | La aceptación con orden de bloqueo (Diego) y la grilla y el buffer por lotes (Sebas) |
| **Diego** | Aceptación con orden de bloqueo y ventanas (`aceptar-oferta.js`, `uow-pg.js`) | Idempotencia o apagado (Kevin) y el buffer por lotes (Sebas) |
| **Sebas** | Grilla y buffer por lotes (`grilla.js`, `ubicaciones-grilla-lotes.js`) | La idempotencia (Kevin) y la aceptación (Diego) |

**Secuencia sugerida (semanas 12 y 13):**

1. **Lectura individual** de los archivos 01 a 05 (los tres, completos).
2. **Ensayo de predicción** de a dos: uno lee la tabla A y pregunta; el otro predice en voz alta y ejecuta.
3. **Ensayo de diagnóstico**: cada uno rompe algo en una rama descartable del código de otro; el dueño lo busca usando solo logs y tests.
4. **Ensayo de modificación en vivo**: los cuatro cambios de la sección C, cronometrados, anotando cuántos archivos se tocaron.
5. **Ensayo de justificación**: cada uno defiende sus ADR; el otro argumenta a favor de la alternativa.
6. **Simulacro completo** de 25 minutos con cronómetro: el "docente" elige a uno al azar y mezcla los cuatro tipos de pregunta.
7. **Máquina de la defensa**: probar la lista de `05-demo-y-maquina.md` **con la red desconectada**.

**Qué no hacer en la oral:** responder por el compañero; inventar si no sabés (decí qué mirarías: el log, el test, el ADR); ejecutar sin predecir antes; tocar la base a mano para "arreglar" un resultado; olvidar `docker compose ps` y los logs, que son tus herramientas de diagnóstico.
