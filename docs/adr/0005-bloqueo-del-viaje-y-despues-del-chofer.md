# ADR 0005 — Bloqueamos primero el viaje y después el chofer al asignar

- **Estado:** propuesto
- **Fecha:** 2026-10-20
- **Participaron:** _(a completar por el equipo)_

## Contexto

La regla central del sistema es que **un viaje se asigna a un solo chofer y un chofer tiene un solo viaje activo**, aunque lleguen muchas aceptaciones a la vez. Que Node tenga un solo hilo no la protege: entre dos `await` el event loop atiende otro pedido, así que dos aceptaciones pueden leer el mismo viaje `solicitado`, decidir las dos que está libre y escribir las dos.

Hay tres tipos de choque, todos sobre los mismos datos:

- Varios choferes aceptan **el mismo viaje** (hasta `CANDIDATOS_MAX`).
- Un chofer acepta **varios viajes** a la vez (un doble clic, o dos pasajeros que lo tenían como candidato).
- El pasajero **cancela** mientras un chofer acepta, o el worker **vence** la oferta mientras el chofer la acepta.

El estado "chofer ocupado" no se guarda: se deduce de los viajes activos (`docs/modelo.md`, I10). Por eso la decisión sobre un chofer se apoya en la tabla de viajes y no en una columna que haya que mantener.

## Opciones consideradas

### Opción A — Bloqueo pesimista `FOR UPDATE` en orden fijo (viaje, chofer) más restricciones de la base
- Ventajas:
  - Serializa la decisión: las aceptaciones de un mismo viaje hacen cola y cada una ve lo que confirmó la anterior. El perdedor recibe el motivo exacto (`VIAJE_NO_DISPONIBLE`, `CHOFER_OCUPADO`) sin reintentar.
  - Cancelar contra aceptar tiene dos resultados definidos y explicables, porque ambas toman primero el bloqueo del viaje.
  - La verificación del dominio ocurre con los datos ya bloqueados, así que la habilitación del chofer se lee de la base y no del token.
  - El índice único parcial y `EXCLUDE` quedan como red de seguridad.
- Desventajas:
  - Las transacciones sobre un mismo viaje esperan en cola: la latencia de los perdedores crece con la contención, y cada una retiene una conexión del pool mientras espera.
  - El orden es una convención: una sola operación que lo invierta puede interbloquear. Hay que protegerla con tests.

### Opción B — Control optimista con la columna `version`
- Ventajas:
  - No retiene bloqueos y no puede interbloquear.
  - La columna ya existe: `UPDATE ... WHERE id = $1 AND version = $2`.
- Desventajas:
  - Con 50 aceptaciones simultáneas, 49 fallan después de haber hecho todo el trabajo, y el perdedor solo sabe que "algo cambió": para decirle el motivo tiene que volver a leer y reevaluar, o reintentar.
  - La regla del chofer involucra otras filas (sus otros viajes), que la versión de este viaje no protege.

### Opción C — Nivel `SERIALIZABLE` con reintentos
- Ventajas: el motor garantiza la serializabilidad sin que haya que elegir qué filas bloquear.
- Desventajas:
  - Aborta con `40001` ante conflictos de lectura y escritura, incluso entre transacciones que no chocan de verdad, y hay que reintentar toda la transacción.
  - Bajo 50 aceptaciones simultáneas casi todas abortan.
  - Es difícil de explicar y de medir: el resultado depende del plan que elija el motor.

### Opción D — Solo restricciones de la base, sin bloqueo
- Ventajas: nunca queda un estado inválido y no hay nada que ordenar.
- Desventajas:
  - No alcanza para "un viaje, un chofer". `viajes.chofer_id` es una columna que se sobrescribe y ninguna restricción impide que la segunda aceptación pise a la primera. Es la unicidad por chofer (índice parcial, `EXCLUDE`) la que la base sí sabe imponer.
  - Cuando la restricción salta, el trabajo ya se hizo y el error no dice qué pasó.

### Opción E — Cola por viaje
- Ventajas: orden total y determinista de las aceptaciones.
- Desventajas:
  - La cola vive en el proceso: no sobrevive a un reinicio ni a una segunda instancia.
  - Duplica con código propio lo que `FOR UPDATE` ya hace en la base.

## Decisión

Opción A. Toda decisión sobre un viaje o un chofer se toma con la fila bloqueada, y las restricciones de la base quedan como segunda línea.

