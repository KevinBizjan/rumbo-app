import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dentroDeZona, distanciaEnMetros } from '../src/lib/geo.js';

const CENTRO = { lat: -27.4512, lng: -58.9867 };
const ZONA = { centro: CENTRO, radioM: 15000 };

describe('distanciaEnMetros', () => {
  it('la distancia de un punto a sí mismo es cero', () => {
    assert.equal(distanciaEnMetros(CENTRO, CENTRO), 0);
  });

  it('un grado de latitud son unos 111 km', () => {
    const distancia = distanciaEnMetros(CENTRO, { lat: CENTRO.lat + 1, lng: CENTRO.lng });
    assert.ok(Math.abs(distancia - 111_195) < 300, `${distancia}`);
  });

  it('es simétrica', () => {
    const otro = { lat: -27.5, lng: -58.9 };
    assert.equal(distanciaEnMetros(CENTRO, otro), distanciaEnMetros(otro, CENTRO));
  });
});

describe('dentroDeZona', () => {
  it('el centro y un punto a 10 km están dentro', () => {
    assert.equal(dentroDeZona([ZONA], CENTRO), true);
    assert.equal(dentroDeZona([ZONA], { lat: CENTRO.lat + 0.09, lng: CENTRO.lng }), true);
  });

  it('un punto a 30 km está fuera', () => {
    assert.equal(dentroDeZona([ZONA], { lat: CENTRO.lat + 0.27, lng: CENTRO.lng }), false);
  });

  it('con varias zonas basta con estar en una', () => {
    const otra = { centro: { lat: CENTRO.lat + 0.27, lng: CENTRO.lng }, radioM: 2000 };
    assert.equal(dentroDeZona([ZONA, otra], otra.centro), true);
  });

  it('sin zonas no hay lugar donde pedir', () => {
    assert.equal(dentroDeZona([], CENTRO), false);
  });
});
