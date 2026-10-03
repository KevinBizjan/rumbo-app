import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validarPassword } from '../../src/dominio/politica-password.js';

test('acepta contraseñas de 10 a 128 caracteres', () => {
  assert.doesNotThrow(() => validarPassword('a'.repeat(10)));
  assert.doesNotThrow(() => validarPassword('a'.repeat(128)));
});

test('rechaza contraseñas de 9 o 129 caracteres y valores que no son texto', () => {
  for (const password of ['a'.repeat(9), 'a'.repeat(129), '', undefined, 1234567890]) {
    assert.throws(() => validarPassword(password), { codigo: 'VALIDACION_FALLIDA' }, String(password));
  }
});
