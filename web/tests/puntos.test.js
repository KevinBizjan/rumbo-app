import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LUGARES } from '../js/puntos.js';

const RADIO_DE_LA_ZONA_DEL_SEED_M = 15000;
const DISTANCIA_MAXIMA_DEL_SEED_M = 50000;
const RADIO_DE_BUSQUEDA_M = 5000;

const distanciaAlCentro = (id) => {
  const lugar = LUGARES.find((candidato) => candidato.id === id);
  return Math.hypot(lugar.nortM, lugar.esteM);
};

describe('lugares con nombre de los formularios', () => {
  it('los identificadores no se repiten', () => {
    assert.equal(new Set(LUGARES.map((lugar) => lugar.id)).size, LUGARES.length);
  });

  it('el centro es el centro de la zona', () => {
    assert.equal(distanciaAlCentro('centro'), 0);
  });

  it('los lugares cercanos quedan dentro del radio de búsqueda de choferes', () => {
    for (const id of ['sudeste', 'norte', 'oeste']) assert.ok(distanciaAlCentro(id) < RADIO_DE_BUSQUEDA_M, id);
  });

  it('"fuera" queda fuera de la zona pero a menos de la distancia máxima', () => {
    assert.ok(distanciaAlCentro('fuera') > RADIO_DE_LA_ZONA_DEL_SEED_M);
    assert.ok(distanciaAlCentro('fuera') < DISTANCIA_MAXIMA_DEL_SEED_M);
  });

  it('"lejos" supera la distancia máxima de un viaje', () => {
    assert.ok(distanciaAlCentro('lejos') > DISTANCIA_MAXIMA_DEL_SEED_M);
  });
});
