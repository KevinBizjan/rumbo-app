# ADR 0019 — El chofer consulta su propio perfil y su estado

- **Estado:** aceptado
- **Fecha:** 2026-10-30
- **Participaron:** Kevin, Diego, Sebas

## Contexto

La app del chofer necesita saber, al abrirse, si ya cargó su perfil, si un administrador lo habilitó y si se declaró disponible. Hoy no hay forma de leerlo: solo existe `PUT /choferes/yo/perfil`, que devuelve el chofer al escribir, y `GET /choferes`, que es del administrador. La web actual lo resolvía obligando a reescribir el perfil en cada sesión, y no podía mostrar el estado real tras recargar.

## Opciones consideradas

### Opción A — `GET /choferes/yo`, de lectura y solo para el chofer
- Ventajas: devuelve lo que el chofer ya puede escribir, con la misma representación que `PUT /choferes/yo/perfil`; el `id` sale del token y no de la ruta, así que no hay forma de pedir el perfil de otro; un chofer sin perfil recibe 404, igual que en `PUT /choferes/yo/disponibilidad`.
- Desventajas: un endpoint más para documentar y probar.

### Opción B — Guardar el perfil en el navegador
- Desventajas: el estado de habilitación lo decide el administrador en la base; una copia local queda vieja y miente. Descartada.

### Opción C — Devolver el estado del chofer en el login
- Desventajas: `identity` no conoce a los choferes de `trips`; habría que acoplar los dos servicios. Descartada.

## Decisión

Opción A. `GET /choferes/yo`, solo rol chofer, sin parámetros (cualquiera que se envíe responde 400). Responde `{ id, nombre, patente, modelo, habilitado, disponible }` o 404 si todavía no cargó el perfil.

## Consecuencias

- La pantalla del chofer muestra al abrir si está habilitado y disponible, y pide el perfil solo cuando falta.
- Un endpoint más en la matriz de roles, con su prueba de rol equivocado.

## Qué nos haría cambiar de decisión

Que otros roles necesiten el mismo perfil, o que la habilitación tenga que llegar al chofer en el momento: se revisaría el endpoint o se avisaría por el canal en vivo.