- **Qué se bloquea.** La fila del viaje en `viajes` y la del chofer en `choferes`, con `SELECT ... FOR UPDATE` dentro de `UnidadDeTrabajo`.
- **Orden global.** Primero el viaje y después el chofer, nunca al revés. Al bloquear varios viajes, `ORDER BY id` o `SKIP LOCKED`.
- **Las ofertas de un viaje** se modifican siempre con el viaje bloqueado, y ese bloqueo las protege sin tener que bloquearlas.
- **Sin red dentro de la transacción.** La búsqueda de candidatos en `location` va antes de abrirla, para no alargar el tiempo que se retienen los bloqueos.
- **Red de seguridad.** Índice único parcial `viajes_un_activo_por_chofer`, `EXCLUDE` `viajes_sin_solapamiento`, `UNIQUE (viaje_id, chofer_id)` en ofertas, `UNIQUE (viaje_id)` en cobros y la `version` del viaje. `23505` y `23P01` se traducen a `CHOFER_OCUPADO`.

### Qué pasa con dos aceptaciones simultáneas

| Choque | Resultado |
|---|---|
| Dos choferes aceptan el mismo viaje | Gana el primero que toma el bloqueo del viaje. El segundo espera, ve el viaje `asignado` y recibe `409 VIAJE_NO_DISPONIBLE`. Con 50, uno recibe 200 y 49 reciben ese 409. |
| Un chofer acepta dos viajes | Cada una bloquea su viaje, pero el chofer es uno solo: la segunda espera el bloqueo del chofer, ve el viaje ya asignado y recibe `409 CHOFER_OCUPADO`. Su oferta del segundo viaje sigue pendiente. |
| Cancelar y aceptar, entra primero la cancelación | **Resultado A:** el viaje queda `cancelado_pasajero` sin chofer, las ofertas quedan `cancelada` y la aceptación recibe `409 VIAJE_NO_DISPONIBLE`. |
| Cancelar y aceptar, entra primero la aceptación | **Resultado B:** el viaje se asigna y enseguida pasa a `cancelado_pasajero` conservando el chofer como historia. Las dos responden 200 y se avisa al chofer. El chofer queda libre porque "ocupado" se deduce. |

### Por qué no hay interbloqueo

Un interbloqueo necesita un ciclo de espera: A tiene el viaje y espera al chofer mientras B tiene al chofer y espera el viaje. Si todas las transacciones toman los bloqueos de acuerdo con un mismo orden total, ese ciclo no puede formarse.

| Operación | Bloquea |
|---|---|
| Aceptar una oferta | viaje y después chofer: la única que toma dos |
| Cancelar, en camino, iniciar, finalizar | viaje |
| Vencer ofertas (worker) | viajes con `ORDER BY id` y `SKIP LOCKED`, que nunca espera |
| Declarar disponibilidad | chofer |
| Solicitar un viaje | ninguno de los existentes |

Al insertar las ofertas de un viaje nuevo, la clave foránea hacia `choferes` toma un bloqueo compartido sobre cada chofer ofertado. Choca con el `FOR UPDATE` de una aceptación en curso, pero solo la espera: la solicitud no retiene ningún viaje ajeno ni ningún otro chofer, así que no cierra ciclo.

Que este argumento se cumple, y que no es trivial, lo muestran los tests de `tests/concurrencia/sin-interbloqueo.test.js`:

- Dos transacciones que toman viaje y chofer en orden **inverso** se interbloquean y Postgres aborta una con `40P01`. Con el mismo orden, la segunda espera.
- Varias aceptaciones repetidas del mismo chofer hacen cola detrás de un bloqueo ajeno del viaje y se liberan juntas. Si la mitad de las aceptaciones invirtiera el orden, este test falla con 500 por `40P01` en cada corrida (se comprobó con esa mutación).

### Inventario de operaciones con condición de carrera

