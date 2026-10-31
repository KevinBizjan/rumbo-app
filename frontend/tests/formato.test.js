import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cortarId, distancia, duracion, ETIQUETA_ESTADO, hace, precio, segundosHasta } from '../src/lib/formato.js';

describe('formato', () => {
  it('precio muestra pesos y centavos enteros', () => {
    assert.equal(precio(501180), '$ 5.011,80');
    assert.equal(precio(200005), '$ 2.000,05');
  });

  it('distancia usa metros por debajo del kilómetro', () => {
    assert.equal(distancia(850), '850 m');
    assert.equal(distancia(2927), '2,9 km');
  });

  it('duracion separa minutos y segundos', () => {
    assert.equal(duracion(45), '45 s');
    assert.equal(duracion(351), '5 min 51 s');
  });

  it('cortarId deja los primeros 8 caracteres', () => {
    assert.equal(cortarId('0f3a9c21-aaaa-bbbb-cccc-1234567890ab'), '0f3a9c21');
  });

  it('todos los estados del modelo tienen etiqueta', () => {
    assert.equal(Object.keys(ETIQUETA_ESTADO).length, 10);
  });
});

describe('tiempos', () => {
  const AHORA = Date.parse('2026-10-30T12:00:00.000Z');

  it('segundosHasta cuenta hacia arriba y nunca baja de cero', () => {
    assert.equal(segundosHasta('2026-10-30T12:00:12.300Z', AHORA), 13);
    assert.equal(segundosHasta('2026-10-30T11:59:00.000Z', AHORA), 0);
  });

  it('hace elige la unidad según cuánto pasó', () => {
    assert.equal(hace('2026-10-30T11:59:30.000Z', AHORA), 'hace 30 s');
    assert.equal(hace('2026-10-30T11:50:00.000Z', AHORA), 'hace 10 min');
    assert.equal(hace('2026-10-30T09:00:00.000Z', AHORA), 'hace 3 h');
    assert.equal(hace('2026-10-27T12:00:00.000Z', AHORA), 'hace 3 d');
    assert.equal(hace('2026-10-30T12:05:00.000Z', AHORA), 'en el futuro');
  });
});
