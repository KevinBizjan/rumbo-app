import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { rutasDeLaApp, rutasDocumentadas } from '@rumbo/shared/verificaciones-http.js';
import { levantarIdentity } from '../ayudas.js';

let servicio;

before(async () => {
  servicio = await levantarIdentity();
});

after(() => servicio.cerrar());

test('las rutas de docs/api.md son exactamente las que expone identity', async () => {
  const documentacion = await readFile(new URL('../../../../docs/api.md', import.meta.url), 'utf8');
  const documentadas = rutasDocumentadas(documentacion, [2, 3]);

  assert.deepEqual(documentadas.sort(), rutasDeLaApp(servicio.app.router.stack).sort());
});
