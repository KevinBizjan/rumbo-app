import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { acercarVista, ajustarVista, crearVista, desplazarVista } from '../src/lib/proyeccion.js';

const CENTRO = { lat: -27.4512, lng: -58.9867 };
const MARGEN = { arriba: 60, abajo: 60, izquierda: 60, derecha: 60 };
const norte = (metros) => ({ lat: CENTRO.lat + metros / 111320, lng: CENTRO.lng });
const este = (metros) => ({ lat: CENTRO.lat, lng: CENTRO.lng + metros / (111320 * Math.cos((CENTRO.lat * Math.PI) / 180)) });
const vistaBase = () => crearVista({ centro: CENTRO, metrosPorPixel: 10, ancho: 800, alto: 600 });

describe('crearVista', () => {
  it('el centro de la vista cae en el centro de la pantalla', () => {
    const { x, y } = vistaBase().aPantalla(CENTRO);
    assert.ok(Math.abs(x - 400) < 1e-9 && Math.abs(y - 300) < 1e-9);
  });

  it('el norte queda arriba y el este a la derecha', () => {
    const vista = vistaBase();
    assert.ok(vista.aPantalla(norte(1000)).y < 300);
    assert.ok(vista.aPantalla(este(1000)).x > 400);
  });

  it('1000 metros son 100 píxeles con 10 metros por píxel', () => {
    const vista = vistaBase();
    assert.ok(Math.abs(vista.aPantalla(este(1000)).x - 500) < 0.01);
    assert.equal(vista.metrosAPantalla(1000), 100);
  });

  it('aGeo deshace aPantalla', () => {
    const vista = vistaBase();
    const punto = { lat: CENTRO.lat + 0.01, lng: CENTRO.lng - 0.02 };
    const vuelta = vista.aGeo(vista.aPantalla(punto));
    assert.ok(Math.abs(vuelta.lat - punto.lat) < 1e-9 && Math.abs(vuelta.lng - punto.lng) < 1e-9);
  });
});

describe('ajustarVista', () => {
  it('sin puntos no hay vista', () => {
    assert.equal(ajustarVista([], { ancho: 800, alto: 600, margen: MARGEN }), null);
  });

  it('todos los puntos quedan dentro del área libre', () => {
    const puntos = [CENTRO, norte(5000), este(-3000), este(4000)];
    const ajuste = ajustarVista(puntos, { ancho: 800, alto: 600, margen: MARGEN });
    const vista = crearVista({ ...ajuste, ancho: 800, alto: 600 });
    for (const punto of puntos) {
      const { x, y } = vista.aPantalla(punto);
      assert.ok(x >= 59.9 && x <= 740.1, `x ${x}`);
      assert.ok(y >= 59.9 && y <= 540.1, `y ${y}`);
    }
  });

  it('respeta una reserva grande a la izquierda, como el panel de escritorio', () => {
    const margen = { arriba: 60, abajo: 60, izquierda: 500, derecha: 60 };
    const puntos = [CENTRO, este(3000), norte(1500)];
    const ajuste = ajustarVista(puntos, { ancho: 1200, alto: 700, margen });
    const vista = crearVista({ ...ajuste, ancho: 1200, alto: 700 });
    for (const punto of puntos) assert.ok(vista.aPantalla(punto).x >= 499.9);
  });

  it('respeta una reserva abajo, como el panel de móvil', () => {
    const margen = { arriba: 90, abajo: 420, izquierda: 40, derecha: 40 };
    const puntos = [CENTRO, norte(2000), este(1500)];
    const ajuste = ajustarVista(puntos, { ancho: 400, alto: 800, margen });
    const vista = crearVista({ ...ajuste, ancho: 400, alto: 800 });
    for (const punto of puntos) assert.ok(vista.aPantalla(punto).y <= 380.1);
  });

  it('un solo punto cae en el centro del área libre y no se acerca de más', () => {
    const ajuste = ajustarVista([CENTRO], { ancho: 800, alto: 600, margen: MARGEN });
    const { x, y } = crearVista({ ...ajuste, ancho: 800, alto: 600 }).aPantalla(CENTRO);
    assert.ok(Math.abs(x - 400) < 0.01 && Math.abs(y - 300) < 0.01);
    assert.ok(ajuste.metrosPorPixel >= 2);
  });
});

describe('desplazarVista', () => {
  it('arrastrar el mapa a la derecha mueve el contenido a la derecha', () => {
    const vista = vistaBase();
    const antes = vista.aPantalla(CENTRO);
    const movida = crearVista({ ...desplazarVista(vista, 100, 40), ancho: 800, alto: 600 });
    const despues = movida.aPantalla(CENTRO);
    assert.ok(Math.abs(despues.x - antes.x - 100) < 0.05);
    assert.ok(Math.abs(despues.y - antes.y - 40) < 0.05);
  });
});

describe('acercarVista', () => {
  it('el punto bajo el cursor no se mueve al hacer zoom', () => {
    const vista = vistaBase();
    const ancla = { x: 600, y: 200 };
    const geo = vista.aGeo(ancla);
    const acercada = crearVista({ ...acercarVista(vista, 2, ancla), ancho: 800, alto: 600 });
    const donde = acercada.aPantalla(geo);
    assert.ok(Math.abs(donde.x - ancla.x) < 0.05 && Math.abs(donde.y - ancla.y) < 0.05);
    assert.equal(acercada.metrosPorPixel, 5);
  });

  it('la escala tiene un mínimo y un máximo', () => {
    const vista = vistaBase();
    assert.equal(acercarVista(vista, 1000, { x: 400, y: 300 }).metrosPorPixel, 1);
    assert.equal(acercarVista(vista, 0.0001, { x: 400, y: 300 }).metrosPorPixel, 400);
  });
});
