# ADR 0023 — El pasajero y el chofer ven el cobro en el comprobante del viaje

- **Estado:** propuesto
- **Fecha:** 2026-11-12
- **Participaron:** Kevin (propuesta); la revisa Diego en el pull request

## Contexto

Al finalizar un viaje el sistema cobra a través de la pasarela y guarda el cobro (`aprobado` o `rechazado`, con su referencia). Hoy solo `POST /viajes/:id/finalizar` lo devuelve, y esa llamada es del chofer: el pasajero no recibe el cobro en ningún endpoint. Su pantalla solo cambia la etiqueta a "Precio final", sin decir si el pago se hizo, y no se le puede mostrar "pago aprobado" porque no lo sabe. Para el chofer es una línea de texto.

Restricciones: el cobro es un dato sensible del viaje, así que lo ve solo quien participa; un viaje ajeno sigue respondiendo 404; la pantalla no decide nada del cobro, solo lo muestra.

## Opciones consideradas

### Opción A — `cobro` dentro de `GET /viajes/:id` para el pasajero dueño y el chofer asignado
- Ventajas: reutiliza el endpoint que el front ya consulta, sin ruta nueva ni permisos nuevos; la autorización ya está resuelta (`esParticipante`); la respuesta coincide con la de `finalizar`, que ya trae `cobro`.
- Desventajas: una consulta más a la base cuando el viaje está finalizado (por clave única, `viaje_id`).

### Opción B — Un endpoint nuevo, `GET /viajes/:id/cobro`
- Ventajas: separa el cobro del viaje.
- Desventajas: otra ruta que documentar, validar y probar, con la misma regla de acceso; el front haría dos pedidos para armar un comprobante.

### Opción C — Que el pasajero deduzca el pago del estado `finalizado`
- Ventajas: sin cambios en la API.
- Desventajas: es falso: el cobro puede quedar `rechazado` y el viaje igual finaliza. La pantalla afirmaría un pago que no se hizo.

## Decisión

Opción A.

- `GET /viajes/:id` suma el campo `cobro: { id, montoCent, estado, referencia, creadoEn }` cuando el viaje está `finalizado` y quien consulta es el pasajero dueño o el chofer asignado. En cualquier otro caso el campo no aparece: viaje no finalizado, operador y el chofer que solo tuvo una oferta.
- El caso de uso `obtenerViaje` hace la lectura (`buscarCobro`, que ya existe en el puerto) solo si se cumplen esas dos condiciones; la ruta solo representa lo que le devuelve.
- Sin cambios en el modelo de datos ni en el listado `GET /viajes`.
- El front muestra un comprobante con tres estados: pago aprobado, pago rechazado y, si el cobro todavía no llegó, solo "viaje completado".

## Consecuencias

- El pasajero ve si su pago se aprobó, con la referencia, y el chofer ve lo mismo al finalizar.
- El operador no ve el cobro por esta vía: no lo pidió ninguna pantalla y se mantiene el mínimo acceso.
- Un viaje ajeno sigue dando 404 antes de leer el cobro; hay test de seguridad.
- Cada consulta de un viaje finalizado hace una lectura más, por clave única.

## Qué nos haría cambiar de decisión

Que el operador necesite el cobro para atender reclamos (se agrega su rol en `obtenerViaje`), o que haya más de un cobro por viaje, caso en el que habría que listarlos con su propio endpoint.