| Operación | Mecanismo | Dónde se prueba |
|---|---|---|
| Dos choferes aceptan el mismo viaje | Bloqueo del viaje; el estado y la oferta se leen ya bloqueados; `version` | `aceptar-50` |
| Un chofer acepta dos viajes a la vez | Bloqueo del chofer y comprobación bajo ese bloqueo; índice único parcial `viajes_un_activo_por_chofer` | `chofer-un-viaje`, `restricciones-de-base` |
| El pasajero cancela mientras un chofer acepta | Bloqueo del viaje; dos resultados definidos | `cancelar-vs-aceptar` |
| El worker vence una oferta mientras el chofer la acepta | Bloqueo del viaje; `SKIP LOCKED`; la vigencia se compara con el reloj ya bajo bloqueo | `vencimiento-vs-aceptar` |
| Dos programados solapados se asignan al mismo chofer | Bloqueo del chofer; `EXCLUDE` (ADR 0006) | Pendiente: lo implementa D3 |
| Un programado busca chofer mientras ese chofer acepta un inmediato | Bloqueo del chofer; `EXCLUDE` (ADR 0006) | Pendiente: lo implementa D3 |
| Dos finalizaciones del mismo viaje (doble cobro) | Bloqueo del viaje; transición `en_curso` a `finalizado` una sola vez; `UNIQUE (viaje_id)` en `cobros` | `finalizar-doble-cobro`, `idempotencia` |
| La misma `Idempotency-Key` llega dos veces a la vez | `PRIMARY KEY` de `idempotencia` (ADR 0010) | `idempotencia` |
| Dos registros con el mismo email | `UNIQUE` en `usuarios.email` (identity) | Tests de identity |
| El administrador deshabilita a un chofer mientras acepta | La habilitación se lee bajo el bloqueo del chofer. El endpoint que la cambia (K3) tiene que tomar el mismo bloqueo | Dominio: `aceptar-oferta` |
| Cancelar y marcar en camino a la vez | Bloqueo del viaje; la segunda ve el estado nuevo y recibe `TRANSICION_INVALIDA` | `finalizar-doble-cobro` |
| Dos cancelaciones del mismo viaje | Bloqueo del viaje; `TRANSICION_INVALIDA` | `cancelar-vs-aceptar` |
| Declarar disponibilidad mientras se acepta | Bloqueo del chofer. Aceptar exige habilitado y libre, no `disponible`: esa marca solo decide quién recibe ofertas | `chofer-un-viaje` |
| Dos ciclos del worker sobre los mismos viajes | `FOR UPDATE SKIP LOCKED` | `worker-de-ofertas` |
| Solicitar viajes mientras se aceptan otros | Sin conflicto: un chofer puede tener varias ofertas y se decide al aceptar. La clave foránea no cierra ciclo | `sin-interbloqueo` |

## Consecuencias

- La regla central se cumple bajo carga y se puede explicar en pocas frases: se bloquea el viaje, después el chofer, y el que llega segundo ve lo que dejó el primero.
- **Contención.** Las N aceptaciones de un mismo viaje se serializan: el tiempo de las perdedoras crece con N y cada una retiene una conexión del pool (10 por defecto) mientras espera. Es el costo que se mide en D3.
- **El orden es una convención.** Lo protegen un test por caso de uso que espía el orden de las llamadas a `bloquearPorId` y los tests de `sin-interbloqueo`.
- **`BLOQUEO_VIAJES=off`** deja de bloquear el viaje y de comparar la versión, solo para medir la carrera y para la defensa. En cinco rondas de 50 aceptaciones simultáneas (2026-10-20):

  | | Respuestas 200 | Choferes en `viajes.chofer_id` | Ofertas `aceptada` | Avisos "un chofer aceptó" |
  |---|---|---|---|---|
  | `on` | 1 en cada ronda | 1 | 1 | 1 |
  | `off` | 5, 9, 10, 10 y 10 | 1 (el de la última escritura) | las mismas que las respuestas 200 | las mismas que las respuestas 200 |

  El tope de 10 coincide con el tamaño del pool de conexiones (10 por defecto): solo esas transacciones corren a la vez y leen el viaje todavía `solicitado`; las demás esperan una conexión y ya lo ven asignado. Con `off`, además de `aceptar-50`, fallan los tests de cancelar contra aceptar, de las dos finalizaciones simultáneas y de estrés: el bloqueo del viaje protege toda operación que lo modifica.
- **Límites.** Una sola base: si `viajes` y `choferes` se separaran en bases distintas, ya no habría una transacción única y haría falta otro mecanismo.

## Qué nos haría cambiar de decisión

- Que la medición de D3 muestre que la cola de espera por viaje es el cuello de botella real. Entonces se podría asignar con una sola sentencia atómica (`UPDATE viajes SET ... WHERE id = $1 AND estado = 'solicitado'`) y bloquear al chofer solo si esa gana, para no retener conexiones mientras se espera.
- Que `viajes` y `choferes` dejen de vivir en la misma base.
