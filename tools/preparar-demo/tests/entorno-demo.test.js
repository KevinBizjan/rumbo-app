import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comprobarEntorno, revisarEntorno } from '../src/entorno-demo.js';

const ENTORNO_DE_DEMO = {
  UBICACIONES_MODO: 'optimizado',
  PROGRAMADO_ANTELACION_MIN: '2',
  PROGRAMADO_MIN_ANTICIPACION_MIN: '4',
  OFERTA_TTL_S: '20',
  OLEADA_TAMANO: '3',
  COBRO_DEMORA_MS: '0',
};

test('con los valores de la demo no hay nada que avisar', () => {
  assert.deepEqual(revisarEntorno(ENTORNO_DE_DEMO), []);
  assert.deepEqual(comprobarEntorno(ENTORNO_DE_DEMO), { nombre: 'Valores del .env para la demo', estado: 'ok' });
});

test('con la version ingenua y la anticipacion por defecto avisa de la variante B y del modo de ubicaciones', () => {
  const porDefecto = { ...ENTORNO_DE_DEMO, UBICACIONES_MODO: 'ingenuo', PROGRAMADO_ANTELACION_MIN: '30', PROGRAMADO_MIN_ANTICIPACION_MIN: '60' };

  const avisadas = revisarEntorno(porDefecto).map((diferencia) => diferencia.variable);

  assert.deepEqual(avisadas, ['UBICACIONES_MODO', 'PROGRAMADO_ANTELACION_MIN', 'PROGRAMADO_MIN_ANTICIPACION_MIN']);
});

test('una variable sin definir se avisa con el texto "sin definir"', () => {
  const sinTtl = { ...ENTORNO_DE_DEMO };
  delete sinTtl.OFERTA_TTL_S;

  assert.deepEqual(revisarEntorno(sinTtl), [
    { variable: 'OFERTA_TTL_S', actual: 'sin definir', esperado: '20', motivo: 'solo la escena de la oferta que vence usa 10' },
  ]);
});

test('el resultado es un aviso, nunca una falla, y lista cada variable con su motivo', () => {
  const resultado = comprobarEntorno({ ...ENTORNO_DE_DEMO, COBRO_DEMORA_MS: '5000' });

  assert.equal(resultado.estado, 'aviso');
  assert.equal(resultado.detalle.length, 1);
  assert.match(resultado.detalle[0], /COBRO_DEMORA_MS=5000, para la demo conviene 0/);
});
