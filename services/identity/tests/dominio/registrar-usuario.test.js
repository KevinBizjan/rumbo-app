import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AHORA, prepararDominio } from './preparar.js';

const DATOS = { email: '  Ana.Perez@Mail.COM ', password: 'Clave-segura-1', nombre: ' Ana Pérez ', rol: 'pasajero' };

test('registra con el email normalizado y devuelve solo los datos públicos', async () => {
  const { registrarUsuario, usuarios } = prepararDominio();

  const registrado = await registrarUsuario(DATOS);

  assert.deepEqual(Object.keys(registrado).sort(), ['email', 'id', 'nombre', 'rol']);
  assert.equal(registrado.email, 'ana.perez@mail.com');
  assert.equal(registrado.nombre, 'Ana Pérez');
  const guardado = await usuarios.buscarPorId(registrado.id);
  assert.equal(guardado.passwordHash, 'plano:Clave-segura-1');
  assert.equal(guardado.activo, true);
  assert.deepEqual(guardado.creadoEn, AHORA);
});

test('un email ya registrado, aunque cambien mayúsculas o espacios, lanza EMAIL_YA_REGISTRADO', async () => {
  const { registrarUsuario } = prepararDominio();
  await registrarUsuario(DATOS);

  await assert.rejects(registrarUsuario({ ...DATOS, email: 'ANA.PEREZ@mail.com' }), { codigo: 'EMAIL_YA_REGISTRADO' });
});

test('el registro no crea operadores ni administradores', async () => {
  const { registrarUsuario, usuarios } = prepararDominio();

  for (const rol of ['operador', 'administrador']) {
    await assert.rejects(registrarUsuario({ ...DATOS, rol }), { codigo: 'VALIDACION_FALLIDA' }, rol);
  }
  assert.equal(await usuarios.buscarPorEmail('ana.perez@mail.com'), null);
});

test('con una contraseña fuera de la política no guarda nada ni calcula el hash', async (t) => {
  const { registrarUsuario, usuarios, hasher } = prepararDominio();
  t.mock.method(hasher, 'hashear');

  await assert.rejects(registrarUsuario({ ...DATOS, password: 'corta' }), { codigo: 'VALIDACION_FALLIDA' });

  assert.equal(hasher.hashear.mock.callCount(), 0);
  assert.equal(await usuarios.buscarPorEmail('ana.perez@mail.com'), null);
});
