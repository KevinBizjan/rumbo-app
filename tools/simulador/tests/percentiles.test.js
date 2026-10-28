import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentil, resumir } from '../src/percentiles.js';

test('el percentil por rango más cercano devuelve una muestra real, nunca un valor interpolado', () => {
  const muestras = Array.from({ length: 100 }, (_, i) => i + 1);

  assert.equal(percentil(muestras, 50), 50);
  assert.equal(percentil(muestras, 95), 95);
  assert.equal(percentil(muestras, 99), 99);
  assert.equal(percentil(muestras, 100), 100);
});

test('con pocas muestras el p99 es el máximo y el p50 la del medio', () => {
  assert.equal(percentil([10, 20, 30], 99), 30);
  assert.equal(percentil([10, 20, 30], 50), 20);
  assert.equal(percentil([7], 95), 7);
});

test('sin muestras no hay percentil', () => {
  assert.equal(percentil([], 50), null);
  assert.deepEqual(resumir([]), { cantidad: 0, p50: null, p95: null, p99: null, max: null });
});

test('resumir ordena las muestras, no modifica la lista original y redondea a dos decimales', () => {
  const muestras = [3.14159, 1, 2];

  assert.deepEqual(resumir(muestras), { cantidad: 3, p50: 2, p95: 3.14, p99: 3.14, max: 3.14 });
  assert.deepEqual(muestras, [3.14159, 1, 2]);
});
