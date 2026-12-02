# ADR 0015 — Mapa en vivo propio en SVG y posición del chofer en los viajes del operador

- **Estado:** aceptado (la decisión del mapa, opción A, se amplió con teselas de OpenStreetMap en el [ADR 0022](0022-mapa-de-calles-con-teselas-de-openstreetmap.md); la del operador sigue vigente)
- **Fecha:** 2026-10-30
- **Participaron:** Kevin, Diego, Sebas

## Contexto

La corrección del profesor pide un mapa en vivo donde se vea a los choferes moverse. Hoy:

- El pasajero ya ve a **su** chofer moverse en tiempo real: `GET /viajes/:id/seguimiento` devuelve `chofer.posicion` y el stream SSE avisa cada cambio. El mapa es un SVG propio (`web/js/mapa.js`), sin librerías ni internet.
- El operador ve los viajes en curso (`GET /operador/viajes`), pero ese endpoint **no trae la posición del chofer**, así que su mapa solo dibuja orígenes y destinos: no se ve a nadie moverse.
- La única fuente de posiciones por chofer es `GET /interno/choferes/:id/posicion`, protegida con `X-Internal-Key`. La web tiene prohibido llamar a `/interno` (lo verifica `seguridad-web.test.js`).

Dos decisiones: con qué se dibuja el mapa y de dónde salen las posiciones de los choferes para la vista del operador.

## Opciones consideradas

### Mapa: cómo se dibuja
- **A — Mejorar el SVG propio que ya existe.** Ventajas: sin dependencias, sin internet, pasa el test de seguridad, y ya proyecta puntos y zonas. Se le agrega la zona de operación, los choferes como marcadores que se mueven con transición suave y etiquetas. Desventajas: no es un mapa de calles real; es un plano esquemático.
- **B — Leaflet con tiles de OpenStreetMap.** Ventajas: mapa de calles real. Desventajas: baja imágenes de internet en cada carga; rompe la defensa sin red y el test de seguridad.
- **C — Leaflet con tiles empaquetados offline.** Ventajas: mapa de calles sin internet. Desventajas: hay que versionar muchos archivos de imagen, con límites de zoom y de área, y licencias; mucho peso para un plano chico alrededor de Resistencia.

### Posiciones del chofer para el operador
- **D — Extender `GET /operador/viajes`** para que cada viaje activo traiga la posición del chofer asignado (`chofer: { id, nombre, posicion: {lat,lng,actualizadoEn} | null }`), igual que el seguimiento del pasajero. Es el mismo dato que ya se expone, agregado para el operador.
- **E — Un endpoint nuevo que liste todas las posiciones.** Más genérico, pero expone posiciones sueltas sin viaje y es más superficie para el ataque. No hace falta: al operador solo le importan los choferes con viaje en curso.

## Decisión

Mapa: **opción A**, mejorar el SVG propio. Posiciones: **opción D**, extender `GET /operador/viajes`.

- El caso de uso del operador, al armar cada viaje activo, pide la posición del chofer asignado al puerto de ubicaciones (el mismo que usa el seguimiento) y la agrega a la respuesta. `posicion` es `null` si `location` no responde o la posición venció; nunca se devuelve una vencida.
- La web del operador refresca y dibuja esos choferes en el mapa, moviéndose. El pasajero y el chofer siguen con su mapa en vivo por SSE, ahora más prolijo.
- Se documenta en `docs/api.md` (nueva forma de la respuesta de `GET /operador/viajes`) y, si hace falta, en `docs/modelo.md`, antes de implementarlo, como pide `CLAUDE.md`.

## Consecuencias

- El operador ve una vista "de control" con todos los choferes en viaje moviéndose, sin depender de internet.
- La posición ya era visible para el pasajero dueño y para el operador a través del viaje; no se expone nada nuevo a quien no corresponde: sigue saliendo solo para el operador y por recurso.
- `location` recibe una consulta de posición por viaje activo en cada refresco del operador; como son a lo sumo 200 viajes y el refresco es cada pocos segundos, es acotado. Si se volviera pesado, se resuelve con una consulta por lotes al puerto de ubicaciones.

## Qué nos haría cambiar de decisión

Que el operador tenga tantos viajes activos que consultar una posición por viaje en cada refresco pese sobre `location`: se pasaría a una consulta por lotes o a un stream. La parte del mapa ya se revisó en el ADR 0022.
