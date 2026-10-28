# ADR 0008 — Sacamos la escritura de ubicaciones del pedido con una cola en memoria y lotes

- **Estado:** propuesto
- **Fecha:** 2026-10-28
- **Participaron:** Sebastián Flores _(a completar con la revisión del PR)_

## Contexto

`POST /ubicaciones` es la tarea pesada de la cátedra: con 500 choferes que publican cada 2 s llegan 250 pedidos por segundo, y la búsqueda de candidatos de `trips` tiene que seguir respondiendo mientras tanto. La versión ingenua (`ubicaciones-pg-ingenuo`) hace dentro del pedido HTTP dos consultas a Postgres por cada posición (un `INSERT` al historial, cuando el muestreo lo admite, y un `UPSERT` a `ultima_ubicacion`) y cada búsqueda trae todas las posiciones vigentes. La estrategia que pide la cátedra es sacar el trabajo del pedido y ponerlo en una cola que se procesa aparte (`docs/requisitos.md` 5.4).

Lo que pesa en la decisión:
- Quien busca candidatos solo necesita la posición **más reciente** de cada chofer, y ya la sirve la grilla en memoria (ADR 0007). Lo que se escribe en la base es respaldo (`ultima_ubicacion`, para rehidratar) e historial muestreado (para el recorrido).
- Una posición vive `UBICACION_TTL_S` (15 s) y el chofer reenvía cada 2 s: perder la última posición de un instante no cambia nada. Perder puntos de historial sí cambia el recorrido, y por lo tanto el precio final, pero solo en un tramo corto.
- `location` corre en una sola instancia y no puede sumar infraestructura (Redis es de K4 y para otra cosa).
- El defensor tiene que explicar la solución línea por línea.

## Opciones consideradas

### Opción A — Buffer en memoria y escritura por lotes con un temporizador
- Ventajas:
  - El pedido queda en O(1) y sin I/O: actualiza la grilla y anota el punto en un buffer. Una vez cada `HISTORIAL_FLUSH_MS` se escribe todo con **un** `INSERT ... SELECT * FROM unnest(...)` y **un** `UPSERT` en lote: 250 pedidos por segundo pasan a 2 consultas por segundo.
  - Son unas 100 líneas, sin librerías ni procesos nuevos, y se prueba con el contrato del puerto `Ubicaciones` y con un reloj simulado.
  - La grilla sigue siendo la fuente de las búsquedas, así que el lote no demora ningún candidato.
- Desventajas:
  - Un corte abrupto (`kill -9`, falta de energía) pierde hasta `HISTORIAL_FLUSH_MS` de historial. El apagado ordenado no pierde nada porque `detener()` vacía el buffer antes de cerrar el pool.
  - Si una escritura falla, el lote se registra en el log y se descarta; no se reintenta.
  - El buffer vive en el proceso: no sirve para varias instancias.

### Opción B — Worker threads
- Ventajas:
  - El `INSERT` y el armado del lote salen del event loop principal, así que un lote grande no lo bloquea.
- Desventajas:
  - Las posiciones tienen que viajar entre hilos por `postMessage` (copia estructurada), que en estas cantidades cuesta más que el trabajo que se quiere sacar. Un lote de 250 filas es una consulta de unos milisegundos, de I/O y no de CPU: el event loop ya la atiende sin bloquearse.
  - Agrega un archivo de worker, su ciclo de vida y su apagado, y más para explicar, sin resolver el problema real (las consultas por pedido).

### Opción C — Streams (`COPY ... FROM STDIN` desde un `Readable`)
- Ventajas:
  - `COPY` es la forma más rápida de cargar filas en Postgres y el stream aplica contrapresión.
