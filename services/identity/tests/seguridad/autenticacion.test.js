import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { SignJWT } from 'jose';
import { crearCliente, levantarIdentity } from '../ayudas.js';

const ANA = { email: 'ana@mail.com', password: 'Clave-segura-1', nombre: 'Ana', rol: 'pasajero' };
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

async function idDeAna() {
  return (await (await cliente.registrar(ANA)).json()).id;
}

function firmar(payload, { secreto = identity.config.secretoJwt, expira = '5m' } = {}) {
  return new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(expira)
    .sign(new TextEncoder().encode(secreto));
}

test('inyección SQL en el email del login y del registro no tiene efecto', async () => {
  await cliente.registrar(ANA);
  for (const email of ["' OR '1'='1' --", "ana@mail.com' --", "x'; DROP TABLE usuarios; --"]) {
    assert.equal((await cliente.login({ email, password: 'cualquiera-123' })).status, 401, email);
    assert.equal((await cliente.registrar({ ...ANA, email })).status, 400, email);
  }

  const conNombreMalicioso = await cliente.registrar({ ...ANA, email: 'beto@mail.com', nombre: "Beto'); DROP TABLE usuarios; --" });
  assert.equal(conNombreMalicioso.status, 201);
  assert.equal((await conNombreMalicioso.json()).nombre, "Beto'); DROP TABLE usuarios; --");
  assert.equal(await contarUsuarios(), 2);
});

test('__proto__ y constructor.prototype en el cuerpo se rechazan sin contaminar Object.prototype', async () => {
  const cargas = [
    '{"email":"ana@mail.com","password":"Clave-segura-1","nombre":"Ana","rol":"pasajero","__proto__":{"esAdmin":true}}',
    '{"email":"ana@mail.com","password":"Clave-segura-1","nombre":"Ana","rol":"pasajero","constructor":{"prototype":{"esAdmin":true}}}',
  ];
  for (const carga of cargas) {
    assert.equal((await cliente.enviar('/auth/registro', carga, { 'Idempotency-Key': crypto.randomUUID() })).status, 400);
    assert.equal((await cliente.enviar('/auth/login', carga.replace(',"nombre":"Ana","rol":"pasajero"', ''))).status, 400);
  }

  assert.equal({}.esAdmin, undefined);
  assert.equal(await contarUsuarios(), 0);
});

test('un campo no declarado responde 400', async () => {
  const respuesta = await cliente.registrar({ ...ANA, activo: false });

  assert.equal(respuesta.status, 400);
  assert.equal((await respuesta.json()).error.detalles[0].campo, 'body.activo');
});

test('el registro no permite escalar a operador ni a administrador', async () => {
  for (const rol of ['operador', 'administrador']) {
    const respuesta = await cliente.registrar({ ...ANA, rol });
    assert.equal(respuesta.status, 400, rol);
  }
  assert.equal(await contarUsuarios(), 0);
});

test('/auth/yo rechaza tokens alg none, vencidos o firmados con otra clave', async () => {
  const sub = await idDeAna();
  const codificar = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url');
  const tokens = {
    'alg none': `${codificar({ alg: 'none', typ: 'JWT' })}.${codificar({ sub, rol: 'administrador', exp: Math.floor(Date.now() / 1000) + 300 })}.`,
    vencido: await firmar({ sub, rol: 'pasajero' }, { expira: Math.floor(Date.now() / 1000) - 60 }),
    'otra clave': await firmar({ sub, rol: 'administrador' }, { secreto: randomBytes(32).toString('hex') }),
  };

  for (const [caso, token] of Object.entries(tokens)) {
    const respuesta = await cliente.yo(token);
    assert.equal(respuesta.status, 401, caso);
  }
  assert.equal((await cliente.yo()).status, 401);
});

test('el hash es argon2id con el costo declarado y nunca sale en respuestas ni logs', async () => {
  const respuestas = [
    await cliente.registrar(ANA),
    await cliente.login({ email: ANA.email, password: ANA.password }),
    await cliente.login({ email: ANA.email, password: 'contraseña-errónea' }),
  ];
  const textos = await Promise.all(respuestas.map((respuesta) => respuesta.text()));

  const { rows: [{ hash }] } = await identity.base.query('SELECT password_hash AS hash FROM usuarios');
  const [, algoritmo, version, parametros] = hash.split('$');
  assert.equal(algoritmo, 'argon2id');
  assert.equal(version, 'v=19');
  assert.deepEqual(Object.fromEntries(parametros.split(',').map((p) => p.split('='))), { m: '19456', t: '2', p: '1' });

  for (const texto of [...textos, ...identity.lineasDeLog]) {
    assert.ok(!texto.includes('$argon2id$'), texto);
    assert.ok(!texto.includes(ANA.password), texto);
  }
});

test('el login responde 429 con Retry-After al superar LOGIN_LIMITE', async () => {
  const conLimite = await levantarIdentity({ LOGIN_LIMITE: '3' });
  const clienteConLimite = crearCliente(conLimite.url);

  const estados = [];
  for (let i = 0; i < 4; i++) estados.push(await clienteConLimite.login({ email: ANA.email, password: 'contraseña-errónea' }));

  assert.deepEqual(estados.map((r) => r.status), [401, 401, 401, 429]);
  assert.ok(Number(estados[3].headers.get('retry-after')) > 0);
  assert.equal((await estados[3].json()).error.codigo, 'LIMITE_EXCEDIDO');
  await conLimite.cerrar();
});

// Cada intento usa otro email: así solo puede cortar el límite por IP y no el límite por email.
function loginDesde(url, ip, indice) {
  return fetch(`${url}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify({ email: `intento${indice}@rumbo.test`, password: 'contraseña-errónea' }),
  }).then((respuesta) => respuesta.status);
}

test('detrás de un proxy el límite de login cuenta por la IP real de cada cliente', async (t) => {
  const detrasDeProxy = await levantarIdentity({ LOGIN_LIMITE: '2', PROXIES_CONFIABLES: '1' });
  t.after(() => detrasDeProxy.cerrar());

  const primerCliente = [];
  for (const indice of [1, 2, 3]) primerCliente.push(await loginDesde(detrasDeProxy.url, '203.0.113.1', indice));
  const segundoCliente = await loginDesde(detrasDeProxy.url, '203.0.113.2', 4);

  assert.deepEqual(primerCliente, [401, 401, 429]);
  assert.equal(segundoCliente, 401);
});

test('sin declarar el proxy, cambiar X-Forwarded-For no sirve para esquivar el límite de login', async (t) => {
  const sinProxy = await levantarIdentity({ LOGIN_LIMITE: '2' });
  t.after(() => sinProxy.cerrar());

  const estados = [];
  for (const indice of [1, 2, 3]) estados.push(await loginDesde(sinProxy.url, `203.0.113.${indice}`, indice));

  assert.deepEqual(estados, [401, 401, 429]);
});
