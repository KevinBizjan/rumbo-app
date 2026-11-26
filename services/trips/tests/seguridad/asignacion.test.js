import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, tokenDe, USUARIOS } from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, choferB, operador, admin } = USUARIOS;
let trips;
let cliente;
let viaje;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true });
  viaje = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });
});

after(() => trips.cerrar());

async function leerViaje(id = viaje.id) {
  const { rows: [fila] } = await trips.base.query('SELECT estado, chofer_id, version FROM viajes WHERE id = $1', [id]);
  return fila;
}

async function estadosDeOfertas() {
  const { rows } = await trips.base.query('SELECT chofer_id, estado FROM ofertas ORDER BY orden, chofer_id');
  return rows.map((fila) => [fila.chofer_id, fila.estado]);
}

async function verificarSinCambios() {
  assert.deepEqual(await leerViaje(), { estado: 'solicitado', chofer_id: null, version: viaje.version });
  assert.deepEqual(await estadosDeOfertas(), [[choferA.id, 'pendiente']]);
  const { rows: notificaciones } = await trips.base.query('SELECT id FROM notificaciones');
  assert.deepEqual(notificaciones, []);
}

test('sin token, con token inválido o vencido, aceptar y listar ofertas responden 401', async () => {
  const rutas = [['POST', `/viajes/${viaje.id}/aceptar`], ['GET', '/choferes/yo/ofertas']];

  for (const [metodo, ruta] of rutas) {
    for (const encabezados of [{}, { Authorization: 'Bearer basura' }, { Authorization: 'Basic abc' }]) {
      const respuesta = await cliente.pedir(metodo, ruta, { encabezados });
      assert.equal(respuesta.estado, 401, `${metodo} ${ruta}`);
      assert.equal(respuesta.cuerpo.error.codigo, 'NO_AUTENTICADO');
    }
  }
  await verificarSinCambios();
});

test('un pasajero, un operador o un administrador no pueden aceptar ni listar ofertas: 403', async () => {
  for (const usuario of [pasajeroA, pasajeroB, operador, admin]) {
    const token = tokenDe(usuario);
    const aceptar = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token });
    const ofertas = await cliente.pedir('GET', '/choferes/yo/ofertas', { token });

    assert.equal(aceptar.estado, 403, usuario.rol);
    assert.equal(aceptar.cuerpo.error.codigo, 'PROHIBIDO');
    assert.equal(ofertas.estado, 403, usuario.rol);
    assert.equal(ofertas.cuerpo.error.codigo, 'PROHIBIDO');
  }
  await verificarSinCambios();
});

test('un chofer sin oferta para ese viaje no puede aceptarlo: 404 como si no existiera y nada cambia', async () => {
  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferB) });

  assert.equal(respuesta.estado, 404);
  assert.equal(respuesta.cuerpo.error.codigo, 'NO_ENCONTRADO');
  await verificarSinCambios();
});

test('un chofer con oferta para otro viaje no puede aceptar este', async () => {
  const otro = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id });
  await sembrarOferta(trips.base, { viajeId: otro.id, choferId: choferB.id });

  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferB) });

  assert.equal(respuesta.cuerpo.error.codigo, 'NO_ENCONTRADO');
  assert.deepEqual(await leerViaje(), { estado: 'solicitado', chofer_id: null, version: viaje.version });
  assert.deepEqual(await leerViaje(otro.id), { estado: 'solicitado', chofer_id: null, version: otro.version });
  assert.deepEqual(await estadosDeOfertas(), [[choferA.id, 'pendiente'], [choferB.id, 'pendiente']]);
});

test('una oferta vencida o todavía en espera no se acepta: OFERTA_INVALIDA', async () => {
  await trips.base.query("UPDATE ofertas SET vence_en = now() - interval '1 second'");
  const vencida = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferB.id, estado: 'en_espera', oleada: 2, orden: 2, venceEn: null });
  const enEspera = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferB) });

  assert.deepEqual([vencida.estado, vencida.cuerpo.error.codigo], [409, 'OFERTA_INVALIDA']);
  assert.deepEqual([enEspera.estado, enEspera.cuerpo.error.codigo], [409, 'OFERTA_INVALIDA']);
  assert.equal((await leerViaje()).estado, 'solicitado');
});

test('un chofer no habilitado no puede aceptar aunque tenga la oferta: 403 CHOFER_NO_HABILITADO', async () => {
  await trips.base.query('UPDATE choferes SET habilitado = false WHERE usuario_id = $1', [choferA.id]);

  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });

  assert.equal(respuesta.estado, 403);
  assert.equal(respuesta.cuerpo.error.codigo, 'CHOFER_NO_HABILITADO');
  await verificarSinCambios();
});

test('un chofer no puede quitarle el viaje a quien ya lo tiene', async () => {
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferB.id, orden: 2 });
  const ganador = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });
  const perdedor = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferB) });

  assert.equal(ganador.estado, 200);
  assert.equal(perdedor.estado, 409);
  assert.equal(perdedor.cuerpo.error.codigo, 'VIAJE_NO_DISPONIBLE');
  assert.equal((await leerViaje()).chofer_id, choferA.id);
});

