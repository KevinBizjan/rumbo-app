import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comprobarCompose, interpretarEstado, SERVICIOS_ESPERADOS } from '../src/compose.js';

const fila = (servicio, estado = 'running', salud = 'healthy') => JSON.stringify({ Service: servicio, State: estado, Health: salud });
const TODOS_SANOS = SERVICIOS_ESPERADOS.map((servicio) => fila(servicio));

test('con los seis servicios sanos la comprobación pasa', () => {
  const estados = interpretarEstado(TODOS_SANOS.join('\n'));

  assert.equal(estados.length, 6);
  assert.deepEqual(comprobarCompose(estados), { nombre: 'Servicios de Docker (6 de 6 sanos)', estado: 'ok' });
});

test('lee la salida tanto en líneas JSON como en un solo arreglo JSON', () => {
  const arreglo = `[${TODOS_SANOS.join(',')}]`;

  assert.deepEqual(interpretarEstado(arreglo), interpretarEstado(TODOS_SANOS.join('\n')));
});

test('un servicio que está corriendo pero todavía no es healthy falla y se nombra', () => {
  const salida = SERVICIOS_ESPERADOS.map((servicio) => (servicio === 'trips' ? fila(servicio, 'running', 'starting') : fila(servicio))).join('\n');

  const resultado = comprobarCompose(interpretarEstado(salida));

  assert.equal(resultado.estado, 'falla');
  assert.deepEqual(resultado.detalle, ['trips: running (starting)']);
});

test('un servicio que no figura en la salida se informa como inexistente', () => {
  const sinWeb = SERVICIOS_ESPERADOS.filter((servicio) => servicio !== 'web').map((servicio) => fila(servicio)).join('\n');

  const resultado = comprobarCompose(interpretarEstado(sinWeb));

  assert.deepEqual(resultado.detalle, ['web: no existe']);
});

test('sin ninguna salida todos los servicios fallan', () => {
  const resultado = comprobarCompose(interpretarEstado(''));

  assert.equal(resultado.estado, 'falla');
  assert.equal(resultado.detalle.length, 6);
});

test('un servicio sin healthcheck no se considera sano', () => {
  const salida = SERVICIOS_ESPERADOS.map((servicio) => (servicio === 'redis' ? fila(servicio, 'running', '') : fila(servicio))).join('\n');

  assert.deepEqual(comprobarCompose(interpretarEstado(salida)).detalle, ['redis: running']);
});
