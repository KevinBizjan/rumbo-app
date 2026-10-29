import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { crearCliente, levantarIdentity } from '../ayudas.js';

const LIMITE_DE_REGISTROS = 3;
let identity;
let cliente;

before(async () => {
  identity = await levantarIdentity({ LOGIN_LIMITE: String(LIMITE_DE_REGISTROS) });
  cliente = crearCliente(identity.url);
});

after(() => identity.cerrar());

test('el registro devuelve 429 con Retry-After al pasar el límite y no crea la cuenta', async () => {
  for (let i = 0; i < LIMITE_DE_REGISTROS; i++) {
    const creada = await cliente.registrar({ email: `limite${i}@rumbo.test`, password: 'Clave-Larga-De-Prueba-9', nombre: 'Ana', rol: 'pasajero' });
    assert.equal(creada.status, 201);
  }

  const bloqueada = await cliente.registrar({ email: 'excedida@rumbo.test', password: 'Clave-Larga-De-Prueba-9', nombre: 'Ana', rol: 'pasajero' });
  const { error } = await bloqueada.json();

  assert.equal(bloqueada.status, 429);
  assert.equal(error.codigo, 'LIMITE_EXCEDIDO');
  assert.ok(Number(bloqueada.headers.get('retry-after')) > 0);
  assert.equal(bloqueada.headers.get('ratelimit-limit'), String(LIMITE_DE_REGISTROS));
  const login = await cliente.login({ email: 'excedida@rumbo.test', password: 'Clave-Larga-De-Prueba-9' });
  assert.equal(login.status, 401);
});
