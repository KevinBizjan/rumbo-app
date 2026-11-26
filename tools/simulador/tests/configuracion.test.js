import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leerArgumentos } from '../src/config.js';

test('sin argumentos usa los valores del enunciado: 500 choferes, 2 s, 180 s y 20 viajes por minuto', () => {
  assert.deepEqual(leerArgumentos([]), { choferes: 500, intervaloMs: 2000, duracionS: 180, viajesPorMin: 20 });
});

test('cada argumento reemplaza su valor', () => {
  const argumentos = ['--choferes', '2000', '--intervalo-ms', '1000', '--duracion-s', '60', '--viajes-por-min', '5'];

  assert.deepEqual(leerArgumentos(argumentos), { choferes: 2000, intervaloMs: 1000, duracionS: 60, viajesPorMin: 5 });
});

test('un valor que no es entero positivo o un argumento desconocido se rechaza con el nombre del argumento', () => {
  assert.throws(() => leerArgumentos(['--choferes', '0']), /--choferes/);
  assert.throws(() => leerArgumentos(['--duracion-s', '1.5']), /--duracion-s/);
  assert.throws(() => leerArgumentos(['--viajes-por-min', 'muchos']), /--viajes-por-min/);
  assert.throws(() => leerArgumentos(['--bloqueo', 'off']));
});
