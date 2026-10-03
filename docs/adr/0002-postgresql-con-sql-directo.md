# ADR 0002 — Usamos PostgreSQL con SQL directo (`pg`)

- **Estado:** propuesto
- **Fecha:** 2026-10-01
- **Participaron:** _(a completar por el equipo)_

## Contexto

La cátedra exige una base relacional, deja libre la forma de acceso a datos y pide poder mostrar el SQL que se ejecuta. Nuestro problema central depende de herramientas propias de PostgreSQL:
- `SELECT ... FOR UPDATE` para bloquear viaje y chofer en orden.
- `FOR UPDATE SKIP LOCKED` en los workers de vencimientos y de programados.
- Un índice único parcial (`viajes_un_activo_por_chofer`).
- Una restricción `EXCLUDE` sobre rangos `tstzrange` para que no se solapen los viajes de un chofer.
- `INSERT ... ON CONFLICT DO NOTHING` para la idempotencia.
- Bloqueos advisory en el migrador.

Además, el dominio no puede depender de la base (arquitectura hexagonal).

## Opciones consideradas

### Opción A — SQL directo con `pg` y un migrador propio
- Ventajas:
  - Todo lo anterior se escribe tal cual en SQL.
  - El SQL que se ejecuta es el que está en el código: en `infra/db/*-pg.js` y en `infra/db/migraciones/NNN_*.sql`. Se puede mostrar línea por línea en la defensa.
  - Una sola dependencia (`pg`).
  - El migrador mide unas 60 líneas (`packages/shared/src/db.js`): aplica los archivos pendientes en orden, en **una sola transacción** (el DDL de PostgreSQL es transaccional) y bajo un bloqueo advisory, y los registra en `schema_migrations`.
- Desventajas:
  - Hay que parametrizar cada consulta a mano (`$1, $2`) y convertir filas en objetos del dominio a mano.
  - No hay migraciones hacia atrás: para deshacer, se escribe una migración nueva.
  - El migrador es código nuestro que hay que testear. Lo hacemos: idempotencia, rollback ante un archivo inválido y dos migradores simultáneos.

### Opción B — Query builder (Knex) con sus migraciones
- Ventajas:
  - Arma consultas componibles y trae migraciones con ida y vuelta.
  - Sigue siendo cercano a SQL.
- Desventajas:
  - `EXCLUDE`, `tstzrange`, `SKIP LOCKED` y los índices parciales igual terminan como `knex.raw`, así que habría dos formas de escribir SQL.
  - Agrega una API que el equipo tiene que aprender y explicar.
  - El SQL real queda detrás de la API: para mostrarlo hay que activar el modo depuración.

### Opción C — ORM (Prisma o Sequelize)
- Ventajas:
  - Productividad en operaciones simples.
  - Modelos declarados en un solo lugar, y en Prisma, tipos generados.
- Desventajas:
  - Oculta el SQL, justo lo que la cátedra pide mostrar.
  - El esquema de Prisma no puede declarar restricciones `EXCLUDE` ni rangos de tiempo, y los bloqueos de fila terminan en SQL crudo.
  - Los modelos del ORM tienden a filtrarse al dominio, contra la arquitectura hexagonal.
  - Prisma suma generación de código y un motor binario a la imagen de Docker.

## Decisión

PostgreSQL 16 con SQL directo mediante `pg`, una base por servicio y el migrador propio de `shared`.

## Consecuencias

- **Dónde está el SQL:** en `infra/db/` de cada servicio (adaptadores y migraciones). Ningún archivo del dominio importa `pg`; lo verifican el lint y el test de arquitectura.
- **Consultas siempre parametrizadas:** nunca se concatenan valores. Los tests de seguridad mandan `' OR 1=1 --` en los campos de texto.
- **El "falso" se comporta como el real:** cada adaptador pg tiene un test de contrato que corre la misma suite contra pg y contra el adaptador en memoria.
- **El pool** (`crearPool`) corta a los 5 s si la base no contesta, y registra en el log el error de una conexión inactiva en vez de tirar el proceso.
- **`npm test` no depende de `npm run setup`:** `prepararBaseDeTest` migra la base `*_test` antes de cada suite.
- **Lo que perdemos:** migraciones hacia atrás y conversión automática de filas a objetos.

## Qué nos haría cambiar de decisión

Que la cantidad de tablas y consultas simples crezca al punto de que la conversión manual se vuelva la mayor fuente de errores, o que necesitemos revertir migraciones en producción con frecuencia.
