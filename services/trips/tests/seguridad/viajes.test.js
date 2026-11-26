import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { Oferta } from '../../src/dominio/oferta.js';
import { crearRepositorioOfertasPg } from '../../src/infra/db/repositorio-ofertas-pg.js';
import {
  CENTRO, CERCA, crearCliente, firmarToken, levantarTrips, sembrarChofer, sembrarViaje, tokenDe, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, choferB, operador, admin } = USUARIOS;
const CUERPO_VIAJE = { origen: CENTRO, destino: CERCA };
const PERFIL = { nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios' };
let trips;
let cliente;
let viaje;

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id });
  await sembrarChofer(trips.base, { id: choferB.id });
  viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });
});

after(() => trips.cerrar());

async function leerViaje(id = viaje.id) {
  const { rows: [fila] } = await trips.base.query('SELECT estado, version, motivo_cancelacion FROM viajes WHERE id = $1', [id]);
  return fila;
}

async function contar(tabla) {
  const { rows: [{ cantidad }] } = await trips.base.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
  return cantidad;
}

function rutasProtegidas() {
  return [
    ['POST', '/viajes/estimacion', CUERPO_VIAJE],
    ['POST', '/viajes', CUERPO_VIAJE],
    ['GET', `/viajes/${viaje.id}`],
    ['POST', `/viajes/${viaje.id}/cancelar`, {}],
    ['POST', `/viajes/${viaje.id}/en-camino`],
    ['POST', `/viajes/${viaje.id}/iniciar`],
    ['POST', `/viajes/${viaje.id}/finalizar`],
    ['PUT', '/choferes/yo/perfil', PERFIL],
    ['PUT', '/choferes/yo/disponibilidad', { disponible: true }],
  ];
}

test('sin token o con un token mal formado todas las rutas responden 401', async () => {
  for (const [metodo, ruta, cuerpo] of rutasProtegidas()) {
    for (const token of [undefined, 'basura', '']) {
      const respuesta = await cliente.pedir(metodo, ruta, { cuerpo, encabezados: token === undefined ? {} : { Authorization: `Bearer ${token}` } });
      assert.equal(respuesta.estado, 401, `${metodo} ${ruta} con ${JSON.stringify(token)}`);
      assert.equal(respuesta.cuerpo.error.codigo, 'NO_AUTENTICADO');
    }
  }
});

test('un token alg none, vencido o firmado con otra clave se rechaza con 401', async () => {
  const codificar = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 300;
  const tokens = {
    'alg none': `${codificar({ alg: 'none', typ: 'JWT' })}.${codificar({ sub: pasajeroA.id, rol: 'pasajero', exp })}.`,
    vencido: firmarToken(pasajeroA, { expiraEnS: -60 }),
    'otra clave': firmarToken(pasajeroA, { secreto: randomBytes(32).toString('hex') }),
    'rol inexistente': firmarToken({ id: pasajeroA.id, rol: 'superusuario' }),
    'sub que no es uuid': firmarToken({ id: 'no-soy-un-uuid', rol: 'pasajero' }),
  };

  for (const [caso, token] of Object.entries(tokens)) {
    const respuesta = await cliente.pedir('GET', `/viajes/${viaje.id}`, { token });
    assert.equal(respuesta.estado, 401, caso);
  }
});

test('un rol que no corresponde al endpoint responde 403 y no cambia nada', async () => {
  const casos = [
    [choferA, 'POST', '/viajes/estimacion', CUERPO_VIAJE],
    [choferA, 'POST', '/viajes', CUERPO_VIAJE],
    [operador, 'POST', '/viajes', CUERPO_VIAJE],
    [admin, 'POST', '/viajes', CUERPO_VIAJE],
    [pasajeroA, 'PUT', '/choferes/yo/perfil', PERFIL],
    [pasajeroA, 'PUT', '/choferes/yo/disponibilidad', { disponible: true }],
    [pasajeroA, 'POST', () => `/viajes/${viaje.id}/en-camino`],
    [pasajeroA, 'POST', () => `/viajes/${viaje.id}/iniciar`],
    [pasajeroA, 'POST', () => `/viajes/${viaje.id}/finalizar`],
    [operador, 'POST', () => `/viajes/${viaje.id}/en-camino`],
    [operador, 'POST', () => `/viajes/${viaje.id}/finalizar`],
    [operador, 'PUT', '/choferes/yo/perfil', PERFIL],
    [admin, 'GET', () => `/viajes/${viaje.id}`],
    [admin, 'POST', () => `/viajes/${viaje.id}/cancelar`, { motivo: 'x' }],
  ];

  for (const [usuario, metodo, ruta, cuerpo] of casos) {
    const destino = typeof ruta === 'function' ? ruta() : ruta;
    const respuesta = await cliente.pedir(metodo, destino, { token: tokenDe(usuario), cuerpo });
    assert.equal(respuesta.estado, 403, `${usuario.rol} ${metodo} ${destino}`);
    assert.equal(respuesta.cuerpo.error.codigo, 'PROHIBIDO');
  }

  assert.equal((await leerViaje()).estado, 'asignado');
  assert.equal(await contar('cobros'), 0);
});

