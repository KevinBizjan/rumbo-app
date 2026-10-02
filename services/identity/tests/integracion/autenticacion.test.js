import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { decodeJwt } from 'jose';
import { crearCliente, levantarIdentity } from '../ayudas.js';

const ANA = { email: 'Ana@Mail.com', password: 'Clave-segura-1', nombre: 'Ana', rol: 'pasajero' };
const CREDENCIALES = { email: ANA.email, password: ANA.password };
let identity;
let cliente;

before(async () => {
  identity = await levantarIdentity();
  cliente = crearCliente(identity.url);
});

beforeEach(() => identity.base.query('TRUNCATE usuarios, idempotencia'));

after(() => identity.cerrar());

async function contarUsuarios() {
  const { rows: [{ cantidad }] } = await identity.base.query('SELECT count(*)::int AS cantidad FROM usuarios');
  return cantidad;
}

test('registro, login y /auth/yo de punta a punta', async () => {
  const registro = await cliente.registrar(ANA);
  const registrado = await registro.json();
  assert.equal(registro.status, 201);
  assert.deepEqual(Object.keys(registrado).sort(), ['email', 'id', 'nombre', 'rol']);
  assert.equal(registrado.email, 'ana@mail.com');

  const login = await cliente.login({ email: 'ana@mail.com', password: ANA.password });
  const sesion = await login.json();
  assert.equal(login.status, 200);
  assert.deepEqual(sesion.usuario, registrado);

  const yo = await cliente.yo(sesion.token);
  assert.equal(yo.status, 200);
  assert.deepEqual(await yo.json(), registrado);
});

test('el token lleva sub, rol, iat y exp, y vence a los JWT_EXPIRA_MIN minutos', async () => {
  await cliente.registrar(ANA);
  const { token, expiraEn } = await (await cliente.login(CREDENCIALES)).json();
  const { sub, rol, iat, exp } = decodeJwt(token);

  assert.match(sub, /^[0-9a-f-]{36}$/);
  assert.equal(rol, 'pasajero');
  assert.equal(exp - iat, identity.config.jwtExpiraMin * 60);
  assert.equal(new Date(expiraEn).getTime(), exp * 1000);
});

test('un email ya registrado, con otras mayúsculas, responde 409', async () => {
  await cliente.registrar(ANA);
  const repetido = await cliente.registrar({ ...ANA, email: 'ANA@MAIL.COM' });

  assert.equal(repetido.status, 409);
  assert.equal((await repetido.json()).error.codigo, 'EMAIL_YA_REGISTRADO');
  assert.equal(await contarUsuarios(), 1);
});

test('el mismo registro con la misma Idempotency-Key crea un solo usuario y repite la respuesta', async () => {
  const primero = await cliente.registrar(ANA, 'registro-ana-0001');
  const segundo = await cliente.registrar(ANA, 'registro-ana-0001');

  assert.equal(segundo.status, 201);
  assert.deepEqual(await segundo.json(), await primero.json());
  assert.equal(await contarUsuarios(), 1);
});

test('el registro sin Idempotency-Key responde 400', async () => {
  const respuesta = await cliente.enviar('/auth/registro', ANA);

  assert.equal(respuesta.status, 400);
  assert.equal((await respuesta.json()).error.codigo, 'CLAVE_IDEMPOTENCIA_REQUERIDA');
});

test('contraseña errónea y email inexistente responden el mismo 401', async () => {
  await cliente.registrar(ANA);
  const errores = [];
  for (const intento of [{ email: ANA.email, password: 'otra-contraseña' }, { email: 'nadie@mail.com', password: ANA.password }]) {
    const respuesta = await cliente.login(intento);
    const { error } = await respuesta.json();
    errores.push({ estado: respuesta.status, codigo: error.codigo, mensaje: error.mensaje });
  }

  assert.deepEqual(errores[0], { estado: 401, codigo: 'NO_AUTENTICADO', mensaje: 'Email o contraseña incorrectos' });
  assert.deepEqual(errores[1], errores[0]);
});

test('un usuario inactivo no inicia sesión', async () => {
  await cliente.registrar(ANA);
  await identity.base.query("UPDATE usuarios SET activo = false WHERE email = 'ana@mail.com'");

  assert.equal((await cliente.login(CREDENCIALES)).status, 401);
});

test('una contraseña fuera de la política responde 400', async () => {
  const respuesta = await cliente.registrar({ ...ANA, password: 'corta' });

  assert.equal(respuesta.status, 400);
  assert.equal((await respuesta.json()).error.codigo, 'VALIDACION_FALLIDA');
  assert.equal(await contarUsuarios(), 0);
});
