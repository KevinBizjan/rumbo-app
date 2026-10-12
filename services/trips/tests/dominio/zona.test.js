import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distanciaEnMetros } from '../../src/dominio/distancia.js';
import { algunaContiene, contiene } from '../../src/dominio/zona.js';

const CENTRO = { lat: -27.4512, lng: -58.9867 };
const AL_NORTE = { lat: -27.4412, lng: -58.9867 };
const LEJOS = { lat: -26.0, lng: -58.9867 };

function zona(cambios = {}) {
  return { id: 'z1', nombre: 'Resistencia', centro: CENTRO, radioM: 15000, activa: true, ...cambios };
}

test('un grado de latitud en el ecuador mide unos 111,2 km', () => {
  const metros = distanciaEnMetros({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });

  assert.ok(Math.abs(metros - 111195) < 1, String(metros));
});

test('la distancia de un punto a sí mismo es cero y es simétrica', () => {
  assert.equal(distanciaEnMetros(CENTRO, CENTRO), 0);
  assert.equal(distanciaEnMetros(CENTRO, AL_NORTE), distanciaEnMetros(AL_NORTE, CENTRO));
});

test('un punto dentro del radio está contenido', () => {
  assert.equal(contiene(zona(), AL_NORTE), true);
});

test('un punto exactamente en el borde está contenido y uno apenas más allá no', () => {
  const borde = distanciaEnMetros(CENTRO, AL_NORTE);

  assert.equal(contiene(zona({ radioM: borde }), AL_NORTE), true);
  assert.equal(contiene(zona({ radioM: borde - 0.001 }), AL_NORTE), false);
});

test('un punto fuera del radio no está contenido', () => {
  assert.equal(contiene(zona(), LEJOS), false);
});

test('una zona inactiva no cuenta aunque el punto esté dentro', () => {
  assert.equal(algunaContiene([zona({ activa: false })], AL_NORTE), false);
});

test('alcanza con una zona activa que contenga el punto', () => {
  const zonas = [zona({ id: 'a', centro: LEJOS }), zona({ id: 'b' })];

  assert.equal(algunaContiene(zonas, AL_NORTE), true);
  assert.equal(algunaContiene([], AL_NORTE), false);
});
