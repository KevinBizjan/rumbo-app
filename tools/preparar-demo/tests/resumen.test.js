import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineasDe, resumir } from '../src/resumen.js';

const OK = { nombre: 'Servicios', estado: 'ok' };
const AVISO = { nombre: 'Entorno', estado: 'aviso', detalle: ['OFERTA_TTL_S=10, conviene 20'] };
const FALLA = { nombre: 'Datos', estado: 'falla', detalle: ['identity.usuarios: hay 0 y se esperaban al menos 9'] };

test('cada resultado es una línea con su etiqueta y el detalle va sangrado debajo', () => {
  assert.deepEqual(lineasDe(OK), ['[ok]    Servicios']);
  assert.deepEqual(lineasDe(FALLA), ['[falla] Datos', '        identity.usuarios: hay 0 y se esperaban al menos 9']);
});

test('todo ok: listo para presentar, sin fallas ni avisos', () => {
  const resumen = resumir([OK, OK]);

  assert.deepEqual([resumen.fallas, resumen.avisos, resumen.final], [0, 0, 'Listo para presentar.']);
});

test('solo avisos: sigue estando listo pero lo dice, en singular y en plural', () => {
  assert.equal(resumir([OK, AVISO]).final, 'Listo para presentar, con 1 aviso.');
  assert.equal(resumir([AVISO, AVISO]).final, 'Listo para presentar, con 2 avisos.');
});

test('una falla manda sobre los avisos y cuenta cuántas hay', () => {
  const resumen = resumir([FALLA, AVISO, OK]);

  assert.equal(resumen.fallas, 1);
  assert.equal(resumen.final, 'No está listo: 1 comprobación falló.');
  assert.equal(resumir([FALLA, FALLA]).final, 'No está listo: 2 comprobaciones fallaron.');
});
