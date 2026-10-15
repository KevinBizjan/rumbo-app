import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatosInvalidos } from '../../src/dominio/errores.js';
import { crearUbicacion, estaVigente } from '../../src/dominio/ubicacion.js';

test('acepta los valores del borde del rango', () => {
  assert.deepEqual(crearUbicacion({ lat: 90, lng: 180 }), { lat: 90, lng: 180 });
  assert.deepEqual(crearUbicacion({ lat: -90, lng: -180 }), { lat: -90, lng: -180 });
});

test('rechaza una latitud o longitud fuera de rango', () => {
  for (const ubicacion of [{ lat: 90.0001, lng: 0 }, { lat: -91, lng: 0 }, { lat: 0, lng: 180.0001 }, { lat: 0, lng: -181 }]) {
    assert.throws(() => crearUbicacion(ubicacion), DatosInvalidos);
  }
});

test('rechaza lo que no es un número finito', () => {
  for (const lat of [NaN, Infinity, '1', null, undefined]) {
    assert.throws(() => crearUbicacion({ lat, lng: 0 }), DatosInvalidos, String(lat));
  }
  assert.throws(() => crearUbicacion({ lat: 0, lng: '1' }), DatosInvalidos);
});

test('una posición está vigente hasta el TTL inclusive', () => {
  const ahora = new Date('2026-10-15T12:00:15.000Z');

  assert.equal(estaVigente(new Date('2026-10-15T12:00:00.000Z'), ahora, 15), true);
  assert.equal(estaVigente(new Date('2026-10-15T11:59:59.999Z'), ahora, 15), false);
});
