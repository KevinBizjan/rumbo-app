import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avanzarOleadas, crearOleadas } from '../../src/dominio/oleadas.js';

const AHORA = new Date('2026-10-01T12:00:00.000Z');
const TTL_S = 20;
const CHOFERES = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];

function ofertasDe(choferIds, oleadaTamano = 3) {
  return crearOleadas({ viajeId: 'v1', choferIds, oleadaTamano, ofertaTtlS: TTL_S, ahora: AHORA });
}

function despuesDe(segundos) {
  return new Date(AHORA.getTime() + segundos * 1000);
}

test('crea una oferta por chofer en el orden recibido, de a OLEADA_TAMANO por oleada', () => {
  const ofertas = ofertasDe(CHOFERES);

  assert.deepEqual(ofertas.map((o) => [o.choferId, o.orden, o.oleada]), [
    ['c1', 1, 1], ['c2', 2, 1], ['c3', 3, 1],
    ['c4', 4, 2], ['c5', 5, 2], ['c6', 6, 2],
    ['c7', 7, 3],
  ]);
  assert.equal(new Set(ofertas.map((o) => o.id)).size, CHOFERES.length);
});

test('la primera oleada queda pendiente con vencimiento y el resto en espera sin vencimiento', () => {
  const ofertas = ofertasDe(CHOFERES);

  for (const oferta of ofertas.filter((o) => o.oleada === 1)) {
    assert.equal(oferta.estado, 'pendiente');
    assert.equal(oferta.venceEn.getTime(), despuesDe(TTL_S).getTime());
  }
  for (const oferta of ofertas.filter((o) => o.oleada > 1)) {
    assert.equal(oferta.estado, 'en_espera');
    assert.equal(oferta.venceEn, null);
  }
  assert.ok(ofertas.every((o) => o.viajeId === 'v1' && o.creadoEn === AHORA && o.respondidaEn === null));
});

test('sin candidatos no hay ofertas y con menos candidatos que el tamaño hay una sola oleada', () => {
  assert.deepEqual(ofertasDe([]), []);
  assert.deepEqual(ofertasDe(['c1', 'c2']).map((o) => [o.oleada, o.estado]), [[1, 'pendiente'], [1, 'pendiente']]);
});

test('mientras queda una oferta pendiente sin vencer no se avanza de oleada', () => {
  const ofertas = ofertasDe(CHOFERES);

  const resultado = avanzarOleadas(ofertas, { ahora: despuesDe(TTL_S - 1), ofertaTtlS: TTL_S });

  assert.deepEqual(resultado, { cambiadas: [], agotadas: false });
  assert.equal(ofertas.filter((o) => o.estado === 'pendiente').length, 3);
});

test('al vencer la primera oleada se promueve la segunda con un vencimiento nuevo', () => {
  const ofertas = ofertasDe(CHOFERES);
  const ahora = despuesDe(TTL_S);

  const resultado = avanzarOleadas(ofertas, { ahora, ofertaTtlS: TTL_S });

  assert.equal(resultado.agotadas, false);
  assert.deepEqual(ofertas.map((o) => o.estado), [
    'vencida', 'vencida', 'vencida', 'pendiente', 'pendiente', 'pendiente', 'en_espera',
  ]);
  assert.deepEqual(resultado.cambiadas.map((o) => o.choferId), ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
  for (const promovida of ofertas.filter((o) => o.oleada === 2)) {
    assert.equal(promovida.venceEn.getTime(), despuesDe(2 * TTL_S).getTime());
  }
  assert.equal(ofertas[6].venceEn, null);
});

test('la última oleada vencida deja las ofertas agotadas', () => {
  const ofertas = ofertasDe(CHOFERES);
  avanzarOleadas(ofertas, { ahora: despuesDe(TTL_S), ofertaTtlS: TTL_S });
  avanzarOleadas(ofertas, { ahora: despuesDe(2 * TTL_S), ofertaTtlS: TTL_S });

  const resultado = avanzarOleadas(ofertas, { ahora: despuesDe(3 * TTL_S), ofertaTtlS: TTL_S });

  assert.equal(resultado.agotadas, true);
  assert.deepEqual(resultado.cambiadas.map((o) => o.choferId), ['c7']);
  assert.ok(ofertas.every((o) => o.estado === 'vencida'));
});

test('una única oleada vencida queda agotada sin promover nada', () => {
  const ofertas = ofertasDe(['c1', 'c2']);

  const resultado = avanzarOleadas(ofertas, { ahora: despuesDe(TTL_S), ofertaTtlS: TTL_S });

  assert.equal(resultado.agotadas, true);
  assert.equal(resultado.cambiadas.length, 2);
});

test('el vencimiento es exacto: una oferta que vence justo ahora ya se procesa', () => {
  const ofertas = ofertasDe(['c1']);

  assert.equal(avanzarOleadas(ofertas, { ahora: despuesDe(TTL_S - 0.001), ofertaTtlS: TTL_S }).cambiadas.length, 0);
  assert.equal(avanzarOleadas(ofertas, { ahora: despuesDe(TTL_S), ofertaTtlS: TTL_S }).agotadas, true);
});

test('las ofertas ya resueltas no se tocan al avanzar', () => {
  const ofertas = ofertasDe(CHOFERES);
  ofertas[0].estado = 'cancelada';
  ofertas[1].estado = 'cancelada';

  const resultado = avanzarOleadas(ofertas, { ahora: despuesDe(TTL_S), ofertaTtlS: TTL_S });

  assert.equal(ofertas[0].estado, 'cancelada');
  assert.deepEqual(resultado.cambiadas.map((o) => o.choferId), ['c3', 'c4', 'c5', 'c6']);
});
