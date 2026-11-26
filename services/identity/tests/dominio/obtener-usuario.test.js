import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepararDominio } from './preparar.js';

test('devuelve los datos públicos del usuario, sin el hash', async () => {
  const { registrarUsuario, obtenerUsuario } = prepararDominio();
  const registrado = await registrarUsuario({ email: 'ana@mail.com', password: 'Clave-segura-1', nombre: 'Ana', rol: 'pasajero' });

  assert.deepEqual(await obtenerUsuario(registrado.id), registrado);
});

test('un id inexistente lanza NO_ENCONTRADO', async () => {
  const { obtenerUsuario } = prepararDominio();

  await assert.rejects(obtenerUsuario('3f0c8a52-6c2e-4b8a-9d61-2f1d5c7e9a10'), { codigo: 'NO_ENCONTRADO' });
});
