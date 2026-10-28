# ADR 0006 — Impedimos el solapamiento de viajes de un chofer con una restricción `EXCLUDE`

- **Estado:** propuesto
- **Fecha:** 2026-10-29
- **Participaron:** _(a completar por el equipo)_

## Contexto

La variante B (viajes programados) permite que un chofer tenga varios viajes asignados a futuro, pero nunca dos cuyas ventanas se pisen. La ventana de un viaje es `[inicio − margen, inicio + duración_est + margen)`, con `inicio` igual a ahora en un viaje inmediato y a `programado_para` en uno programado.

Hay dos carreras propias (`docs/requisitos.md` 5.7):
- Dos programados con ventanas solapadas se ofrecen al mismo chofer y este los acepta a la vez.
- Un programado empieza su búsqueda mientras el chofer acepta un inmediato cuya ventana se solapa.

En los dos casos, el resultado tiene que ser exactamente un ganador, un rechazo claro para el otro y un chofer que nunca queda con ventanas solapadas. Además, el sistema ya garantiza por otra vía que un chofer tenga un solo viaje "ocupado ahora" (índice único parcial `viajes_un_activo_por_chofer`).

## Opciones consideradas

### Opción A — Restricción `EXCLUDE` sobre el rango de tiempo, más verificación de dominio bajo el bloqueo del chofer
- Ventajas:
  - La garantía vive en la base: aunque un camino de código olvide verificar, la base rechaza el solapamiento. Se prueba escribiendo por SQL, sin pasar por la aplicación.
  - Los intervalos son semiabiertos `[inicio, fin)`: dos viajes contiguos no se solapan, igual que en el dominio.
  - El dominio verifica antes, bajo el bloqueo del chofer, y devuelve `CHOFER_OCUPADO` con un mensaje claro; la restricción es la red de seguridad.
- Desventajas:
  - Necesita la extensión `btree_gist` y un índice GiST, que cuesta algo en cada escritura.
  - El error de la base (`23P01`) hay que traducirlo a `CHOFER_OCUPADO`.

### Opción B — Verificar solo en la aplicación (leer los viajes del chofer y decidir)
- Ventajas: sin extensiones ni restricciones nuevas.
- Desventajas:
  - Es leer, decidir y escribir: dos aceptaciones simultáneas leen "libre" y escriben las dos.
  - Cada nuevo camino que asigne un chofer tiene que acordarse de verificar.

### Opción C — Bloqueo de la agenda del chofer, sin restricción
- Ventajas: serializa las asignaciones de un mismo chofer.
- Desventajas:
  - Protege solo a quienes toman el bloqueo; una escritura que no lo tome rompe la regla sin que nada lo note.
  - Es el mismo bloqueo del chofer que ya existe, así que no suma garantías por sí solo.

### Opción D — Tabla de bloques de tiempo (una fila por franja de 15 minutos con `UNIQUE (chofer_id, franja)`)
- Ventajas: usa una restricción única simple, sin extensión.
- Desventajas:
  - La granularidad es artificial: hay que redondear las ventanas y dos viajes contiguos pueden chocar por el redondeo.
  - Duplica el dato (la ventana y sus franjas) y hay que mantenerlos sincronizados.

## Decisión

Opción A. La restricción `viajes_sin_solapamiento` (`EXCLUDE USING gist (chofer_id WITH =, ventana WITH &&)` sobre los estados activos) es la garantía. Al aceptar, el dominio verifica bajo el bloqueo del chofer (primero el viaje, después el chofer, `docs/adr/0005`) y responde `CHOFER_OCUPADO`.

Regla para decidir si un chofer está ocupado:
- Para un viaje **inmediato** cuenta cualquier viaje activo ahora (en camino, en curso o asignado inmediato) y cualquier ventana que se solape.
- Para un viaje **programado** cuenta solo la ventana que se solapa. Así un chofer que está terminando un viaje puede tomar un programado que empieza después. Cuando ese programado pase a "en camino", el índice `viajes_un_activo_por_chofer` vuelve a impedir que tenga dos viajes a la vez.

## Decisión complementaria — la búsqueda de un programado ocurre en una sola transacción

El worker de programados toma el viaje (`FOR UPDATE SKIP LOCKED`), marca `busqueda_iniciada_en`, consulta a `location` y crea las ofertas, todo en la misma transacción.

- **Alternativa:** marcar la búsqueda y confirmar, consultar a `location` afuera y crear las ofertas en una segunda transacción. Evita una llamada de red con la fila bloqueada, pero si el proceso cae entre las dos, el viaje queda marcado como "búsqueda iniciada" y sin ofertas, y nadie lo vuelve a buscar.
- **Por qué esta:** `docs/modulos/diego.md` D3 lo indica expresamente, y el volumen lo permite (hasta 50 viajes por ciclo, cada llamada con timeout `UBICACIONES_TIMEOUT_MS`). Con una sola transacción, o el viaje queda buscado con sus ofertas o queda intacto para el próximo ciclo.
- **Costo:** durante la consulta a `location` la fila del viaje está bloqueada. Una cancelación del pasajero en ese instante espera, como mucho, el timeout.

## Consecuencias

- **Gana:** la regla "un chofer nunca tiene dos ventanas solapadas" se cumple aunque falle el código de la aplicación, y las carreras (a) y (b) tienen un solo resultado posible.
- **Pierde:** una dependencia de PostgreSQL (`btree_gist`) y un índice más; el error `23P01` se traduce en un solo lugar.
- **Queda más difícil:** la ventana usa la duración *estimada* del viaje. Si un viaje real dura bastante más, puede pisar al siguiente sin que ninguna restricción lo note (límite conocido, `docs/arquitectura.md` 13).

## Qué nos haría cambiar de decisión

- Pasar a una base sin `EXCLUDE` (habría que volver a la opción C con un bloqueo estricto).
- Que la estimación de duración fuera tan mala que las ventanas dejaran de representar la realidad: habría que reservar por duración real o con un margen mayor.
- Que el volumen de programados por ciclo hiciera inaceptable mantener la fila bloqueada durante la consulta a `location`: habría que pasar a las dos transacciones con un mecanismo de recuperación.
