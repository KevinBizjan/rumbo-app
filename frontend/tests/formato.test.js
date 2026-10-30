import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cortarId, distancia, duracion, ETIQUETA_ESTADO, precio } from '../src/lib/formato.js';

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
