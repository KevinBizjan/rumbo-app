import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contarNuevas } from '../src/lib/notificaciones.js';

const nota = (creadoEn) => ({ id: creadoEn, mensaje: 'x', creadoEn });

describe('contarNuevas', () => {
  const VISTAS = Date.parse('2026-10-30T12:00:00.000Z');

  it('cuenta solo las posteriores a la última vez que se miraron', () => {
    const items = [nota('2026-10-30T12:00:05.000Z'), nota('2026-10-30T11:59:00.000Z'), nota('2026-10-30T12:10:00.000Z')];
    assert.equal(contarNuevas(items, VISTAS), 2);
  });

  it('una notificación del mismo instante ya se vio', () => {
    assert.equal(contarNuevas([nota('2026-10-30T12:00:00.000Z')], VISTAS), 0);
  });

  it('sin notificaciones no hay nada nuevo', () => {
    assert.equal(contarNuevas([], VISTAS), 0);
  });
});
