import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { distancia, duracion, hace, precio, segundosHasta } from '../js/formato.js';

describe('formato', () => {
  it('el precio sale de centavos enteros', () => {
    assert.equal(precio(312000), '$ 3.120,00');
    assert.equal(precio(205), '$ 2,05');
    assert.equal(precio(0), '$ 0,00');
  });

  it('distancia en metros o kilometros', () => {
    assert.equal(distancia(850), '850 m');
    assert.equal(distancia(1800), '1,8 km');
  });

  it('duracion en segundos o minutos', () => {
    assert.equal(duracion(45), '45 s');
    assert.equal(duracion(216), '3 min 36 s');
  });

  it('hace cuanto paso algo', () => {
    const ahora = Date.parse('2026-10-29T12:00:00.000Z');
    assert.equal(hace('2026-10-29T11:59:55.000Z', ahora), 'hace 5 s');
    assert.equal(hace('2026-10-29T11:55:00.000Z', ahora), 'hace 5 min');
    assert.equal(hace('2026-10-29T09:00:00.000Z', ahora), 'hace 3 h');
    assert.equal(hace('2026-10-29T12:00:30.000Z', ahora), 'en el futuro');
  });

  it('segundos hasta el vencimiento no baja de cero', () => {
    const ahora = Date.parse('2026-10-29T12:00:00.000Z');
    assert.equal(segundosHasta('2026-10-29T12:00:09.200Z', ahora), 10);
    assert.equal(segundosHasta('2026-10-29T11:59:00.000Z', ahora), 0);
  });
});
