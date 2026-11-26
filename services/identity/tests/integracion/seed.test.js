import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { after, before, test } from 'node:test';
import { crearCliente, levantarIdentity } from '../ayudas.js';

const SEED = path.join(import.meta.dirname, '..', '..', 'scripts', 'seed.js');
const USUARIOS = [
  ['admin@rumbo.test', 'Admin-2026-Rumbo', 'administrador'],
  ['operador@rumbo.test', 'Operador-2026-Rumbo', 'operador'],
  ['pasajero1@rumbo.test', 'Pasajero-2026-Rumbo', 'pasajero'],
  ['pasajero2@rumbo.test', 'Pasajero-2026-Rumbo', 'pasajero'],
  ...[1, 2, 3, 4, 5].map((n) => [`chofer${n}@rumbo.test`, 'Chofer-2026-Rumbo', 'chofer']),
];
let identity;

before(async () => {
  identity = await levantarIdentity();
});

after(() => identity.cerrar());

function correrSeed() {
  return promisify(execFile)(process.execPath, [SEED], {
    env: { ...process.env, IDENTITY_DATABASE_URL: process.env.IDENTITY_TEST_DATABASE_URL },
  });
}

test('el seed es idempotente y cada usuario de prueba inicia sesión con su rol', async () => {
  await correrSeed();
  await correrSeed();

  const { rows: [{ cantidad }] } = await identity.base.query('SELECT count(*)::int AS cantidad FROM usuarios');
  assert.equal(cantidad, USUARIOS.length);
  const cliente = crearCliente(identity.url);
  for (const [email, password, rol] of USUARIOS) {
    const respuesta = await cliente.login({ email, password });
    assert.equal(respuesta.status, 200, email);
    assert.equal((await respuesta.json()).usuario.rol, rol, email);
  }
});
