import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NoEncontrado } from '../../src/dominio/errores.js';
import { AHORA, CENTRO, CHOFER_A, CHOFER_B, prepararDominio } from './preparar.js';

test('devuelve la última posición del chofer', async () => {
  const dominio = prepararDominio();
  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });

  assert.deepEqual(await dominio.obtenerPosicion({ choferId: CHOFER_A }), { ...CENTRO, registradoEn: AHORA });
});

test('un chofer que nunca envió ubicación no tiene posición', async () => {
  const dominio = prepararDominio();
  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });

  await assert.rejects(dominio.obtenerPosicion({ choferId: CHOFER_B }), NoEncontrado);
});

test('una posición vencida se trata como inexistente y la del TTL justo todavía vale', async () => {
  const dominio = prepararDominio({ ttlS: 15 });
  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...CENTRO });

  dominio.reloj.avanzar(15_000);
  assert.deepEqual(await dominio.obtenerPosicion({ choferId: CHOFER_A }), { ...CENTRO, registradoEn: AHORA });

  dominio.reloj.avanzar(1);
  await assert.rejects(dominio.obtenerPosicion({ choferId: CHOFER_A }), NoEncontrado);
});
