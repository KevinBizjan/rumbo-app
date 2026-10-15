# ADR 0007 — Buscamos choferes cercanos con una grilla en memoria

- **Estado:** propuesto
- **Fecha:** 2026-10-15
- **Participaron:** Sebastián Flores _(a completar con la revisión del PR)_

## Contexto

Cada solicitud de viaje necesita los choferes con posición vigente más cercanos al origen, ordenados por distancia. `location` recibe una posición por chofer cada 2 s (500 choferes son 250 escrituras por segundo) y atiende esa búsqueda mientras tanto. La cátedra pide comparar al menos dos mecanismos con su costo y no acepta "traer todos y calcular en JavaScript" sin justificarlo y medirlo (`docs/requisitos.md` 5.4).

Restricciones que pesan en la decisión:
- La imagen de compose es `postgres:16` común: PostGIS no viene incluido.
- Una posición vive `UBICACION_TTL_S` (15 s): el 99 % de lo que se escribe deja de importar a los pocos segundos. Solo el historial, muestreado, se conserva.
- `location` solo conoce posiciones. La decisión definitiva de a quién se ofrece un viaje ocurre en `trips`, bajo bloqueo; lo que devuelve `location` es una pista.
- El defensor tiene que poder explicar la solución línea por línea.

## Opciones consideradas

### Opción A — Grilla en memoria (celdas de `GRILLA_CELDA_M`) con historial en Postgres
- Ventajas:
  - Actualizar una posición es O(1) y buscar mira solo las celdas cercanas: no toca la base ni depende de la cantidad total de choferes.
  - Es dominio puro (`grilla.js`): se prueba sin base y contra una búsqueda por fuerza bruta que sirve de oráculo.
  - Entra por el puerto `Ubicaciones`: cambiarla por otra opción es tocar `composicion.js`.
- Desventajas:
  - El estado vive en el proceso: una sola instancia de `location` y hay que rehidratarlo al arrancar desde `ultima_ubicacion`.
  - Las celdas son cuadradas en grados y se angostan hacia los polos; no cruza el antimeridiano. Pasados 80° de latitud la búsqueda deja de ser confiable.
  - `GRILLA_CELDA_M` hay que elegirla: una celda mucho menor que el radio de búsqueda obliga a explorar muchos anillos.

### Opción B — PostGIS (o `cube` y `earthdistance`) con índice GiST
- Ventajas:
  - La búsqueda por índice es O(log N + k), con geodesia correcta en cualquier latitud y sin estado en el proceso: se podría escalar a varias instancias.
- Desventajas:
  - PostGIS exige cambiar la imagen de la base y el CI; `earthdistance` no, pero es menos conocida y hay que explicar `ll_to_earth`.
  - Cada posición es una escritura que mantiene el índice GiST (250 por segundo) y cada búsqueda es un viaje a la base que compite con la ingesta por el pool.
  - Hay que filtrar además por `registrado_en` para respetar el TTL.

### Opción C — Geohash en una columna con índice B-tree
- Ventajas:
  - No necesita extensiones: búsqueda por prefijo con un índice común.
  - Se explica rápido.
- Desventajas:
  - Hay que consultar el prefijo y sus vecinos por el efecto de borde, y calcular y ordenar por distancia igual en JavaScript o en SQL.
  - Mantiene el costo de la opción B (escritura indexada y viaje a la base por búsqueda) sin su exactitud.

### Opción D — Traer todas las posiciones vigentes y calcular en JavaScript (versión ingenua)
- Ventajas:
  - Es la más simple y siempre es correcta; es el oráculo natural de las demás.
- Desventajas:
  - Cada búsqueda transfiere y recorre todas las filas vigentes: el costo crece con la flota, no con lo que está cerca.
  - Cada posición cuesta dos consultas (historial y última posición) que se hacen dentro del pedido HTTP.

## Decisión

Usamos la grilla en memoria (opción A) para buscar, con `ultima_ubicacion` e `historial_ubicaciones` en Postgres como respaldo y fuente del recorrido. La versión ingenua (opción D) se implementa igual como línea base de la tarea pesada (`ubicaciones-pg-ingenuo`) y es el adaptador real de esta etapa; el adaptador que usa la grilla contra Postgres llega en el módulo S2.

## Consecuencias

- **Búsqueda:** `buscarCercanos` explora anillos de celdas desde la del punto y corta cuando el último candidato elegido ya está más cerca que lo que queda sin explorar. Si la ventana de celdas del radio es mayor que la cantidad de celdas ocupadas, recorre las ocupadas.
- **Verificación:** tres pruebas comparan la grilla contra la fuerza bruta con choferes dispersos, escasos y muy juntos, incluyendo posiciones vencidas.
- **Una sola instancia de `location`:** si hubiera dos, cada una vería solo a los choferes que le escribieron. Queda declarado como límite junto al de `trips`.
- **Reinicio:** el estado en memoria se pierde. Se reconstruye desde `ultima_ubicacion` y, de todos modos, cada chofer reenvía en 2 s.
- **Qué queda sin medir:** este ADR compara costos por razonamiento. Los números de la versión ingenua frente a la final (latencia de `POST /viajes`, lag del event loop, memoria) se miden en S2 con el protocolo de `docs/mediciones.md`; si contradicen lo escrito acá, se corrige este ADR.

## Qué nos haría cambiar de decisión

- Que haya que correr más de una instancia de `location`: pasaríamos a PostGIS (opción B) o a particionar los choferes por instancia.
- Que operemos cerca de los polos o a ambos lados del antimeridiano.
- Que la medición de S2, con 500 y con 2000 choferes, no muestre una mejora de la grilla sobre la versión ingenua, o que la memoria del proceso sea un problema.