test('un recurso ajeno responde 404, igual que uno inexistente, y no se modifica', async () => {
  const inexistente = randomUUID();
  const intentos = [
    [pasajeroB, 'GET', ''],
    [pasajeroB, 'POST', '/cancelar', {}],
    [choferB, 'GET', ''],
    [choferB, 'POST', '/cancelar', { motivo: 'x' }],
    [choferB, 'POST', '/en-camino'],
    [choferB, 'POST', '/iniciar'],
    [choferB, 'POST', '/finalizar'],
  ];

  for (const [usuario, metodo, sufijo, cuerpo] of intentos) {
    const token = tokenDe(usuario);
    const ajeno = await cliente.pedir(metodo, `/viajes/${viaje.id}${sufijo}`, { token, cuerpo });
    const ninguno = await cliente.pedir(metodo, `/viajes/${inexistente}${sufijo}`, { token, cuerpo });

    assert.equal(ajeno.estado, 404, `${usuario.rol} ${metodo} ${sufijo}`);
    assert.equal(ninguno.estado, 404);
    assert.deepEqual(
      { codigo: ajeno.cuerpo.error.codigo, mensaje: ajeno.cuerpo.error.mensaje },
      { codigo: ninguno.cuerpo.error.codigo, mensaje: ninguno.cuerpo.error.mensaje },
    );
  }

  assert.deepEqual(await leerViaje(), { estado: 'asignado', version: viaje.version, motivo_cancelacion: null });
  assert.equal(await contar('notificaciones'), 0);
});

test('el pasajero dueño y el chofer asignado ven su viaje y el operador cualquiera', async () => {
  for (const usuario of [pasajeroA, choferA, operador]) {
    const respuesta = await cliente.pedir('GET', `/viajes/${viaje.id}`, { token: tokenDe(usuario) });
    assert.equal(respuesta.estado, 200, usuario.rol);
    assert.equal(respuesta.cuerpo.id, viaje.id);
  }
});

test('un chofer con una oferta vigente ve el viaje sin el pasajero y con la oferta vencida recibe 404', async () => {
  const solicitado = await sembrarViaje(trips.base, { pasajeroId: pasajeroA.id });
  const ofertas = crearRepositorioOfertasPg(trips.base);
  const oferta = (cambios) => new Oferta({
    id: randomUUID(), viajeId: solicitado.id, choferId: choferB.id, orden: 1, oleada: 1, estado: 'pendiente',
    venceEn: new Date(Date.now() + 20_000), creadoEn: new Date(), respondidaEn: null, ...cambios,
  });
  await ofertas.crear(oferta());

  const vigente = await cliente.pedir('GET', `/viajes/${solicitado.id}`, { token: tokenDe(choferB) });

  assert.equal(vigente.estado, 200);
  assert.equal('pasajeroId' in vigente.cuerpo, false);
  assert.deepEqual(vigente.cuerpo.origen, CENTRO);
  assert.deepEqual(vigente.cuerpo.destino, CERCA);

  await trips.base.query("UPDATE ofertas SET vence_en = now() - interval '1 second'");
  const vencida = await cliente.pedir('GET', `/viajes/${solicitado.id}`, { token: tokenDe(choferB) });
  assert.equal(vencida.estado, 404);
});

