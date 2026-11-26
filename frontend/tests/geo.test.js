import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { acercar, dentroDeZona, distanciaAlMasCercano, distanciaEnMetros } from '../src/lib/geo.js';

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

describe('acercar', () => {
  it('con fracción 0 se queda y con 1 llega', () => {
    const destino = { lat: CENTRO.lat + 0.01, lng: CENTRO.lng + 0.02 };
    assert.deepEqual(acercar(CENTRO, destino, 0), CENTRO);
    assert.deepEqual(acercar(CENTRO, destino, 1), destino);
  });

  it('cada paso recorta una fracción de lo que falta, sin pasarse', () => {
    const destino = { lat: CENTRO.lat + 0.01, lng: CENTRO.lng };
    let posicion = CENTRO;
    let faltaAntes = distanciaEnMetros(posicion, destino);
    for (let paso = 0; paso < 10; paso++) {
      posicion = acercar(posicion, destino, 0.15);
      const falta = distanciaEnMetros(posicion, destino);
      assert.ok(falta < faltaAntes && falta > 0);
      faltaAntes = falta;
    }
  });
});

describe('distanciaAlMasCercano', () => {
  it('sin puntos no hay un más cercano', () => {
    assert.equal(distanciaAlMasCercano(CENTRO, []), null);
  });

  it('devuelve la distancia al punto más cercano, en metros enteros', () => {
    const cerca = { lat: CENTRO.lat + 0.001, lng: CENTRO.lng };
    const lejos = { lat: CENTRO.lat + 0.01, lng: CENTRO.lng };

    const distancia = distanciaAlMasCercano(CENTRO, [lejos, cerca]);

    assert.equal(distancia, Math.round(distanciaEnMetros(CENTRO, cerca)));
    assert.ok(Number.isInteger(distancia));
    assert.ok(distancia > 100 && distancia < 120);
  });

  it('un chofer en el mismo punto está a 0 m', () => {
    assert.equal(distanciaAlMasCercano(CENTRO, [{ ...CENTRO }]), 0);
  });
});
