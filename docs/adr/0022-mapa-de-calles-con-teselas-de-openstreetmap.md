# ADR 0022 — El mapa muestra las calles con teselas de OpenStreetMap

- **Estado:** propuesto
- **Fecha:** 2026-11-04
- **Participaron:** Kevin (propuesta); la revisan Diego y Sebas en el pull request. Reemplaza la decisión sobre el mapa del [ADR 0015](0015-mapa-en-vivo-propio-y-posicion-del-chofer-en-operador.md); la decisión sobre el operador de ese ADR sigue vigente

## Contexto

El ADR 0015 eligió mejorar el plano SVG propio y descartó el mapa con teselas de internet porque la defensa era sin red. Ahora el sistema se presenta desplegado (ver [ADR 0021](0021-despliegue-con-compose-caddy-y-cd-por-ssh.md)), con internet, y el plano sin calles se ve esquemático: una cuadrícula y puntos no dicen dónde están el pasajero y el chofer.

Restricciones: no sumar una dependencia al front, mantener la proyección, los marcadores, el arrastre, el zoom y los tests que ya existen, y que el mapa no deje de funcionar si no hay internet.

## Opciones consideradas

### Opción A — Leaflet con teselas de OpenStreetMap
- Ventajas: librería conocida, con zoom, arrastre y capas resueltos.
- Desventajas: una dependencia nueva que acordar y auditar; hay que reescribir `mapa-vivo.vue` (arrastre, zoom, selección de punto, marcadores animados) y los 28 tests que dependen de su proyección; Leaflet maneja su propio DOM y es incómodo de probar con happy-dom.

### Opción B — Teselas de OpenStreetMap debajo del SVG que ya existe
- Ventajas: sin dependencias. Una capa de `<img>` se ubica con la misma vista (centro y metros por píxel) que usan los marcadores, así que arrastre, zoom, selección y marcadores no cambian. La proyección local y la de las teselas (Mercator) coinciden en una zona de pocos kilómetros: a 27° de latitud la diferencia es de unos 10 m cada 10 km. La lógica son 60 líneas de funciones puras (`lib/teselas.js`) con tests.
- Desventajas: hay que mantener el cálculo de qué teselas se piden. No hay mapa vectorial ni rotación.

### Opción C — Seguir con el plano SVG sin calles
- Ventajas: sin internet y sin cambios.
- Desventajas: es lo que se ve poco profesional.

## Decisión

Opción B.

- `lib/teselas.js` elige el zoom de las teselas según la escala de la vista (`zoomParaEscala`) y calcula la posición y el tamaño en pantalla de cada tesela visible (`teselasVisibles`), con un tope de 80 imágenes: si la vista es muy grande baja el zoom.
- `mapa-vivo.vue` dibuja las teselas debajo del SVG con `referrerpolicy="origin"` (la política de uso de OpenStreetMap exige un referer, y el sitio manda `no-referrer`). El SVG va posicionado para que quede encima de las teselas.
- **Sin internet el mapa sigue funcionando:** una tesela que falla se quita, y mientras ninguna haya cargado se ve la cuadrícula de antes con su escala. Al cargar la primera, la cuadrícula se reemplaza por el mapa y aparece la atribución a OpenStreetMap.
- **Tema oscuro:** las teselas de OpenStreetMap son claras. Con el tema oscuro del sistema se invierten con un filtro de CSS.
- **Configuración:** `URL_TESELAS` (en el contenedor del front, por defecto `https://tile.openstreetmap.org`; vacía apaga el mapa base). El contenedor la valida (`https://<servidor>`), la entrega al front en `config-entorno.js` y arma con ella la política de contenido: `img-src` permite el propio sitio y ese servidor, nada más.
- Se actualiza la regla de `frontend/tests/seguridad-fuente.test.js`: el código del front no pide nada a internet salvo `https://tile.openstreetmap.org` y el enlace de atribución.

## Consecuencias

- El mapa muestra las calles de Resistencia. Para presentar hace falta internet; si falta, queda el plano de antes y la demo se sigue pudiendo hacer.
- Cada visita pide teselas a OpenStreetMap, que las ofrece con una política de uso razonable (sin descargas masivas ni anticipadas) y pide atribución. Para un uso intensivo hay que cambiar de servidor con `URL_TESELAS`.
- El navegador del usuario envía su IP y el origen del sitio a ese servidor. Es el costo de usar teselas externas.
- La regla "el front no pide nada a internet" de `CLAUDE.md` pasa a tener esa única excepción.

## Qué nos haría cambiar de decisión

Que se necesite rotar el mapa, dibujar capas vectoriales o buscar direcciones (se evalúa MapLibre o Leaflet), o que el servidor de teselas limite las peticiones de la demo.
