import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CENTRO_RESISTENCIA, desplazar, puntoAleatorio } from '../src/geografia.js';

const RADIO_TIERRA_M = 6_371_000;

function distanciaM(a, b) {
  const radianes = (grados) => (grados * Math.PI) / 180;
  const h = Math.sin(radianes(b.lat - a.lat) / 2) ** 2
    + Math.cos(radianes(a.lat)) * Math.cos(radianes(b.lat)) * Math.sin(radianes(b.lng - a.lng) / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.sqrt(h));
}

test('desplazar mueve el punto la distancia pedida', () => {
  assert.ok(Math.abs(distanciaM(CENTRO_RESISTENCIA, desplazar(CENTRO_RESISTENCIA, { norteM: 1500, esteM: 0 })) - 1500) < 15);
  assert.ok(Math.abs(distanciaM(CENTRO_RESISTENCIA, desplazar(CENTRO_RESISTENCIA, { norteM: 0, esteM: 2000 })) - 2000) < 20);
});

test('los puntos al azar quedan dentro del radio, incluso con los extremos del generador', () => {
  for (const [primero, segundo] of [[0, 0], [0.999999, 0.25], [0.5, 0.75], [1, 1]]) {
    const valores = [primero, segundo];
    const punto = puntoAleatorio(CENTRO_RESISTENCIA, 5000, () => valores.shift());

    assert.ok(distanciaM(CENTRO_RESISTENCIA, punto) <= 5001, `${primero}, ${segundo}`);
  }
});

test('con un generador real los puntos cubren el radio y ninguno lo supera', () => {
  const distancias = Array.from({ length: 2000 }, () => distanciaM(CENTRO_RESISTENCIA, puntoAleatorio(CENTRO_RESISTENCIA, 5000)));

  assert.ok(Math.max(...distancias) <= 5001);
  assert.ok(Math.max(...distancias) > 4500);
});
