import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { buscarImportsProhibidos } from '../src/arquitectura.js';

const DOMINIO_DE_PRUEBA = path.join(import.meta.dirname, 'fixtures', 'dominio');

test('encuentra cada import que sale del dominio y deja pasar los relativos internos y node:crypto', async () => {
  const prohibidos = await buscarImportsProhibidos(DOMINIO_DE_PRUEBA);

  assert.deepEqual(prohibidos, [
    { archivo: 'casos-de-uso/con-prohibidos.js', importa: 'express' },
    { archivo: 'casos-de-uso/con-prohibidos.js', importa: 'node:fs' },
    { archivo: 'casos-de-uso/con-prohibidos.js', importa: '../../infra/db/conexion.js' },
    { archivo: 'casos-de-uso/con-prohibidos.js', importa: '../../dominio-falso/reglas.js' },
    { archivo: 'casos-de-uso/con-prohibidos.js', importa: "import('pg')" },
  ]);
});

test('una carpeta de dominio inexistente es un error y no un dominio limpio', async () => {
  await assert.rejects(buscarImportsProhibidos(path.join(DOMINIO_DE_PRUEBA, 'no-existe')), { code: 'ENOENT' });
});
