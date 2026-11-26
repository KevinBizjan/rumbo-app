import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distanciaEnMetros } from '../../src/dominio/distancia.js';
import { distanciaDelRecorrido } from '../../src/dominio/recorrido.js';

const A = { lat: -27.45, lng: -58.98 };
const B = { lat: -27.46, lng: -58.98 };
const C = { lat: -27.46, lng: -58.97 };

test('sin puntos o con uno solo no hay distancia recorrida', () => {
  assert.equal(distanciaDelRecorrido([]), 0);
  assert.equal(distanciaDelRecorrido([A]), 0);
});

test('suma la distancia entre puntos consecutivos', () => {
  const esperado = distanciaEnMetros(A, B) + distanciaEnMetros(B, C);

  assert.equal(distanciaDelRecorrido([A, B, C]), esperado);
});

test('recorrer ida y vuelta suma los dos tramos', () => {
  assert.equal(distanciaDelRecorrido([A, B, A]), 2 * distanciaEnMetros(A, B));
});
