import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CENTRO, desplazar } from '../src/lib/lugares.js';
import { proyectar } from '../src/lib/proyeccion.js';

const MARGEN = { arriba: 50, abajo: 50, izquierda: 50, derecha: 50 };

describe('proyectar', () => {
  it('sin puntos no hay proyección', () => {
    assert.equal(proyectar([], { ancho: 800, alto: 600, margen: MARGEN }), null);
  });

  it('el norte queda arriba y el este a la derecha', () => {
    const norteEste = desplazar(CENTRO, { nortM: 1000, esteM: 1000 });
    const proyeccion = proyectar([CENTRO, norteEste], { ancho: 800, alto: 600, margen: MARGEN });
    const centro = proyeccion.aPantalla(CENTRO);
    const punto = proyeccion.aPantalla(norteEste);
    assert.ok(punto.x > centro.x);
    assert.ok(punto.y < centro.y);
  });

  it('todos los puntos quedan dentro del área libre', () => {
    const puntos = [CENTRO, desplazar(CENTRO, { nortM: 5000, esteM: -3000 }), desplazar(CENTRO, { nortM: -2000, esteM: 4000 })];
    const proyeccion = proyectar(puntos, { ancho: 800, alto: 600, margen: MARGEN });
    for (const punto of puntos) {
      const { x, y } = proyeccion.aPantalla(punto);
      assert.ok(x >= 49.9 && x <= 750.1, `x ${x}`);
      assert.ok(y >= 49.9 && y <= 550.1, `y ${y}`);
    }
  });

  it('respeta una reserva grande a la izquierda (el panel de escritorio)', () => {
    const puntos = [CENTRO, desplazar(CENTRO, { nortM: 1000, esteM: 3000 })];
    const margen = { arriba: 50, abajo: 50, izquierda: 500, derecha: 50 };
    const proyeccion = proyectar(puntos, { ancho: 1200, alto: 700, margen });
    for (const punto of puntos) assert.ok(proyeccion.aPantalla(punto).x >= 499.9);
  });

  it('un solo punto cae en el centro del área libre', () => {
    const proyeccion = proyectar([CENTRO], { ancho: 800, alto: 600, margen: MARGEN });
    const { x, y } = proyeccion.aPantalla(CENTRO);
    assert.ok(Math.abs(x - 400) < 0.01 && Math.abs(y - 300) < 0.01);
  });

  it('metrosAPantalla escala en proporción a la distancia', () => {
    const proyeccion = proyectar([CENTRO, desplazar(CENTRO, { nortM: 1000, esteM: 0 })], { ancho: 800, alto: 600, margen: MARGEN });
    assert.ok(Math.abs(proyeccion.metrosAPantalla(2000) - 2 * proyeccion.metrosAPantalla(1000)) < 1e-9);
  });
});
