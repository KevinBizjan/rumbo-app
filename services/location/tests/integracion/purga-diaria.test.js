import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { crearLogger } from '@rumbo/shared/logger.js';
import { crearPurgaDiaria } from '../../src/infra/purga-diaria.js';

const UN_DIA_MS = 86_400_000;

afterEach(() => {
  mock.timers.reset();
});

function armar({ purgar }) {
  const lineas = [];
  const logger = crearLogger({ nivel: 'debug', escribir: (linea) => lineas.push(JSON.parse(linea)) });
  return { purga: crearPurgaDiaria({ purgar, logger }), lineas };
}

const dejarCorrer = () => new Promise((resolve) => setImmediate(resolve));

test('purga una vez por día desde que arranca y deja de hacerlo al detenerse', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  let corridas = 0;
  const { purga, lineas } = armar({ purgar: async () => ++corridas });

  purga.iniciar();
  mock.timers.tick(UN_DIA_MS - 1);
  await dejarCorrer();
  assert.equal(corridas, 0);

  mock.timers.tick(1);
  await dejarCorrer();
  assert.equal(corridas, 1);

  mock.timers.tick(UN_DIA_MS);
  await dejarCorrer();
  assert.equal(corridas, 2);
  assert.deepEqual(lineas.map((linea) => linea.eliminados), [1, 2]);

  purga.detener();
  mock.timers.tick(3 * UN_DIA_MS);
  await dejarCorrer();
  assert.equal(corridas, 2);
});

test('si la purga falla lo registra y sigue con el ciclo siguiente', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  let corridas = 0;
  const { purga, lineas } = armar({
    purgar: async () => {
      corridas += 1;
      if (corridas === 1) throw new Error('la base no responde');
      return 4;
    },
  });

  purga.iniciar();
  mock.timers.tick(UN_DIA_MS);
  await dejarCorrer();
  mock.timers.tick(UN_DIA_MS);
  await dejarCorrer();
  purga.detener();

  assert.equal(corridas, 2);
  assert.deepEqual(lineas.map((linea) => linea.nivel), ['error', 'info']);
  assert.equal(lineas[1].eliminados, 4);
});
