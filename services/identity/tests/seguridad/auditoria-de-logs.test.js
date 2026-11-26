import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { crearCliente, levantarIdentity } from '../ayudas.js';

const CLAVE_VALIDA = 'Clave-Larga-De-Prueba-9';
const CLAVE_ERRONEA = 'Clave-Equivocada-8';
const CLAVE_CORTA = 'corta';
let identity;
let cliente;

before(async () => {
  identity = await levantarIdentity();
  cliente = crearCliente(identity.url);
});

after(() => identity.cerrar());

test('login, registro, errores y rechazos no dejan en el log contraseñas, tokens, hashes ni claves', async () => {
  const registro = await cliente.registrar({ email: 'auditoria@rumbo.test', password: CLAVE_VALIDA, nombre: 'Ana Auditoría', rol: 'pasajero' });
  const login = await cliente.login({ email: 'auditoria@rumbo.test', password: CLAVE_VALIDA });
  const { token } = await login.json();
  await cliente.login({ email: 'auditoria@rumbo.test', password: CLAVE_ERRONEA });
  await cliente.login({ email: 'no-existe@rumbo.test', password: CLAVE_ERRONEA });
  await cliente.registrar({ email: 'corta@rumbo.test', password: CLAVE_CORTA, nombre: 'Ana Corta', rol: 'pasajero' });
  await cliente.enviar('/auth/login', `{ "email": "x@rumbo.test", "password": "${CLAVE_ERRONEA}", `);
  await cliente.enviar('/auth/login', { email: 'x@rumbo.test', password: CLAVE_ERRONEA, extra: CLAVE_ERRONEA });
  await cliente.yo(token);
  await cliente.yo(`${token}corrupto`);
  await fetch(`${identity.url}/metricas`, { headers: { 'X-Internal-Key': identity.config.claveInterna } });
  await fetch(`${identity.url}/metricas`, { headers: { 'X-Internal-Key': 'intento-con-clave-equivocada' } });

  assert.equal(registro.status, 201);
  const texto = identity.lineasDeLog.join('\n');
  assert.ok(identity.lineasDeLog.length > 5, 'el log no está vacío: se registran los pedidos');
  const secretos = {
    'contraseña válida': CLAVE_VALIDA,
    'contraseña equivocada': CLAVE_ERRONEA,
    'contraseña corta': CLAVE_CORTA,
    'token de sesión': token,
    'hash argon2': '$argon2',
    'secreto del JWT': process.env.JWT_SECRET,
    'clave interna': identity.config.claveInterna,
    'clave interna equivocada': 'intento-con-clave-equivocada',
  };
  for (const [nombre, secreto] of Object.entries(secretos)) assert.ok(!texto.includes(secreto), `el log contiene ${nombre}`);
});

test('cada línea del log de un pedido trae el idPedido, y el error se encuentra por ese id', async () => {
  const respuesta = await cliente.enviar('/auth/login', { email: 'x@rumbo.test', password: CLAVE_ERRONEA, campoDeMas: true });
  const { error } = await respuesta.json();

  const lineas = identity.lineasDeLog.map((linea) => JSON.parse(linea)).filter((linea) => linea.idPedido === error.idCorrelacion);
  assert.ok(lineas.some((linea) => linea.mensaje === 'Pedido terminado' && linea.estado === 400));
  assert.ok(lineas.some((linea) => linea.nivel === 'warn'));
});
