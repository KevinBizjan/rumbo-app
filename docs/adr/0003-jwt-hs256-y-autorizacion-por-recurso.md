# ADR 0003 — Autenticamos con JWT HS256 y verificamos el acceso por recurso en los casos de uso

- **Estado:** propuesto
- **Fecha:** 2026-10-01
- **Participaron:** _(a completar por el equipo)_

## Contexto

Tres servicios necesitan saber quién hace cada pedido y con qué rol (pasajero, chofer, operador, administrador). Consultar a `identity` en cada pedido acopla los servicios y suma una llamada de red. La cátedra exige:
- Autenticación justificada.
- Contraseñas con argon2 o bcrypt y costo declarado.
- Autorización por rol fuera del frontend.
- Autorización **por recurso**: pedir algo ajeno cambiando el id responde 403 o 404, nunca el recurso.

El grupo atacante va a probar tokens vencidos, falsificados y de otro usuario, y escaladas de rol.

## Opciones consideradas

### Opción A — JWT HS256 de vida corta, verificado en cada servicio
- Ventajas:
  - Cada servicio verifica el token con `autenticar` de `shared`, sin consultar a `identity` ni a otra base.
  - Un solo secreto.
  - Con el algoritmo fijado (`algorithms: ['HS256']`), `alg: none` y la confusión de algoritmos quedan descartados.
  - Va en el encabezado `Authorization`, no en una cookie, así que no hay CSRF.
- Desventajas:
  - Cualquier servicio que conozca `JWT_SECRET` puede **emitir** tokens: si se compromete uno, se comprometen todos.
  - No se puede revocar un token antes de su `exp`.

### Opción B — Sesiones con cookie y un almacén de sesiones
- Ventajas:
  - Revocación inmediata.
  - El token no queda al alcance del JavaScript de la página.
- Desventajas:
  - `trips` y `location` tendrían que consultar el almacén de sesiones en cada pedido: es un acoplamiento y otra pieza que puede caerse.
  - Hay que defenderse de CSRF.
  - Las cookies entre puertos distintos complican CORS.

### Opción C — JWT asimétrico (RS256 o EdDSA)
- Ventajas: solo `identity` tiene la clave privada; los demás servicios verifican con la pública y no pueden emitir.
- Desventajas:
  - Dos claves que generar, distribuir y rotar.
  - Más configuración para un sistema de tres servicios en una sola máquina, operado por el mismo equipo.

### Opción D — Autorización solo en middlewares de ruta
- Ventajas: todo el control de acceso queda en un lugar visible, antes del handler.
- Desventajas:
  - Un middleware puede verificar el **rol**, pero no la **propiedad**: saber si el viaje es del pasajero exige cargar el recurso y comparar contra la relación real.
  - Si se hace en el middleware, se duplica la carga y se separa la regla del caso de uso que la necesita.

## Decisión

- **Token:** JWT HS256 con vida de `JWT_EXPIRA_MIN` minutos. Contiene `sub`, `rol`, `iat` y `exp`; `expiraEn` es exactamente `exp`.
  - Al verificarlo se fija el algoritmo, se exige `exp`, `sub` tiene que ser uuid y `rol` uno de los cuatro.
- **Contraseñas:** argon2id con `m=19456 KiB, t=2, p=1`, el mínimo que recomienda OWASP. La configuración no acepta menos.
- **Login:** el mismo error y aproximadamente el mismo tiempo para un email inexistente, una contraseña errónea o un usuario inactivo. Con email inexistente se verifica contra un hash ficticio del mismo costo.
  - Rate limit por IP y por email.
- **Rol:** se verifica con `requerirRol` en la ruta y responde 403.
- **Propiedad:** se verifica en el caso de uso contra la relación real (`dominio/autorizacion.js`, en K3) y un recurso ajeno responde **404**, para no revelar que existe.

## Consecuencias

- **El token no se revoca.** Si se desactiva un usuario, no puede iniciar sesión, pero conserva el acceso con el token que ya tiene hasta que venza (como máximo `JWT_EXPIRA_MIN`). Lo mismo con un cambio de rol. Es un límite declarado en `docs/arquitectura.md` sección 13. Para lo que importa al negocio, la habilitación del chofer se vuelve a leer en la base al aceptar un viaje.
- **`JWT_SECRET` es un secreto de los tres servicios.** En el entorno de ataque se genera uno propio, distinto del de `.env.example`.
- **Sin refresh tokens:** al vencer, se vuelve a iniciar sesión.
- **Tests:**
  - Tokens `alg: none`, vencidos, con otra firma, sin `exp`, con HS512 o con un rol inexistente → 401.
  - Escalada de rol en el registro → 400.
  - El hash es argon2id con el costo declarado y no aparece en respuestas ni logs.
  - Acceso ajeno → 404, en K3.

## Qué nos haría cambiar de decisión

- Que un hallazgo del ataque cruzado muestre que comprometer `trips` o `location` permite emitir tokens válidos. Ahí pasaríamos a la opción C: solo `identity` firma.
- Que se necesite revocar sesiones al instante (por ejemplo, para bloquear a un chofer en medio de un viaje). Ahí haría falta una lista de revocación o sesiones.
