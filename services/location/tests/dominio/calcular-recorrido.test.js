import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatosInvalidos } from '../../src/dominio/errores.js';
import { AHORA, CENTRO, CHOFER_A, CHOFER_B, desplazar, prepararDominio } from './preparar.js';

const despues = (segundos) => new Date(AHORA.getTime() + segundos * 1000);

async function conducir(dominio, choferId, tramosNorteM) {
  for (const norteM of tramosNorteM) {
    await dominio.registrarUbicacion({ choferId, ...desplazar(CENTRO, { norteM }) });
    dominio.reloj.avanzar(5000);
  }
}

test('calcula la distancia recorrida sumando los puntos del historial', async () => {
  const dominio = prepararDominio();
  await conducir(dominio, CHOFER_A, [0, 1000, 2500]);

  const recorrido = await dominio.calcularRecorrido({ choferId: CHOFER_A, desde: AHORA, hasta: despues(60) });

  assert.equal(recorrido.puntos.length, 3);
  assert.equal(recorrido.distanciaM, 2500);
});

test('solo cuenta los puntos del intervalo pedido, extremos incluidos', async () => {
  const dominio = prepararDominio();
  await conducir(dominio, CHOFER_A, [0, 1000, 2500, 4000]);

  const recorrido = await dominio.calcularRecorrido({ choferId: CHOFER_A, desde: despues(5), hasta: despues(10) });

  assert.equal(recorrido.puntos.length, 2);
  assert.equal(recorrido.distanciaM, 1500);
});

test('solo cuenta los puntos del chofer pedido', async () => {
  const dominio = prepararDominio();
  await conducir(dominio, CHOFER_A, [0, 1000]);
  await conducir(dominio, CHOFER_B, [0, 7000]);

  const recorrido = await dominio.calcularRecorrido({ choferId: CHOFER_A, desde: AHORA, hasta: despues(3600) });

  assert.equal(recorrido.distanciaM, 1000);
});

test('sin puntos en el intervalo la distancia es cero', async () => {
  const dominio = prepararDominio();

  assert.deepEqual(
    await dominio.calcularRecorrido({ choferId: CHOFER_A, desde: AHORA, hasta: despues(60) }),
    { distanciaM: 0, puntos: [] },
  );
});

test('rechaza un intervalo con desde posterior a hasta', async () => {
  const dominio = prepararDominio();

  await assert.rejects(dominio.calcularRecorrido({ choferId: CHOFER_A, desde: despues(10), hasta: AHORA }), DatosInvalidos);
});
