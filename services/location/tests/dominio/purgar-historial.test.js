import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CENTRO, CHOFER_A, prepararDominio } from './preparar.js';

const MS_POR_DIA = 86_400_000;
const TODO = { desde: new Date(0), hasta: new Date('2100-01-01T00:00:00.000Z') };

test('elimina los puntos anteriores a la retención y conserva el resto', async () => {
  const dominio = prepararDominio({ retencionDias: 7 });
  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });
  dominio.reloj.avanzar(7 * MS_POR_DIA + 1000);
  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });

  const eliminados = await dominio.purgarHistorial();

  assert.equal(eliminados, 1);
  const restantes = await dominio.ubicaciones.recorrido({ choferId: CHOFER_A, ...TODO });
  assert.deepEqual(restantes.map((punto) => punto.registradoEn), [dominio.reloj.ahora()]);
});

test('un punto que tiene justo siete días se conserva', async () => {
  const dominio = prepararDominio({ retencionDias: 7 });
  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });
  dominio.reloj.avanzar(7 * MS_POR_DIA);

  assert.equal(await dominio.purgarHistorial(), 0);

  dominio.reloj.avanzar(1);
  assert.equal(await dominio.purgarHistorial(), 1);
});

test('sin nada que purgar devuelve cero', async () => {
  assert.equal(await prepararDominio().purgarHistorial(), 0);
});
