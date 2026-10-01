# ADR 0001 — Usamos módulos ESM en todo el proyecto

- **Estado:** propuesto
- **Fecha:** 2026-10-01
- **Participaron:** _(a completar por el equipo)_

## Contexto

La cátedra exige elegir CommonJS o ESM, justificarlo y no mezclarlos. El proyecto corre en Node.js 22, con un monorepo de workspaces (`packages/shared`, tres servicios y herramientas) y una regla de arquitectura que se verifica leyendo los imports del dominio. Las dependencias que usamos (`express`, `pg`, `zod`, `jose`, `argon2`, `helmet`, `cors`, `express-rate-limit`) se pueden importar desde ESM: las que publican CommonJS (`pg`, `express`) funcionan con `import x from`.

## Opciones consideradas

### Opción A — ESM en todo el proyecto
- Ventajas:
  - Es el estándar del lenguaje y de Node 22.
  - Permite `await` de nivel superior, que usamos en `servidor.js` y en `scripts/migrar.js` para arrancar sin envolver todo en una función.
  - `import.meta.dirname` ubica las carpetas de migraciones sin depender del directorio de trabajo.
  - Los imports son estáticos y se analizan sin ejecutar el código. ESLint (`no-restricted-imports`) y `buscarImportsProhibidos` se apoyan en eso para verificar que el dominio no importe infraestructura.
  - `exports` en `packages/shared/package.json` define exactamente qué se puede importar (`@rumbo/shared/logger.js`).
- Desventajas:
  - Los imports relativos necesitan la extensión `.js`.
  - No existen `__dirname` ni `require`.
  - Reemplazar un módulo en un test (mock de módulos) es más difícil que con la caché de `require`. Lo evitamos con inyección de dependencias por parámetro.
  - Las librerías CommonJS se importan por su `default`, por ejemplo `import pg from 'pg'`.

### Opción B — CommonJS en todo el proyecto
- Ventajas:
  - Todas las librerías lo soportan sin matices.
  - Mockear con la caché de `require` es directo.
  - Gran parte del material de referencia de Express está escrito así.
- Desventajas:
  - No tiene `await` de nivel superior.
  - Un `require` puede estar en cualquier línea y armarse en tiempo de ejecución, así que la verificación de imports del dominio es menos confiable.
  - Es el formato heredado: lo nuevo del ecosistema sale primero en ESM.

### Opción C — Mezclar (ESM con algunos archivos `.cjs`)
- Ventajas: permitiría usar alguna librería solo CommonJS sin adaptaciones.
- Desventajas:
  - La cátedra pide no mezclar salvo justificación, y no tenemos una librería que lo exija.
  - Suma dos formas de importar que hay que explicar en la defensa.

## Decisión

ESM en todo el repositorio: `"type": "module"` en el `package.json` raíz **y en el de cada workspace**, porque Node decide el formato de un archivo por el `package.json` más cercano.

## Consecuencias

- Cada workspace declara `"type": "module"`. Si un paquete nuevo lo olvida, sus archivos se cargan como CommonJS y falla el primer `import`.
- Los imports llevan siempre `.js`, también entre archivos del dominio.
- Las rutas de archivos se arman con `import.meta.dirname` (Node 20.11 o superior; usamos 22).
- Los tests no reemplazan módulos: cada caso de uso recibe sus puertos por parámetro, que es además lo que pide la arquitectura hexagonal.

## Qué nos haría cambiar de decisión

Que una dependencia indispensable solo funcione con `require` y sin interoperabilidad desde ESM, o que una herramienta de medición o de test obligatoria no soporte ESM.
