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

test('aceptar una oferta vigente la marca aceptada con el instante de respuesta', () => {
  const nueva = oferta();

  nueva.aceptar(AHORA);

  assert.equal(nueva.estado, 'aceptada');
  assert.equal(nueva.respondidaEn, AHORA);
});

test('aceptar una oferta vencida, en espera o ya resuelta lanza OFERTA_INVALIDA y no la cambia', () => {
  const pasadas = [
    oferta({ venceEn: new Date('2026-10-01T11:59:59.000Z') }),
    oferta({ venceEn: AHORA }),
    oferta({ estado: 'en_espera', venceEn: null }),
    oferta({ estado: 'vencida' }),
    oferta({ estado: 'cancelada' }),
    oferta({ estado: 'aceptada' }),
  ];

  for (const nueva of pasadas) {
    const antes = { estado: nueva.estado, respondidaEn: nueva.respondidaEn };
    assert.throws(() => nueva.aceptar(AHORA), { codigo: 'OFERTA_INVALIDA' }, nueva.estado);
    assert.deepEqual({ estado: nueva.estado, respondidaEn: nueva.respondidaEn }, antes);
  }
});

test('vencer deja la oferta vencida sin marcar una respuesta', () => {
  const nueva = oferta();

  nueva.vencer();

  assert.equal(nueva.estado, 'vencida');
  assert.equal(nueva.respondidaEn, undefined);
});

test('promover pasa una oferta en espera a pendiente con su nuevo vencimiento', () => {
  const nueva = oferta({ estado: 'en_espera', venceEn: null });
  const venceEn = new Date('2026-10-01T12:00:40.000Z');

  nueva.promover(venceEn);

  assert.equal(nueva.estado, 'pendiente');
  assert.equal(nueva.venceEn, venceEn);
  assert.equal(nueva.estaVigente(AHORA), true);
});
