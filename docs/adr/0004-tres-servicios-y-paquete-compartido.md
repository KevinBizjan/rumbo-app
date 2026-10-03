# ADR 0004 — Dividimos en tres servicios con una base cada uno y un paquete compartido

- **Estado:** propuesto
- **Fecha:** 2026-10-01
- **Participaron:** _(a completar por el equipo)_

## Contexto

Otro profesor exige al menos tres microservicios. La regla central del dominio ("un viaje, un chofer; un chofer, un viaje activo") necesita decidir en **una sola transacción** sobre el viaje y el chofer. El cobro también tiene que registrarse en la misma transacción que la finalización del viaje (I15). La recepción de ubicaciones tiene un perfil de carga muy distinto del resto: 500 choferes cada 2 s. Autenticación, seguridad HTTP, idempotencia, logs y apagado ordenado son iguales en todos los servicios y críticos para la seguridad.

## Opciones consideradas

### Opción A — `identity`, `trips` y `location`, una base cada uno, más `packages/shared`
- Ventajas:
  - `trips` es dueño de viajes, choferes, ofertas y cobros, así que las decisiones que cruzan esas tablas ocurren en una transacción local.
  - `location` aísla la carga de ubicaciones y es la tarea pesada de la cátedra.
  - `identity` tiene un ciclo de vida y una superficie de ataque propios.
  - `shared` evita escribir tres veces la infraestructura crítica.
- Desventajas:
  - `shared` acopla los servicios: un cambio ahí afecta a los tres.
  - Hay llamadas HTTP entre servicios, con timeouts y la necesidad de fallar cerrado.

### Opción B — Monolito modular
- Ventajas:
  - Un solo proceso y una sola base: cualquier operación puede ser una transacción.
  - Menos piezas para desplegar y explicar.
- Desventajas: no cumple el requisito de tres microservicios.

### Opción C — Más servicios (cobros y notificaciones aparte)
- Ventajas: cada servicio queda más chico y con una responsabilidad más estrecha.
- Desventajas:
  - Finalizar y cobrar dejarían de ser una transacción local. Haría falta una saga o una transacción distribuida para cumplir I15.
  - Más contenedores, más configuración y más llamadas que pueden fallar.

### Opción D — Tres servicios sobre una base compartida
- Ventajas: joins y transacciones entre datos de servicios distintos.
- Desventajas:
  - Los servicios quedan acoplados por el esquema: un cambio de tabla rompe a otro.
  - En la práctica deja de ser una arquitectura de microservicios.

### Opción E — Sin paquete compartido
- Ventajas: cada servicio es totalmente independiente.
- Desventajas:
  - Autenticación, idempotencia, validación y apagado se escriben y testean tres veces. Las tres copias pueden divergir justo en el código que el grupo atacante va a probar.

## Decisión

Tres servicios (`identity`, `trips`, `location`), cada uno con su base y su `composicion.js`, más `packages/shared` con la infraestructura común. **Solo la capa `infra` importa `shared`**: el dominio nunca.

## Consecuencias

- **Workspaces y dependencias:** `@rumbo/identity`, `@rumbo/trips`, `@rumbo/location` y `@rumbo/shared`, con un único `package-lock.json`. Cada servicio declara sus dependencias.
- **Una sola imagen de Docker:** el comando de compose elige el servicio. Cualquier cambio reconstruye la imagen de los tres.
- **Aislamiento solo lógico:** un único servidor PostgreSQL con una base por servicio (más sus `*_test` y `shared_test`) y un único usuario, que además es superusuario para crear `btree_gist`. Un servicio comprometido podría leer la base de otro. La alternativa sería un usuario por servicio con permisos mínimos.
- **Secretos compartidos:** `env_file` le pasa el `.env` completo a los tres contenedores, así que cada uno ve los secretos de los otros.
- **Llamadas internas:** `trips` llama a `location` por HTTP con `X-Internal-Key`, `X-Request-Id` propagado y timeout (`crearClienteInterno`). Si `location` no responde, `trips` falla cerrado (`docs/arquitectura.md` sección 10).
- **Una sola instancia de `trips`:** el SSE y los workers viven en el proceso (límite declarado).
- **Arranque duplicado:** los tres `servidor.js` son casi iguales. Aceptamos esa duplicación en lugar de un lanzador genérico, para que cada servicio se lea solo.

## Qué nos haría cambiar de decisión

Que una operación necesite consistencia fuerte entre dos servicios. La solución no sería una transacción distribuida, sino redibujar el límite del servicio. También, que el entorno de ataque exija aislar las bases con usuarios distintos.