- Desventajas:
  - Hace falta `pg-copy-streams`, una librería fuera de la lista permitida.
  - `COPY` no hace `UPSERT`: para `ultima_ubicacion` habría que copiar a una tabla temporal y luego mezclar, es decir, más consultas para un lote de 250 filas, donde `unnest` ya alcanza.
  - El historial tiene a lo sumo 100 filas por segundo (un punto cada 5 s por chofer); la ventaja de `COPY` aparece con decenas de miles.

### Opción D — Cola externa (Redis con BullMQ, o una tabla de trabajos)
- Ventajas:
  - Sobrevive a la caída del proceso y permite varias instancias consumidoras. No pierde historial ante un corte.
- Desventajas:
  - Mete una pieza de infraestructura más en la ruta de cada posición: un viaje de red a Redis por pedido, y el trabajo de escribir en Postgres sigue haciéndose igual.
  - Hay que operar, monitorear y explicar la cola, y decidir qué pasa si Redis no responde (¿se rechazan las ubicaciones?).
  - Es desproporcionado para un dato que se renueva cada 2 s y vence a los 15 s.

## Decisión

Usamos un buffer en memoria con escritura por lotes (opción A), en el adaptador `ubicaciones-grilla-lotes` que elige `UBICACIONES_MODO=optimizado`. `registrar` actualiza la grilla de inmediato y anota el punto; cada `HISTORIAL_FLUSH_MS` se hace un solo `INSERT` multi-fila al historial y un solo `UPSERT` en lote a `ultima_ubicacion`. Al arrancar rehidrata la grilla desde `ultima_ubicacion`, y `detener()` vacía el buffer antes de cerrar el pool.

## Consecuencias

- **Pérdida acotada y declarada:** ante un corte abrupto se pierden hasta `HISTORIAL_FLUSH_MS` (1 s) de historial. La posición vigente se reconstruye en 2 s porque los choferes reenvían. Está en `docs/arquitectura.md` sección 13.
- **Lectura de lo propio:** `recorrido` y `purgar` vacían el buffer antes de consultar la base, para que lo recién registrado no se ignore. Es lo que hace que el contrato del puerto `Ubicaciones` valga igual para los tres adaptadores.
- **Escrituras en orden y sin duplicados:** las escrituras se encadenan, de modo que quien espera un vaciado ve también el que estaba en curso. El buffer de última posición guarda un solo punto por chofer, porque un `UPSERT` en lote no puede tocar la misma fila dos veces, y el `WHERE registrado_en <= EXCLUDED.registrado_en` impide que un lote atrasado pise a uno más nuevo.
- **Falla de la base:** el lote que no se pudo escribir se descarta y se registra con la cantidad de puntos perdidos. No se reintenta para no acumular memoria durante una caída larga. Mientras la base está caída las búsquedas siguen funcionando porque salen de la grilla.
- **Intercambio por variable de entorno:** `UBICACIONES_MODO` elige el adaptador solo en `composicion.js`. Los tests de integración, seguridad y concurrencia de `location` corren con los dos modos.
- **Resultado de la medición** (`docs/mediciones.md` sección 1, 500 choferes, 3 corridas por escenario): la ingenua completó entre 18 y 106 de 300 solicitudes de viaje, con lag p99 de `location` de 86 a 186 ms; la final completó todas, con lag p99 de 15 a 20 ms y unos 600 pedidos por segundo atendidos. La decisión se sostiene. Lo que no se cumplió (p95 de `POST /viajes` por debajo de 60 ms y de la asignación en 3 s en dos de tres corridas) se explica allí y no cambia la elección.

## Qué nos haría cambiar de decisión

- Que el historial pase a ser un dato que no se puede perder (por ejemplo, que se use para cobrar sin otra base): habría que pasar a la opción D o escribir el historial dentro del pedido.
- Que haya que correr más de una instancia de `location`: el buffer y la grilla en memoria dejan de servir y la cola tendría que ser externa.
- Que el lote creciera hasta bloquear el event loop (decenas de miles de filas por segundo): ahí aparecerían los worker threads o `COPY` por stream.
