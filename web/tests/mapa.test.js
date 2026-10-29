import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { proyectar } from '../js/mapa.js';
import { acercar, CENTRO, desplazar } from '../js/puntos.js';

describe('proyectar', () => {
  it('no hay proyeccion sin puntos', () => {
    assert.equal(proyectar([]), null);
  });

  it('el norte queda arriba y el este a la derecha', () => {
    const proyeccion = proyectar([CENTRO, desplazar(CENTRO, { nortM: 1000, esteM: 1000 })]);
    const centro = proyeccion.aPantalla(CENTRO);
    const noreste = proyeccion.aPantalla(desplazar(CENTRO, { nortM: 1000, esteM: 1000 }));
    assert.ok(noreste.y < centro.y);
    assert.ok(noreste.x > centro.x);
  });

  it('todos los puntos y el borde de la zona entran en el dibujo', () => {
    const puntos = [CENTRO, desplazar(CENTRO, { nortM: 5000, esteM: -3000 })];
    const zona = { centro: CENTRO, radioM: 15000 };
    const proyeccion = proyectar(puntos, [zona]);
    for (const punto of puntos) {
      const { x, y } = proyeccion.aPantalla(punto);
      assert.ok(x >= 0 && x <= 420 && y >= 0 && y <= 300);
    }
    assert.ok(proyeccion.radioAPantalla(zona.radioM) <= 150);
  });

  it('un solo punto no divide por cero', () => {
    const { x, y } = proyectar([CENTRO]).aPantalla(CENTRO);
    assert.equal(x, 210);
    assert.equal(y, 150);
  });
});

describe('puntos', () => {
  it('mil metros al norte son unos 0,009 grados de latitud', () => {
    const norte = desplazar(CENTRO, { nortM: 1000, esteM: 0 });
    assert.ok(Math.abs(norte.lat - CENTRO.lat - 0.00898) < 0.0001);
    assert.equal(norte.lng, CENTRO.lng);
  });

  it('acercar a la mitad da el punto medio', () => {
    const medio = acercar({ lat: 0, lng: 0 }, { lat: 2, lng: 4 }, 0.5);
    assert.deepEqual(medio, { lat: 1, lng: 2 });
  });
});
