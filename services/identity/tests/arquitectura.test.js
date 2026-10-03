import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { buscarImportsProhibidos } from '@rumbo/shared/arquitectura.js';

test('el dominio de identity solo importa archivos de dominio/ y node:crypto', async () => {
  const dominio = path.join(import.meta.dirname, '..', 'src', 'dominio');

  assert.deepEqual(await buscarImportsProhibidos(dominio), []);
});
