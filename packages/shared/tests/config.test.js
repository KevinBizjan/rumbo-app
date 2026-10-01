import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { cargarConfig } from '../src/config.js';
import { ejecutarNode } from './ayudas.js';
import { esquemaDePrueba } from './fixtures/esquema-de-prueba.js';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'cargar-config.js');

test('una variable faltante se informa con su nombre exacto y el proceso sale con código 1', async () => {
  const { codigo, lineas } = await ejecutarNode(FIXTURE, { URL_DE_PRUEBA: 'http://localhost' });

  assert.equal(codigo, 1);
  assert.deepEqual(lineas.map(({ variable, detalle }) => ({ variable, detalle })), [
    { variable: 'PUERTO_DE_PRUEBA', detalle: 'falta' },
  ]);
});

test('cada variable inválida se informa por su nombre', async () => {
  const { codigo, lineas } = await ejecutarNode(FIXTURE, { PUERTO_DE_PRUEBA: '70000', URL_DE_PRUEBA: 'no es una url' });

  assert.equal(codigo, 1);
  assert.deepEqual(lineas.map((linea) => linea.variable).sort(), ['PUERTO_DE_PRUEBA', 'URL_DE_PRUEBA']);
  assert.ok(lineas.every((linea) => linea.nivel === 'error' && linea.detalle !== 'falta'));
});

test('con variables válidas devuelve la configuración transformada', () => {
  const config = cargarConfig(esquemaDePrueba, { PUERTO_DE_PRUEBA: '3001', URL_DE_PRUEBA: 'http://localhost' });

  assert.deepEqual(config, { puerto: 3001, url: 'http://localhost' });
});
