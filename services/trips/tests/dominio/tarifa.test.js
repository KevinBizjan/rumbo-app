import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcularTarifa, validarDistanciaMaxima } from '../../src/dominio/tarifa.js';

const TARIFA = { baseCent: 150000, porKmCent: 90000, porMinCent: 15000, minimaCent: 200000, distanciaMaxM: 50000 };
const SIN_BASE = { baseCent: 0, porKmCent: 1, porMinCent: 1, minimaCent: 0, distanciaMaxM: 50000 };

test('suma la base, el componente por kilómetro y el componente por minuto', () => {
  const precio = calcularTarifa(TARIFA, { distanciaM: 2000, duracionS: 300 });

  assert.equal(precio, 150000 + 180000 + 75000);
});

test('distancia cero y duración cero dan la mínima', () => {
  assert.equal(calcularTarifa(TARIFA, { distanciaM: 0, duracionS: 0 }), TARIFA.minimaCent);
});

test('un viaje corto cuyo total no llega a la mínima cobra la mínima', () => {
  const precio = calcularTarifa(TARIFA, { distanciaM: 100, duracionS: 12 });

  assert.equal(precio, TARIFA.minimaCent);
});

test('el componente por kilómetro redondea con Math.round: 0,5 sube y 0,499 baja', () => {
  assert.equal(calcularTarifa(SIN_BASE, { distanciaM: 500, duracionS: 0 }), 1);
  assert.equal(calcularTarifa(SIN_BASE, { distanciaM: 499, duracionS: 0 }), 0);
});

test('el componente por minuto redondea con Math.round: 0,5 sube y 0,483 baja', () => {
  assert.equal(calcularTarifa(SIN_BASE, { distanciaM: 0, duracionS: 30 }), 1);
  assert.equal(calcularTarifa(SIN_BASE, { distanciaM: 0, duracionS: 29 }), 0);
});

test('redondea cada componente por separado y no la suma', () => {
  const precio = calcularTarifa(SIN_BASE, { distanciaM: 400, duracionS: 24 });

  assert.equal(precio, 0);
});

test('el resultado es siempre un entero aunque la distancia real tenga decimales', () => {
  const precio = calcularTarifa(TARIFA, { distanciaM: 1234.567, duracionS: 321 });

  assert.ok(Number.isInteger(precio));
});

test('rechaza una distancia o una duración negativas o que no son números', () => {
  for (const entrada of [{ distanciaM: -1, duracionS: 0 }, { distanciaM: 0, duracionS: Number.NaN }, { distanciaM: undefined, duracionS: 0 }]) {
    assert.throws(() => calcularTarifa(TARIFA, entrada), { codigo: 'VALIDACION_FALLIDA' });
  }
});

test('la distancia igual al máximo se acepta y un metro más se rechaza', () => {
  assert.doesNotThrow(() => validarDistanciaMaxima(TARIFA, 50000));
  assert.throws(() => validarDistanciaMaxima(TARIFA, 50001), { codigo: 'VIAJE_EXCEDE_MAXIMO' });
});
