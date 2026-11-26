import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcularVentana, seSolapan } from '../../src/dominio/ventana.js';

const HORA = (h, m = 0) => new Date(Date.UTC(2026, 9, 1, h, m));
const ventana = (inicio, fin) => ({ inicio, fin });

test('la ventana abarca el viaje y agrega el margen antes y después', () => {
  const resultado = calcularVentana({ inicio: HORA(12), duracionEstS: 1800, margenMin: 10 });

  assert.deepEqual(resultado, ventana(HORA(11, 50), HORA(12, 40)));
});

test('dos ventanas contiguas no se solapan', () => {
  assert.equal(seSolapan(ventana(HORA(10), HORA(11)), ventana(HORA(11), HORA(12))), false);
});

test('una ventana contenida en otra, una igual y una que cruza el borde se solapan', () => {
  const base = ventana(HORA(10), HORA(12));

  assert.equal(seSolapan(base, ventana(HORA(10, 30), HORA(11))), true);
  assert.equal(seSolapan(base, ventana(HORA(10), HORA(12))), true);
  assert.equal(seSolapan(base, ventana(HORA(11), HORA(13))), true);
});

test('dos ventanas separadas no se solapan y el resultado es simétrico', () => {
  const a = ventana(HORA(8), HORA(9));
  const b = ventana(HORA(10), HORA(11));

  assert.equal(seSolapan(a, b), false);
  assert.equal(seSolapan(b, a), false);
  assert.equal(seSolapan(ventana(HORA(11), HORA(13)), ventana(HORA(10), HORA(12))), true);
});
