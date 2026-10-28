# Informe de mediciones

Formato exigido (`docs/requisitos.md` 6.2): hipótesis con número **escrita antes de medir** (con su commit anterior a la medición), entorno, comando exacto copiable, tabla de resultados con unidades, conclusión honesta. Mínimo 30 s de carga sostenida por corrida y **3 corridas** por escenario. Si difieren mucho, se informa. Si la hipótesis falla, se documenta igual y no se reescribe.

Las secciones se completan durante el cuatrimestre: la 1 por Sebas (semanas 4–9) y la 2 por Diego (semanas 8–9).

El lag del event loop y la memoria salen de `GET /metricas` de cada servicio (medidos desde adentro con `monitorEventLoopDelay`), no se estiman desde afuera.

## 1. Tarea pesada: recepción masiva de ubicaciones y búsqueda de candidatos

### Hipótesis (escrita y comiteada antes de medir)

Razonamiento previo, sin haber corrido todavía las tres corridas por escenario. Cada `POST /ubicaciones` de la versión ingenua hace dos consultas a Postgres; con 500 choferes cada 2 s son 250 pedidos y unas 400 consultas por segundo sobre un pool de 10 conexiones, y cada `POST /viajes` trae todas las posiciones vigentes (unas 500 filas) y calcula la distancia en JavaScript. La versión final responde el `POST /ubicaciones` solo con la grilla en memoria y escribe la base una vez por segundo.

| Medida | Base (sin carga de choferes) | Ingenua, 500 choferes | Final, 500 choferes |
|---|---|---|---|
| `POST /viajes` p95 | ≈ 30 ms | **> 100 ms** | **< 60 ms** |
| `/health` de `location` p95 | ≈ 3 ms | **> 10 ms** | **< 6 ms** |
| Lag del event loop de `location`, p99 | ≈ 20 ms | **> 40 ms** | **< 25 ms** |
| Tiempo hasta la asignación p95 | — | **> 3 s** | **≤ 3 s** |
| rss de `location` | ≈ 70 MB | ≈ 100 MB | ≈ 110 MB (la grilla y el buffer se suman) |

- Objetivo de tiempo razonable de asignación elegido por el grupo: **p95 ≤ 3 s**, con choferes simulados que consultan sus ofertas cada 2 s y aceptan entre 0,5 y 1,5 s después de verla. Con esos tiempos la espera del chofer solo ya es de 1 a 2 s en promedio, así que el margen para el sistema es chico.
- Si la diferencia entre ingenua y final no se ve con 500 choferes, se repite con 2000 y se informa.
- Esta tabla no se corrige después de ver los datos: si falla, se explica en la conclusión.

### Entorno
- Máquina, CPU, RAM:
- Sistema operativo:
- Node.js:
- PostgreSQL:
- Docker (sí/no, versión):
- Qué más estaba corriendo:

### Comandos exactos
```
# completar con los comandos copiables (arranque con UBICACIONES_MODO, simulador, autocannon)
```

### Resultados

Solicitud de viaje y asignación:

| Escenario | Corrida | POST /viajes p50 (ms) | p95 (ms) | p99 (ms) | Asignación p50 (s) | Asignación p95 (s) | Pedidos/s |
|---|---|---|---|---|---|---|---|
| Base (sin carga) | 1 | | | | | | |
| Base (sin carga) | 2 | | | | | | |
| Base (sin carga) | 3 | | | | | | |
| Ingenua, 500 choferes | 1 | | | | | | |
| Ingenua, 500 choferes | 2 | | | | | | |
| Ingenua, 500 choferes | 3 | | | | | | |
| Final, 500 choferes | 1 | | | | | | |
| Final, 500 choferes | 2 | | | | | | |
| Final, 500 choferes | 3 | | | | | | |

Endpoint liviano, event loop y memoria:

| Escenario | Corrida | /health p50 (ms) | p95 (ms) | p99 (ms) | Lag p99 `location` (ms) | Lag máx `location` (ms) | Lag p99 `trips` (ms) | Lag máx `trips` (ms) | rss `location` (MB) | rss `trips` (MB) |
|---|---|---|---|---|---|---|---|---|---|---|
| Base (sin carga) | 1 | | | | | | | | | |
| Base (sin carga) | 2 | | | | | | | | | |
| Base (sin carga) | 3 | | | | | | | | | |
| Ingenua, 500 choferes | 1 | | | | | | | | | |
| Ingenua, 500 choferes | 2 | | | | | | | | | |
| Ingenua, 500 choferes | 3 | | | | | | | | | |
| Final, 500 choferes | 1 | | | | | | | | | |
| Final, 500 choferes | 2 | | | | | | | | | |
| Final, 500 choferes | 3 | | | | | | | | | |

### Conclusión
_Qué pasó, si la hipótesis se cumplió y por qué._

## 2. Condición de carrera principal: aceptación simultánea de un viaje

### Hipótesis (escribir y comitear antes de medir)
_Número esperado de aceptaciones exitosas por viaje con y sin bloqueo, y latencia esperada._

### Entorno
_Igual que la sección 1._

### Comandos exactos
```
# completar (npm run medir:carrera con BLOQUEO_VIAJES=off y on)
```

### Resultados
| Escenario | Corrida | Viajes con más de una aceptación (de 100) | Aceptaciones exitosas por viaje (mín / máx) | p50 aceptar (ms) | p95 (ms) | p99 (ms) | Pedidos/s | Lag p99 `trips` (ms) | Lag máx `trips` (ms) | Memoria rss (MB) |
|---|---|---|---|---|---|---|---|---|---|---|
| Sin bloqueo (`off`) | 1 | | | | | | | | | |
| Sin bloqueo (`off`) | 2 | | | | | | | | | |
| Sin bloqueo (`off`) | 3 | | | | | | | | | |
| Con bloqueo (`on`) | 1 | | | | | | | | | |
| Con bloqueo (`on`) | 2 | | | | | | | | | |
| Con bloqueo (`on`) | 3 | | | | | | | | | |

### Conclusión
_Qué pasó, si la hipótesis se cumplió y por qué._
