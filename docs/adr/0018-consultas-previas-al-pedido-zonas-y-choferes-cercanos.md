# ADR 0018 — El pasajero consulta las zonas y los choferes cercanos antes de pedir

- **Estado:** aceptado
- **Fecha:** 2026-10-30
- **Participaron:** Kevin, Diego, Sebas

## Contexto

La app nueva elige el origen y el destino tocando el mapa, como una app de viajes. Para que eso sea usable falta información que hoy solo conoce el backend:

- **La zona de servicio.** Hoy el pasajero se entera de que su origen está fuera de la zona recién cuando el pedido falla con `FUERA_DE_ZONA`. Sin conocer la zona no se puede dibujarla ni avisar al tocar fuera.
- **Los choferes disponibles cerca.** Hoy el pasajero se entera de que no hay choferes recién después de pedir, cuando el viaje queda en `sin_choferes_disponibles`. Una app de viajes muestra los autos cercanos y avisa antes si no hay ninguno.

El front no puede resolverlo solo: la web tiene prohibido llamar a `/interno` y los choferes habilitados, disponibles y libres se deciden con datos de dos servicios y de la base.

## Opciones consideradas

### Opción A — Dos consultas de lectura en `trips`
`GET /zonas` (zonas activas) y `GET /choferes/cercanos?lat&lng` (posiciones de los choferes disponibles cerca, sin identidad). El segundo reutiliza la misma regla que la búsqueda al pedir: candidatos de `location`, filtrados contra la base (habilitado, disponible y sin viaje activo).
- Ventajas: es el mismo camino y las mismas reglas de siempre (autenticado, rol, esquema `.strict()`, límite de tasa); no expone `location`; el front deja de adivinar.
- Desventajas: dos endpoints nuevos para documentar y atacar; `location` debe devolver también la posición de cada candidato (campo extra, compatible).

### Opción B — Que el front llame a `location`
- Desventajas: hay que publicar `location` hacia el navegador, con su propia autenticación, y filtrar por habilitado y libre sigue siendo imposible (eso vive en `trips`). Descartada.

### Opción C — Un stream en vivo de todos los choferes
- Ventajas: el mapa se movería solo.
- Desventajas: expone todas las posiciones a cualquier pasajero y cuesta mucho más. Para unos pocos choferes cercanos alcanza una consulta cada pocos segundos. Descartada.

### Opción D — No mostrar choferes ni zona (como hoy)
- Desventajas: el pasajero descubre los límites por error y la app no se siente funcional. Es justo lo que se quiere corregir.

## Decisión

Opción A.

- `GET /zonas`: cualquier usuario autenticado; devuelve `{ items: [{ id, nombre, centro, radioM }] }` solo de las zonas activas, sin el campo `activa`.
- `GET /choferes/cercanos?lat&lng`: solo pasajero, con límite de 60 por minuto por usuario; devuelve `{ radioM, items: [{ lat, lng }] }` con los choferes que hoy recibirían una oferta de un viaje que sale de ese punto (radio de `RADIO_BUSQUEDA_M`, a lo sumo `CANDIDATOS_MAX`).
- La respuesta **no lleva id, nombre ni patente**: solo posiciones. Es lo que cualquier app de viajes muestra antes de pedir.
- Si `location` no responde, la lista sale vacía (falla cerrado, como la búsqueda).
- La decisión de asignar sigue siendo la de siempre, bajo bloqueo al aceptar: esta consulta es solo una pista para la pantalla.
- `GET /interno/candidatos` de `location` suma `lat` y `lng` a cada candidato.

## Consecuencias

- El mapa muestra la zona y los autos cercanos; si no hay ninguno, la app lo dice antes de pedir en vez de fallar después.
- El pasajero ve posiciones anónimas de choferes disponibles; no se expone identidad ni historial. Cada consulta recorre la grilla en memoria de `location` y consulta la base una vez, acotada por el límite de tasa.
- Dos endpoints más con su documentación, su matriz de roles y sus tests negativos (rol equivocado, parámetro de más, valor fuera de rango, límite de tasa).

## Qué nos haría cambiar de decisión

Que los autos cercanos tengan que moverse en tiempo real o que estas consultas pesen sobre `location` (stream o caché por celda), o que las posiciones anónimas permitan identificar a un chofer (se redondearían o se quitarían).
