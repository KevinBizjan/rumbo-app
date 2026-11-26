# ADR 0013 — Cacheamos la tarifa y las zonas en Redis

- **Estado:** aceptado
- **Fecha:** 2026-10-29
- **Participaron:** Kevin, Diego, Sebas

## Contexto

Cada estimación, solicitud y viaje programado lee la tarifa y las zonas activas de la base. Cambian solo cuando el administrador las edita, así que casi todas esas lecturas devuelven lo mismo. El otro profesor pidió Redis para mostrar. La caché no puede decidir seguridad ni cobro, y el sistema tiene que seguir funcionando con Redis caído o sin configurar.

## Opciones consideradas

### Opción A — Adaptador Redis con TTL que envuelve al de pg
- Ventajas:
  - Es un adaptador más de los puertos `RepositorioParametros` y `RepositorioZonas`: el dominio no cambia y se elige en `composicion.js`.
  - Es compartida entre instancias y sobrevive a un reinicio de `trips`.
  - Los contadores `cache_aciertos_total` y `cache_fallos_total` muestran el efecto en el tablero.
- Desventajas:
  - Un componente más (otro contenedor) para un dato que cambia casi nunca.
  - Hay que decidir la invalidación y qué hacer cuando no responde.

### Opción B — Caché en la memoria del proceso
- Ventajas: sin infraestructura y sin latencia de red.
- Desventajas: no se comparte entre instancias, se pierde al reiniciar y no muestra Redis, que es lo que se pidió.

### Opción C — Sin caché
- Ventajas: ninguna fuente de datos viejos.
- Desventajas: dos consultas a la base por estimación, en el camino que más se repite.

## Decisión

Opción A. El puerto `Cache` (`leer`, `escribir`, `borrar`) tiene dos adaptadores: Redis (`infra/redis/cache-redis.js`) y memoria (`infra/memoria/cache-memoria.js`, con `Reloj` para el vencimiento). `repositorio-parametros-cache.js` y `repositorio-zonas-cache.js` envuelven al repositorio de pg.

- **Lectura.** Si está en la caché, se devuelve y se cuenta un acierto; si no, se lee de pg, se guarda con `CACHE_TTL_S` y se cuenta un fallo. Los errores (`SERVICIO_NO_DISPONIBLE` sin tarifa cargada) no se guardan.
- **Invalidación.** Guardar la tarifa o una zona escribe en pg y después borra las claves (`tarifa`; `zonas` y `zonas-activas`).
- **Redis caído.** El cliente no encola comandos sin conexión (`disableOfflineQueue`): falla al instante, se registra `warn` y se lee de la base. No hay ningún camino donde un error de Redis rechace un pedido.
- **Qué no pasa por la caché.** El cobro (`finalizarViaje`) y la lectura de la tarifa del administrador (`GET /admin/tarifa`) leen siempre de pg: la caché solo sirve a la estimación, la solicitud y el viaje programado, que muestran un precio pero no lo cobran.
- **Sin `REDIS_URL`** no se arma la caché y se usa pg directo, como antes. Los tests de `trips` corren así salvo los que piden Redis.

## Consecuencias

- La segunda estimación no toca la base de la tarifa ni de las zonas. Hay un test de integración que cambia la tarifa por fuera de la app y verifica que la caché la sirve hasta que el administrador guarda.
- **Riesgos aceptados:**
  - Una lectura que empezó antes de guardar puede escribir el valor viejo después del borrado; dura a lo sumo `CACHE_TTL_S` (60 s). La tarifa se edita pocas veces y lo que se desactualiza es una estimación, nunca un cobro.
  - Si el borrado falla porque Redis cae justo en ese momento, el valor viejo queda hasta que venza el TTL.
  - Un Redis que acepta la conexión pero no contesta podría demorar un pedido: no hay un tiempo máximo por comando. Con el Redis del compose no se dio.
- Redis se publica solo en `127.0.0.1:6379`, sin contraseña. No guarda datos de usuarios, solo la tarifa y las zonas.

## Qué nos haría cambiar de decisión

- Que aparezcan datos que sí deciden seguridad o dinero para cachear: ahí hace falta otra estrategia de invalidación, no un TTL.
- Que el tiempo de espera de Redis se note en la latencia: poner un tiempo máximo por comando o pasar a la Opción B.
