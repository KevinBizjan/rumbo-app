# ADR 0011 — Procesamos el vencimiento de ofertas con un worker que lee la base

- **Estado:** propuesto
- **Fecha:** 2026-10-20
- **Participaron:** _(a completar por el equipo)_

## Contexto

Cada oferta vence `OFERTA_TTL_S` segundos después de crearse. Cuando vence, el sistema tiene que avanzar solo: promover la siguiente oleada de choferes o, si no queda ninguna, pasar el viaje a `sin_choferes_disponibles` y avisar al pasajero. Eso tiene que ocurrir aunque ningún chofer vuelva a llamar a la API y aunque `trips` se reinicie entre medio.

El vencimiento compite con la aceptación: un chofer puede aceptar justo cuando el worker vence su oferta. Esa carrera se resuelve con el bloqueo del viaje (ADR 0005); acá se decide cómo se dispara el vencimiento.

## Opciones consideradas

### Opción A — Worker que lee `vence_en` de la base con `FOR UPDATE SKIP LOCKED`
- Ventajas:
  - El vencimiento es un dato (`ofertas.vence_en`), no un temporizador en memoria: sobrevive a un reinicio. Al arrancar, el primer ciclo procesa lo que se atrasó.
  - No suma infraestructura ni dependencias: usa la base y el índice parcial `ofertas_vencimiento`.
  - Se prueba con un reloj manual, sin esperar tiempo real.
  - `SKIP LOCKED` hace que el worker nunca espere: un viaje que otro está aceptando o cancelando se deja para el ciclo siguiente. Si algún día corre una segunda instancia, no procesan el mismo viaje dos veces.
- Desventajas:
  - Una oferta vencida tarda hasta `WORKER_INTERVALO_MS` en promoverse. No afecta la corrección: aceptar y listar comparan `vence_en` con el reloj, así que una oferta vencida nunca se acepta ni se muestra aunque el worker todavía no la haya procesado.
  - Consulta la base en cada ciclo, aunque no haya nada que vencer.

### Opción B — Un `setTimeout` por oferta
- Ventajas: preciso al milisegundo y muy simple de escribir.
- Desventajas:
  - Los temporizadores viven en la memoria del proceso: un reinicio los pierde y las ofertas quedan `pendiente` para siempre.
  - Hay un temporizador por oferta, hasta `CANDIDATOS_MAX` por viaje.
  - No se pueden inspeccionar ni probar sin esperar tiempo real, y obligan a cancelarlos cuando el viaje se cancela o se acepta.

### Opción C — Cola con reintentos (pg-boss o BullMQ)
- Ventajas: reintentos con espera creciente, visibilidad de los trabajos fallidos y tolerancia a varias instancias.
- Desventajas:
  - Es una librería que el stack del proyecto no incluye. BullMQ además exige Redis y pg-boss suma sus propias tablas.
  - Para un único trabajo periódico y barato resulta más infraestructura que problema.

### Opción D — Cron externo que llama al servicio
- Ventajas: independiente del proceso de `trips`.
- Desventajas:
  - El cron más fino es de un minuto, mucho más que los 20 segundos de la oferta.
  - Es otro componente que operar, y para llegar a la lógica tendría que llamar por HTTP a una ruta interna.

## Decisión

Opción A. `procesar-ofertas-vencidas` corre en un worker (`infra/db/worker-ofertas.js`) que arranca en `servidor.js` y se detiene en `detener()`.

- **Ciclo.** Cada ciclo espera `WORKER_INTERVALO_MS` con un temporizador encadenado, no con `setInterval`, así dos ciclos nunca se solapan. Detener el worker aborta la espera y aguarda al ciclo en curso antes de cerrar el pool.
- **Una transacción por ciclo.** Bloquea hasta 50 viajes con ofertas vencidas (`ORDER BY id`, `SKIP LOCKED`). Por cada uno marca vencidas las ofertas, promueve la siguiente oleada con un vencimiento nuevo o lo pasa a `sin_choferes_disponibles`.
- **Solo bloquea viajes**, nunca un chofer: respeta el orden de bloqueo del ADR 0005.
- **Efectos fuera de la transacción.** El evento y el aviso al pasajero salen después del commit.
- **Errores.** Cada ciclo captura y registra su error y el worker sigue con el siguiente. Si la transacción falla a mitad, no queda nada escrito y el ciclo siguiente reintenta.

## Consecuencias

- Las ofertas vencen solas, sin llamadas del chofer ni del pasajero, y sobreviven a un reinicio. Hay un test con reloj manual que lo muestra de punta a punta.
- El peor retraso de una promoción es `WORKER_INTERVALO_MS` (1 s por defecto), contra un TTL de 20 s.
- **Riesgos aceptados:**
  - Si el proceso cae entre el commit y el aviso, el pasajero no recibe la notificación, pero el viaje ya quedó en `sin_choferes_disponibles` y el estado es consistente. El notificador es de mejor esfuerzo.
  - Al promover una oleada no se vuelve a filtrar contra la base: un chofer que pasó a estar ocupado recibe una oferta que no podrá aceptar (`CHOFER_OCUPADO`) y esa oleada se gasta. La decisión definitiva se toma al aceptar, bajo bloqueo.
  - `trips` corre en una sola instancia; con `SKIP LOCKED` una segunda no rompería datos.
  - Antes de `npm run setup` el worker falla en cada ciclo porque no hay esquema, y lo registra. No tira el servicio.
- **Tests:**
  - Dominio, con reloj manual: la segunda oleada se promueve al vencer la primera, el agotamiento pasa a `sin_choferes_disponibles`, procesar de nuevo no repite nada y un fallo a mitad no deja nada escrito.
  - Integración con la base real: el vencimiento ocurre sin ninguna llamada del chofer, el worker sigue después de un ciclo fallido y varios ciclos a la vez no procesan dos veces el mismo viaje.
  - Concurrencia: aceptar justo cuando la oferta vence deja siempre un desenlace consistente.

## Qué nos haría cambiar de decisión

- Que el TTL de las ofertas se acerque al intervalo del worker, de modo que la latencia del ciclo se note.
- Que haga falta reintentar con espera creciente o repartir el trabajo entre varias instancias con carga alta: ahí tendría sentido una cola como pg-boss.
