import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Oferta } from '../../src/dominio/oferta.js';

const AHORA = new Date('2026-10-01T12:00:00.000Z');

function oferta(cambios = {}) {
  return new Oferta({
    id: 'o1', viajeId: 'v1', choferId: 'c1', orden: 1, oleada: 1, estado: 'pendiente',
    venceEn: new Date('2026-10-01T12:00:20.000Z'), ...cambios,
  });
}

test('una oferta pendiente que todavía no venció está vigente', () => {
  assert.equal(oferta().estaVigente(AHORA), true);
});

test('una oferta pendiente justo en su vencimiento ya no está vigente', () => {
  assert.equal(oferta().estaVigente(new Date('2026-10-01T12:00:20.000Z')), false);
});

test('una oferta que no está pendiente nunca está vigente', () => {
  for (const estado of ['en_espera', 'aceptada', 'vencida', 'cancelada']) {
    assert.equal(oferta({ estado, venceEn: estado === 'en_espera' ? null : oferta().venceEn }).estaVigente(AHORA), false, estado);
  }
});
