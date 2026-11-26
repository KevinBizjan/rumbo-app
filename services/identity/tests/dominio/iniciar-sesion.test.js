import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AHORA, EXPIRA_EN, prepararDominio } from './preparar.js';

const PASSWORD = 'Clave-segura-1';

async function conUsuarioRegistrado() {
  const dominio = prepararDominio();
  const usuario = await dominio.registrarUsuario({ email: 'ana@mail.com', password: PASSWORD, nombre: 'Ana', rol: 'chofer' });
  return { ...dominio, usuario };
}

test('con email y contraseña correctos devuelve el token, su vencimiento y el usuario', async () => {
  const { iniciarSesion, usuario } = await conUsuarioRegistrado();

  const sesion = await iniciarSesion({ email: ' ANA@mail.com', password: PASSWORD });

  assert.deepEqual(sesion, { token: `token-de-chofer-${usuario.id}`, expiraEn: EXPIRA_EN, usuario });
});

test('contraseña errónea y email inexistente dan el mismo error', async () => {
  const { iniciarSesion } = await conUsuarioRegistrado();

  const errores = await Promise.all([
    iniciarSesion({ email: 'ana@mail.com', password: 'otra-contraseña' }).catch((error) => error),
    iniciarSesion({ email: 'nadie@mail.com', password: PASSWORD }).catch((error) => error),
  ]);

  for (const error of errores) {
    assert.equal(error.codigo, 'NO_AUTENTICADO');
    assert.equal(error.message, 'Email o contraseña incorrectos');
  }
});

test('con un email inexistente igual verifica contra el hash ficticio, para tardar lo mismo', async (t) => {
  const { iniciarSesion, hasher } = await conUsuarioRegistrado();
  t.mock.method(hasher, 'verificar');

  await assert.rejects(iniciarSesion({ email: 'nadie@mail.com', password: PASSWORD }));

  assert.equal(hasher.verificar.mock.callCount(), 1);
  assert.deepEqual(hasher.verificar.mock.calls[0].arguments, [hasher.hashFicticio, PASSWORD]);
});

test('un usuario inactivo no inicia sesión aunque la contraseña sea correcta', async () => {
  const { iniciarSesion, usuarios, hasher } = prepararDominio();
  await usuarios.crear({
    id: '3f0c8a52-6c2e-4b8a-9d61-2f1d5c7e9a10',
    email: 'baja@mail.com',
    nombre: 'Baja',
    rol: 'pasajero',
    passwordHash: await hasher.hashear(PASSWORD),
    activo: false,
    creadoEn: AHORA,
  });

  await assert.rejects(iniciarSesion({ email: 'baja@mail.com', password: PASSWORD }), { codigo: 'NO_AUTENTICADO' });
});