test('un campo no declarado responde 400 con el campo en los detalles y no tiene efecto', async () => {
  const casos = [
    ['POST', '/viajes', { ...CUERPO_VIAJE, pasajeroId: pasajeroB.id }, 'body.pasajeroId', pasajeroA],
    ['POST', '/viajes', { origen: { ...CENTRO, altitud: 3 }, destino: CERCA }, 'body.origen.altitud', pasajeroA],
    ['POST', '/viajes/estimacion', { ...CUERPO_VIAJE, precioEstimadoCent: 1 }, 'body.precioEstimadoCent', pasajeroA],
    ['POST', () => `/viajes/${viaje.id}/cancelar`, { estado: 'cancelado_operador' }, 'body.estado', pasajeroA],
    ['PUT', '/choferes/yo/perfil', { ...PERFIL, habilitado: true }, 'body.habilitado', choferA],
    ['PUT', '/choferes/yo/disponibilidad', { disponible: true, habilitado: true }, 'body.habilitado', choferA],
    ['POST', () => `/viajes/${viaje.id}/en-camino`, { choferId: choferB.id }, 'body.choferId', choferA],
  ];

  for (const [metodo, ruta, cuerpo, campo, usuario] of casos) {
    const destino = typeof ruta === 'function' ? ruta() : ruta;
    const respuesta = await cliente.pedir(metodo, destino, { token: tokenDe(usuario), cuerpo });
    assert.equal(respuesta.estado, 400, `${metodo} ${destino}`);
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
    assert.ok(respuesta.cuerpo.error.detalles.some((detalle) => detalle.campo === campo), campo);
  }

  const { rows: [{ habilitado }] } = await trips.base.query('SELECT habilitado FROM choferes WHERE usuario_id = $1', [choferA.id]);
  assert.equal(habilitado, true);
  assert.equal((await leerViaje()).estado, 'asignado');
  assert.equal(await contar('viajes'), 1);
});

test('los valores fuera de rango, los tipos equivocados y los ids mal formados responden 400', async () => {
  const pasajero = tokenDe(pasajeroA);
  const chofer = tokenDe(choferA);
  const casos = [
    ['POST', '/viajes', pasajero, { origen: { lat: 90.0001, lng: 0 }, destino: CERCA }],
    ['POST', '/viajes', pasajero, { origen: { lat: 0, lng: -180.0001 }, destino: CERCA }],
    ['POST', '/viajes', pasajero, { origen: { lat: '1', lng: 2 }, destino: CERCA }],
    ['POST', '/viajes', pasajero, { origen: CENTRO }],
    ['POST', '/viajes', pasajero, { origen: null, destino: CERCA }],
    ['POST', '/viajes', pasajero, []],
    ['POST', `/viajes/${viaje.id}/cancelar`, pasajero, { motivo: 'x'.repeat(501) }],
    ['POST', `/viajes/${viaje.id}/cancelar`, pasajero, { motivo: 5 }],
    ['POST', '/viajes/123/cancelar', pasajero, {}],
    ['GET', '/viajes/no-es-un-uuid', pasajero],
    ['GET', `/viajes/${viaje.id}?extra=1`, pasajero],
    ['PUT', '/choferes/yo/perfil', chofer, { ...PERFIL, nombre: 'n'.repeat(101) }],
    ['PUT', '/choferes/yo/perfil', chofer, { ...PERFIL, patente: '   ' }],
    ['PUT', '/choferes/yo/perfil', chofer, { nombre: 'Ana' }],
    ['PUT', '/choferes/yo/disponibilidad', chofer, { disponible: 'true' }],
    ['PUT', '/choferes/yo/disponibilidad', chofer, {}],
  ];

  for (const [metodo, ruta, token, cuerpo] of casos) {
    const respuesta = await cliente.pedir(metodo, ruta, { token, cuerpo });
    assert.equal(respuesta.estado, 400, `${metodo} ${ruta} ${JSON.stringify(cuerpo)}`);
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
  }
});

test('las coordenadas en el borde del rango pasan la validación y las decide la zona', async () => {
  const respuesta = await cliente.pedir('POST', '/viajes/estimacion', {
    token: tokenDe(pasajeroA),
    cuerpo: { origen: { lat: 90, lng: 180 }, destino: CERCA },
  });

  assert.equal(respuesta.estado, 422);
  assert.equal(respuesta.cuerpo.error.codigo, 'FUERA_DE_ZONA');
});

