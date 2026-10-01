# ADR 0010 — Garantizamos la idempotencia con una tabla de claves y reserva previa

- **Estado:** propuesto
- **Fecha:** 2026-10-01
- **Participaron:** _(a completar por el equipo)_

## Contexto

Un cliente reintenta cuando se corta la red o vence un timeout, y no sabe si el primer pedido se ejecutó. En las operaciones que crean algo, cobran o disparan un efecto externo, el reintento no puede repetir el efecto (invariante I12): dos viajes pedidos, dos cobros, dos registros. La cátedra exige idempotencia en esas operaciones, con un test en el que la misma petición enviada dos veces produce el efecto una sola vez. El cliente manda `Idempotency-Key`, un valor único por intención.

## Opciones consideradas

### Opción A — Tabla `idempotencia` con reserva previa y un middleware compartido
- Ventajas:
  - Un solo mecanismo para todas las operaciones, incluidas las que no insertan filas (aceptar, cancelar, finalizar).
  - La `PRIMARY KEY (usuario_id, clave)` y el `INSERT ... ON CONFLICT DO NOTHING` deciden en la base quién reserva la clave, aunque lleguen dos pedidos a la vez.
  - El reintento recibe exactamente la respuesta original.
- Desventajas:
  - La respuesta guardada y el efecto del negocio **no** están en la misma transacción.
  - Hay que purgar la tabla.
  - Cada operación protegida tiene que responder con `res.json`.

### Opción B — Columna única con la clave en cada tabla de negocio
- Ventajas: la clave se guarda en la misma transacción que el efecto, así que es atómica.
- Desventajas:
  - Solo sirve para operaciones que insertan. Aceptar, cancelar y finalizar cambian el estado de un viaje existente.
  - Cada tabla necesita su columna.
  - Para repetir la respuesta hay que reconstruirla.

### Opción C — Caché en Redis con vencimiento
- Ventajas: rápido, y el vencimiento de las claves es nativo.
- Desventajas:
  - Suma infraestructura que la cátedra pide justificar.
  - No es transaccional con PostgreSQL.
  - Sin persistencia configurada, las claves se pierden al reiniciar.

### Opción D — Sin idempotencia en el servidor (confiar en el cliente)
- Ventajas: nada que construir.
- Desventajas: no cumple el requisito, y un cliente con mala conexión cobra o pide dos veces.

## Decisión

Opción A: middleware `exigirIdempotencia({ store, operacion, logger })` de `shared` con el algoritmo de `docs/modelo.md` sección 6.
- **Clave y huella:**
  - La clave es por usuario, y el registro público usa el uuid nulo.
  - La huella es `sha256(método + ruta + cuerpo)`.
  - El formato de la clave se valida: de 8 a 128 caracteres entre letras, dígitos, `-` y `_`.
- **Respuestas ante una clave repetida:**
  - Otra huella → 422 `IDEMPOTENCIA_CLAVE_REUTILIZADA`.
  - Misma huella todavía en proceso → 409 `IDEMPOTENCIA_EN_PROCESO`.
  - Misma huella completada → la respuesta guardada, sin ejecutar nada.
- **Cuándo se guarda:** antes de enviar la respuesta, para que un cliente que perdió la conexión encuentre el resultado al reintentar. Un 5xx libera la clave para permitir el reintento.
- **Store:** dos adaptadores con el mismo contrato, `idempotencia-pg` y `idempotencia-memoria`. Las claves de más de 24 h se purgan al arrancar el servicio.

## Inventario de idempotencia

| Operación | Qué la hace idempotente |
|---|---|
| `POST /auth/registro`, `POST /viajes`, `POST /viajes/programados`, `POST /viajes/:id/aceptar`, `POST /viajes/:id/cancelar`, `POST /viajes/:id/finalizar` | `Idempotency-Key` con respuesta guardada |
| `POST /viajes/:id/en-camino`, `POST /viajes/:id/iniciar` | Transición de la máquina de estados bajo bloqueo: repetirla responde `TRANSICION_INVALIDA` sin efecto. No crean, no cobran y no notifican |
| `PUT` y `PATCH` (perfil, disponibilidad, habilitación, tarifa, zonas) | Reemplazan un valor: repetirlos deja el mismo estado |
| `POST /ubicaciones` | Muestra de telemetría: una repetición pisa la última posición y el muestreo del historial la descarta. Exigir clave a 250 pedidos por segundo es el costo que esta tarea busca evitar |

## Consecuencias

- **Orden en cada ruta:** `autenticar` → `requerirRol` → límite de tasa → `validar` → `exigirIdempotencia` → handler. Así un pedido inválido responde 400 sin consumir la clave.
- **Riesgo aceptado:** si el proceso muere después del efecto y antes de guardar la respuesta, la clave queda `en_proceso` y el reintento recibe 409 hasta la purga. El efecto **nunca** se repite. El apagado ordenado reduce el caso a una caída abrupta.
- **Tests:**
  - Misma clave dos veces → un efecto.
  - Otro cuerpo → 422.
  - Diez pedidos simultáneos → uno ejecuta y nueve reciben 409, verificado en la base.
  - Formato inválido → 400; sin usuario → uuid nulo; un 5xx libera la clave.
  - La suite de contrato corre contra los dos stores.

## Qué nos haría cambiar de decisión

Que el riesgo aceptado deje de ser aceptable, por ejemplo con un cobro real. En ese caso, la respuesta se guardaría en la misma transacción que el efecto, pasando la unidad de trabajo del caso de uso al store.
