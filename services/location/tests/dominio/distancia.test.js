import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compararPorDistancia, distanciaEnMetros } from '../../src/dominio/distancia.js';

function assertCerca(real, esperado, toleranciaM) {
  assert.ok(Math.abs(real - esperado) <= toleranciaM, `${real} no está a ${toleranciaM} m de ${esperado}`);
}

test('un grado de latitud mide 111195 m, en cualquier punto', () => {
  assertCerca(distanciaEnMetros({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111_194.93, 1);
  assertCerca(distanciaEnMetros({ lat: -27.4, lng: -58.9 }, { lat: -26.4, lng: -58.9 }), 111_194.93, 1);
});

test('un grado de longitud mide 111195 m en el ecuador y la mitad a 60 grados de latitud', () => {
  assertCerca(distanciaEnMetros({ lat: 0, lng: 10 }, { lat: 0, lng: 11 }), 111_194.93, 1);
  assertCerca(distanciaEnMetros({ lat: 60, lng: 10 }, { lat: 60, lng: 11 }), 55_597, 5);
});

test('dos puntos antipodales están a media circunferencia', () => {
  assertCerca(distanciaEnMetros({ lat: 0, lng: 0 }, { lat: 0, lng: 180 }), 20_015_086.8, 1);
});

test('la distancia es simétrica y entre un punto y sí mismo es cero', () => {
  const a = { lat: -27.4512, lng: -58.9867 };
  const b = { lat: -27.4692, lng: -58.8306 };

  assert.equal(distanciaEnMetros(a, a), 0);
  assert.equal(distanciaEnMetros(a, b), distanciaEnMetros(b, a));
});

test('Resistencia y Corrientes están a unos 15 km', () => {
  const resistencia = { lat: -27.4512, lng: -58.9867 };
  const corrientes = { lat: -27.4692, lng: -58.8306 };

  assertCerca(distanciaEnMetros(resistencia, corrientes), 15_400, 200);
});

test('los candidatos se ordenan por distancia y a igual distancia por id', () => {
  const candidatos = [
    { choferId: 'c', distanciaM: 300 },
    { choferId: 'b', distanciaM: 100 },
    { choferId: 'a', distanciaM: 300 },
  ];

  assert.deepEqual(candidatos.sort(compararPorDistancia).map((candidato) => candidato.choferId), ['b', 'a', 'c']);
});