test('__proto__ y constructor.prototype se rechazan sin contaminar Object.prototype', async () => {
  const cargas = [
    ['POST', '/viajes', pasajeroA, '{"origen":{"lat":-27.45,"lng":-58.98},"destino":{"lat":-27.46,"lng":-58.97},"__proto__":{"esAdmin":true}}'],
    ['POST', '/viajes', pasajeroA, '{"origen":{"lat":-27.45,"lng":-58.98,"__proto__":{"esAdmin":true}},"destino":{"lat":-27.46,"lng":-58.97}}'],
    ['POST', '/viajes', pasajeroA, '{"origen":{"lat":-27.45,"lng":-58.98},"destino":{"lat":-27.46,"lng":-58.97},"constructor":{"prototype":{"esAdmin":true}}}'],
    ['PUT', '/choferes/yo/perfil', choferA, '{"nombre":"Ana","patente":"AB123CD","modelo":"Etios","__proto__":{"esAdmin":true}}'],
    ['POST', `/viajes/${viaje.id}/cancelar`, pasajeroA, '{"constructor":{"prototype":{"esAdmin":true}}}'],
  ];

  for (const [metodo, ruta, usuario, cuerpo] of cargas) {
    const respuesta = await cliente.pedir(metodo, ruta, { token: tokenDe(usuario), cuerpo });
    assert.equal(respuesta.estado, 400, `${metodo} ${ruta}`);
  }

  assert.equal({}.esAdmin, undefined);
  assert.equal(Object.prototype.esAdmin, undefined);
  assert.equal(await contar('viajes'), 1);
});

test('una inyección SQL en el motivo, el perfil o el id no tiene efecto y se guarda como texto', async () => {
  const carga = "'); DROP TABLE viajes; --";
  const cancelado = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(operador), cuerpo: { motivo: carga } });
  const perfil = await cliente.pedir('PUT', '/choferes/yo/perfil', {
    token: tokenDe(choferB),
    cuerpo: { nombre: "Robert'); DROP TABLE choferes; --", patente: "' OR '1'='1", modelo: carga },
  });
  const porId = await cliente.pedir('GET', "/viajes/1' OR '1'='1", { token: tokenDe(pasajeroA) });

  assert.equal(cancelado.estado, 200);
  assert.equal((await leerViaje()).motivo_cancelacion, carga);
  assert.equal(perfil.estado, 200);
  assert.equal(perfil.cuerpo.nombre, "Robert'); DROP TABLE choferes; --");
  assert.equal(porId.estado, 400);
  assert.equal(await contar('viajes'), 1);
  assert.equal(await contar('choferes'), 2);
});

test('la respuesta del viaje solo trae los campos documentados y los errores no traen la pila', async () => {
  const respuesta = await cliente.pedir('GET', `/viajes/${viaje.id}`, { token: tokenDe(pasajeroA) });
  const error = await cliente.pedir('GET', `/viajes/${randomUUID()}`, { token: tokenDe(pasajeroA) });

  assert.deepEqual(Object.keys(respuesta.cuerpo).sort(), [
    'asignadoEn', 'baseTarifaFinal', 'canceladoPor', 'choferId', 'creadoEn', 'destino', 'distanciaEstM', 'distanciaRealM',
    'duracionEstS', 'duracionRealS', 'estado', 'finalizadoEn', 'id', 'motivoCancelacion', 'origen', 'pasajeroId',
    'precioEstimadoCent', 'precioFinalCent', 'programadoPara', 'version',
  ]);
  assert.deepEqual(Object.keys(error.cuerpo.error).sort(), ['codigo', 'idCorrelacion', 'mensaje']);
  assert.ok(!error.texto.includes('stack'));
  assert.ok(!error.texto.includes('node_modules'));
});

test('un cuerpo de más de 100 kb responde 413', async () => {
  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, {
    token: tokenDe(pasajeroA),
    cuerpo: { motivo: 'x'.repeat(150_000) },
  });

  assert.equal(respuesta.estado, 413);
  assert.equal(respuesta.cuerpo.error.codigo, 'CUERPO_DEMASIADO_GRANDE');
});

test('el token no aparece en ningún log', async () => {
  const token = tokenDe(pasajeroA);
  await cliente.pedir('GET', `/viajes/${viaje.id}`, { token });
  await cliente.pedir('POST', '/viajes', { token, cuerpo: CUERPO_VIAJE });

  assert.ok(trips.lineasDeLog.length > 0);
  for (const linea of trips.lineasDeLog) assert.ok(!linea.includes(token), linea);
});