test('un viaje inexistente responde 404 y un id mal formado o con SQL responde 400', async () => {
  const token = tokenDe(choferA);

  const inexistente = await cliente.pedir('POST', `/viajes/${randomUUID()}/aceptar`, { token });
  assert.equal(inexistente.estado, 404);
  assert.equal(inexistente.cuerpo.error.codigo, 'NO_ENCONTRADO');

  for (const id of ['123', 'no-es-un-uuid', encodeURIComponent("' OR 1=1 --"), encodeURIComponent(`${viaje.id}'; DROP TABLE viajes; --`)]) {
    const respuesta = await cliente.pedir('POST', `/viajes/${id}/aceptar`, { token });
    assert.equal(respuesta.estado, 400, id);
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
  }
  await verificarSinCambios();
});

test('aceptar no admite cuerpo ni query: un campo de más, como el choferId de otro, responde 400', async () => {
  const token = tokenDe(choferA);

  const conCuerpo = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token, cuerpo: { choferId: choferB.id } });
  const conQuery = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar?choferId=${choferB.id}`, { token });

  assert.equal(conCuerpo.estado, 400);
  assert.ok(conCuerpo.cuerpo.error.detalles.some((detalle) => detalle.campo === 'body.choferId'));
  assert.equal(conQuery.estado, 400);
  assert.ok(conQuery.cuerpo.error.detalles.some((detalle) => detalle.campo === 'query.choferId'));
  await verificarSinCambios();
});

test('un __proto__ en el cuerpo de aceptar se rechaza sin contaminar Object.prototype', async () => {
  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, {
    token: tokenDe(choferA),
    cuerpo: '{"__proto__":{"esAdmin":true}}',
  });

  assert.equal(respuesta.estado, 400);
  assert.equal({}.esAdmin, undefined);
  await verificarSinCambios();
});

test('cada chofer ve solo sus propias ofertas, sin datos del pasajero ni campos de más', async () => {
  const otro = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id });
  await sembrarOferta(trips.base, { viajeId: otro.id, choferId: choferB.id });

  const propias = await cliente.pedir('GET', '/choferes/yo/ofertas', { token: tokenDe(choferA) });
  const delOtro = await cliente.pedir('GET', '/choferes/yo/ofertas', { token: tokenDe(choferB) });

  assert.equal(propias.estado, 200);
  assert.deepEqual(propias.cuerpo.items.map((oferta) => oferta.viajeId), [viaje.id]);
  assert.deepEqual(delOtro.cuerpo.items.map((oferta) => oferta.viajeId), [otro.id]);
  assert.deepEqual(Object.keys(propias.cuerpo.items[0]).sort(), ['destino', 'origen', 'precioEstimadoCent', 'venceEn', 'viajeId']);
  assert.ok(!propias.texto.includes(pasajeroA.id));
  assert.ok(!delOtro.texto.includes(pasajeroB.id));
});

test('el listado trae solo las ofertas pendientes y vigentes, no las vencidas, en espera ni de viajes cancelados', async () => {
  const cerrados = [];
  for (const estado of ['en_espera', 'vencida', 'cancelada', 'aceptada']) {
    const otro = await sembrarViaje(trips.base);
    await sembrarOferta(trips.base, { viajeId: otro.id, choferId: choferA.id, estado, venceEn: estado === 'en_espera' ? null : undefined });
    cerrados.push(otro.id);
  }
  const vencida = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: vencida.id, choferId: choferA.id, venceEn: new Date(Date.now() - 1000) });

  const respuesta = await cliente.pedir('GET', '/choferes/yo/ofertas', { token: tokenDe(choferA) });

  assert.deepEqual(respuesta.cuerpo.items.map((oferta) => oferta.viajeId), [viaje.id]);
});

test('el listado rechaza parámetros que no declara y un chofer sin ofertas recibe una lista vacía', async () => {
  const conQuery = await cliente.pedir('GET', `/choferes/yo/ofertas?choferId=${choferB.id}`, { token: tokenDe(choferA) });
  const sinPerfil = await cliente.pedir('GET', '/choferes/yo/ofertas', {
    token: tokenDe({ id: randomUUID(), rol: 'chofer' }),
  });

  assert.equal(conQuery.estado, 400);
  assert.deepEqual(sinPerfil.cuerpo, { items: [] });
});

test('los errores de aceptar no traen la pila ni mensajes de la base', async () => {
  const respuestas = [
    await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferB) }),
    await cliente.pedir('POST', `/viajes/${randomUUID()}/aceptar`, { token: tokenDe(choferA) }),
    await cliente.pedir('POST', '/viajes/x/aceptar', { token: tokenDe(choferA) }),
  ];

  for (const { cuerpo, texto } of respuestas) {
    assert.deepEqual(Object.keys(cuerpo.error).sort().filter((clave) => !['detalles', 'idCorrelacion'].includes(clave)), ['codigo', 'mensaje']);
    assert.doesNotMatch(texto, /stack|at .*\.js|relation|constraint|SELECT|pg_/i);
  }
});
