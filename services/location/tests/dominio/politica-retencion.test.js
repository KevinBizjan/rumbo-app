import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearPoliticaRetencion } from '../../src/dominio/politica-retencion.js';

const T0 = new Date('2026-10-15T12:00:00.000Z');
const despues = (segundos) => new Date(T0.getTime() + segundos * 1000);

function crear() {
  return crearPoliticaRetencion({ minIntervaloS: 5, retencionDias: 7 });
}

test('el primer punto de un chofer entra al historial', () => {
  assert.equal(crear().admiteEnHistorial('chofer-1', T0), true);
});

test('un chofer que envía cada 2 s entra al historial uno de cada tres puntos', () => {
  const politica = crear();
  const admitidos = [0, 2, 4, 6, 8, 10, 12].map((segundos) => politica.admiteEnHistorial('chofer-1', despues(segundos)));

  assert.deepEqual(admitidos, [true, false, false, true, false, false, true]);
});

test('el punto que cumple justo el intervalo entra y el de un milisegundo antes no', () => {
  const politica = crear();
  politica.admiteEnHistorial('chofer-1', T0);

  assert.equal(politica.admiteEnHistorial('chofer-1', new Date(T0.getTime() + 4_999)), false);
  assert.equal(politica.admiteEnHistorial('chofer-1', despues(5)), true);
});

test('cada chofer tiene su propio muestreo', () => {
  const politica = crear();
  politica.admiteEnHistorial('chofer-1', T0);

  assert.equal(politica.admiteEnHistorial('chofer-2', despues(1)), true);
});

test('dos pedidos del mismo instante sin esperar entre ellos admiten solo el primero', () => {
  const politica = crear();

  assert.deepEqual([politica.admiteEnHistorial('chofer-1', T0), politica.admiteEnHistorial('chofer-1', T0)], [true, false]);
});

test('si el reloj retrocede el punto entra y pasa a ser el nuevo punto de partida', () => {
  const politica = crear();
  politica.admiteEnHistorial('chofer-1', despues(100));

  assert.equal(politica.admiteEnHistorial('chofer-1', T0), true);
  assert.equal(politica.admiteEnHistorial('chofer-1', despues(2)), false);
});

test('el corte de purga queda siete días antes de ahora', () => {
  const corte = crear().corteDePurga(new Date('2026-10-15T12:00:00.000Z'));

  assert.equal(corte.toISOString(), '2026-10-08T12:00:00.000Z');
});
