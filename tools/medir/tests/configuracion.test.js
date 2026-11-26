import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESCENARIOS, leerArgumentos } from '../src/config.js';

test('el escenario es obligatorio y el resto toma los valores del protocolo: 3 corridas, 60 s y 500 choferes', () => {
  assert.deepEqual(leerArgumentos(['--escenario', 'ingenuo']), {
    escenario: 'ingenuo', corridas: 3, duracionS: 60, choferes: 500, salida: undefined,
  });
  assert.throws(() => leerArgumentos([]), /--escenario/);
});

test('cada escenario elige el modo de location: la línea de base y la ingenua usan ingenuo', () => {
  assert.deepEqual(ESCENARIOS, { base: 'ingenuo', ingenuo: 'ingenuo', optimizado: 'optimizado' });
});

test('una corrida de menos de 30 s, un escenario desconocido o un argumento extra se rechazan', () => {
  assert.throws(() => leerArgumentos(['--escenario', 'ingenuo', '--duracion-s', '29']), /--duracion-s/);
  assert.throws(() => leerArgumentos(['--escenario', 'rapido']), /--escenario/);
  assert.throws(() => leerArgumentos(['--escenario', 'ingenuo', '--bloqueo', 'off']));
  assert.equal(leerArgumentos(['--escenario', 'optimizado', '--duracion-s', '30']).duracionS, 30);
});
