import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import {
  CENTRO, CERCA, crearCliente, levantarTrips, sembrarChofer, sembrarOferta, sembrarViaje, TARIFA, tokenDe, USUARIOS, ZONA,
} from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, choferB, operador, admin } = USUARIOS;
const CHOFER_NUEVO = '00000000-0000-4000-8000-000000000025';
let trips;
let cliente;
const comoAdmin = () => tokenDe(admin);

before(async () => {
  trips = await levantarTrips();
  cliente = crearCliente(trips.url);
});

beforeEach(() => trips.reiniciar());

after(() => trips.cerrar());

async function filaDelChofer(id) {
  const { rows: [fila] } = await trips.base.query('SELECT habilitado, disponible FROM choferes WHERE usuario_id = $1', [id]);
  return fila;
}

test('GET /choferes lista a todos con los campos documentados y filtra por habilitado', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, habilitado: true });
  await sembrarChofer(trips.base, { id: choferB.id, habilitado: false });

  const todos = await cliente.pedir('GET', '/choferes', { token: comoAdmin() });
  const habilitados = await cliente.pedir('GET', '/choferes?habilitado=true', { token: comoAdmin() });
  const noHabilitados = await cliente.pedir('GET', '/choferes?habilitado=false', { token: comoAdmin() });

  assert.equal(todos.estado, 200);
  assert.equal(todos.cuerpo.items.length, 2);
  assert.deepEqual(Object.keys(todos.cuerpo.items[0]).sort(), ['disponible', 'habilitado', 'id', 'modelo', 'nombre', 'patente']);
  assert.deepEqual(habilitados.cuerpo.items.map((c) => c.id), [choferA.id]);
  assert.deepEqual(noHabilitados.cuerpo.items.map((c) => c.id), [choferB.id]);
});

test('GET /choferes rechaza un filtro inválido y parámetros que no existen', async () => {
  for (const consulta of ['?habilitado=quizas', '?habilitado=1', '?otro=1', '?habilitado=true&habilitado=false']) {
    const respuesta = await cliente.pedir('GET', `/choferes${consulta}`, { token: comoAdmin() });
    assert.equal(respuesta.estado, 400, consulta);
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
  }
});

test('habilitar a un chofer le permite declararse disponible, y deshabilitarlo lo saca de disponibles', async () => {
  await sembrarChofer(trips.base, { id: choferB.id, habilitado: false });
  const antes = await cliente.pedir('PUT', '/choferes/yo/disponibilidad', { token: tokenDe(choferB), cuerpo: { disponible: true } });

  const habilitado = await cliente.pedir('PATCH', `/choferes/${choferB.id}/habilitacion`, { token: comoAdmin(), cuerpo: { habilitado: true } });
  const despues = await cliente.pedir('PUT', '/choferes/yo/disponibilidad', { token: tokenDe(choferB), cuerpo: { disponible: true } });
  const deshabilitado = await cliente.pedir('PATCH', `/choferes/${choferB.id}/habilitacion`, { token: comoAdmin(), cuerpo: { habilitado: false } });

  assert.equal(antes.estado, 403);
  assert.equal(antes.cuerpo.error.codigo, 'CHOFER_NO_HABILITADO');
  assert.equal(habilitado.estado, 200);
  assert.deepEqual([habilitado.cuerpo.habilitado, habilitado.cuerpo.disponible], [true, false]);
  assert.equal(despues.estado, 200);
  assert.equal(despues.cuerpo.disponible, true);
  assert.equal(deshabilitado.estado, 200);
  assert.deepEqual([deshabilitado.cuerpo.habilitado, deshabilitado.cuerpo.disponible], [false, false]);
  assert.deepEqual(await filaDelChofer(choferB.id), { habilitado: false, disponible: false });
});

test('un chofer deshabilitado con una oferta pendiente no puede aceptar el viaje', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, habilitado: true });
  const viaje = await sembrarViaje(trips.base);
  await sembrarOferta(trips.base, { viajeId: viaje.id, choferId: choferA.id });

  await cliente.pedir('PATCH', `/choferes/${choferA.id}/habilitacion`, { token: comoAdmin(), cuerpo: { habilitado: false } });
  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });

  assert.equal(respuesta.estado, 403);
  assert.equal(respuesta.cuerpo.error.codigo, 'CHOFER_NO_HABILITADO');
  const { rows: [fila] } = await trips.base.query('SELECT estado, chofer_id FROM viajes WHERE id = $1', [viaje.id]);
  assert.deepEqual(fila, { estado: 'solicitado', chofer_id: null });
});

test('cambiar la habilitación de un chofer que no existe responde 404, y un id mal formado 400', async () => {
  const inexistente = await cliente.pedir('PATCH', `/choferes/${CHOFER_NUEVO}/habilitacion`, { token: comoAdmin(), cuerpo: { habilitado: true } });
  const mal = await cliente.pedir('PATCH', '/choferes/no-es-uuid/habilitacion', { token: comoAdmin(), cuerpo: { habilitado: true } });

  assert.deepEqual([inexistente.estado, inexistente.cuerpo.error.codigo], [404, 'NO_ENCONTRADO']);
  assert.deepEqual([mal.estado, mal.cuerpo.error.codigo], [400, 'VALIDACION_FALLIDA']);
});

test('la habilitación rechaza cuerpos que no son exactamente { habilitado: boolean }', async () => {
  await sembrarChofer(trips.base, { id: choferB.id, habilitado: false });
  const cuerpos = [{}, { habilitado: 'true' }, { habilitado: 1 }, { habilitado: true, rol: 'administrador' }, { habilitado: null }, [true]];

  for (const cuerpo of cuerpos) {
    const respuesta = await cliente.pedir('PATCH', `/choferes/${choferB.id}/habilitacion`, { token: comoAdmin(), cuerpo });
    assert.equal(respuesta.estado, 400, JSON.stringify(cuerpo));
  }
  assert.equal((await filaDelChofer(choferB.id)).habilitado, false);
});

test('GET /admin/tarifa devuelve la vigente y PUT la reemplaza: la estimación usa la nueva', async () => {
  const estimar = () => cliente.pedir('POST', '/viajes/estimacion', { token: tokenDe(pasajeroA), cuerpo: { origen: CENTRO, destino: CERCA } });
  const vigente = await cliente.pedir('GET', '/admin/tarifa', { token: comoAdmin() });
  const antes = await estimar();

  const nueva = { ...TARIFA, minimaCent: antes.cuerpo.precioEstimadoCent + 5000 };
  const guardada = await cliente.pedir('PUT', '/admin/tarifa', { token: comoAdmin(), cuerpo: nueva });
  const despues = await estimar();

  assert.deepEqual(vigente.cuerpo, TARIFA);
  assert.deepEqual([guardada.estado, guardada.cuerpo], [200, nueva]);
  assert.equal(despues.cuerpo.precioEstimadoCent, antes.cuerpo.precioEstimadoCent + 5000);
  assert.deepEqual((await cliente.pedir('GET', '/admin/tarifa', { token: comoAdmin() })).cuerpo, nueva);
});

test('PUT /admin/tarifa rechaza negativos, decimales, textos, valores enormes, campos de menos o de más, y no cambia nada', async () => {
  const invalidas = [
    { ...TARIFA, baseCent: -1 },
    { ...TARIFA, porKmCent: 1.5 },
    { ...TARIFA, porMinCent: '15000' },
    { ...TARIFA, minimaCent: null },
    { ...TARIFA, distanciaMaxM: 0 },
    { ...TARIFA, baseCent: 1_000_000_001 },
    { ...TARIFA, baseCent: Number.MAX_SAFE_INTEGER },
    { ...TARIFA, extra: 1 },
    { baseCent: 1, porKmCent: 1, porMinCent: 1, minimaCent: 1 },
    {},
  ];

  for (const cuerpo of invalidas) {
    const respuesta = await cliente.pedir('PUT', '/admin/tarifa', { token: comoAdmin(), cuerpo });
    assert.equal(respuesta.estado, 400, JSON.stringify(cuerpo));
    assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
  }
  assert.deepEqual((await cliente.pedir('GET', '/admin/tarifa', { token: comoAdmin() })).cuerpo, TARIFA);
});

test('GET /admin/tarifa sin tarifa cargada responde 503 SERVICIO_NO_DISPONIBLE', async () => {
  await trips.vaciar();

  const respuesta = await cliente.pedir('GET', '/admin/tarifa', { token: comoAdmin() });

  assert.deepEqual([respuesta.estado, respuesta.cuerpo.error.codigo], [503, 'SERVICIO_NO_DISPONIBLE']);
});

test('GET /admin/zonas lista las zonas con los campos documentados', async () => {
  const respuesta = await cliente.pedir('GET', '/admin/zonas', { token: comoAdmin() });

  assert.equal(respuesta.estado, 200);
  assert.deepEqual(respuesta.cuerpo.items, [ZONA]);
});

test('PUT /admin/zonas/:id crea una zona nueva, la reemplaza al repetir y la lista', async () => {
  const id = randomUUID();
  const zona = { nombre: 'Aeropuerto', centro: { lat: -27.45, lng: -59.05 }, radioM: 3000, activa: true };

  const creada = await cliente.pedir('PUT', `/admin/zonas/${id}`, { token: comoAdmin(), cuerpo: zona });
  const reemplazada = await cliente.pedir('PUT', `/admin/zonas/${id}`, { token: comoAdmin(), cuerpo: { ...zona, radioM: 4500 } });
  const lista = await cliente.pedir('GET', '/admin/zonas', { token: comoAdmin() });

  assert.deepEqual([creada.estado, creada.cuerpo], [200, { id, ...zona }]);
  assert.equal(reemplazada.cuerpo.radioM, 4500);
  assert.deepEqual(lista.cuerpo.items.map((z) => z.nombre), ['Aeropuerto', 'Resistencia']);
  assert.equal(lista.cuerpo.items.length, 2);
});

test('PUT /admin/zonas/:id rechaza radio cero, coordenadas fuera de rango, nombre vacío, tipos erróneos y campos de más', async () => {
  const valida = { nombre: 'Centro', centro: CENTRO, radioM: 500, activa: true };
  const invalidas = [
    { ...valida, radioM: 0 },
    { ...valida, radioM: -1 },
    { ...valida, radioM: 1.5 },
    { ...valida, radioM: 1_000_001 },
    { ...valida, centro: { lat: 90.1, lng: 0 } },
    { ...valida, centro: { lat: 0, lng: -180.1 } },
    { ...valida, centro: { lat: 0 } },
    { ...valida, nombre: '   ' },
    { ...valida, nombre: 'x'.repeat(101) },
    { ...valida, activa: 'true' },
    { ...valida, extra: true },
    { nombre: 'Centro', centro: CENTRO, radioM: 500 },
  ];

  for (const cuerpo of invalidas) {
    const respuesta = await cliente.pedir('PUT', `/admin/zonas/${randomUUID()}`, { token: comoAdmin(), cuerpo });
    assert.equal(respuesta.estado, 400, JSON.stringify(cuerpo));
  }
  const idMalo = await cliente.pedir('PUT', '/admin/zonas/no-es-uuid', { token: comoAdmin(), cuerpo: valida });
  assert.equal(idMalo.estado, 400);
  assert.equal((await cliente.pedir('GET', '/admin/zonas', { token: comoAdmin() })).cuerpo.items.length, 1);
});

test('al desactivar la única zona, estimar responde FUERA_DE_ZONA; al reactivarla vuelve a cotizar', async () => {
  const estimar = () => cliente.pedir('POST', '/viajes/estimacion', { token: tokenDe(pasajeroA), cuerpo: { origen: CENTRO, destino: CERCA } });
  const { id, ...resto } = ZONA;

  assert.equal((await estimar()).estado, 200);
  await cliente.pedir('PUT', `/admin/zonas/${id}`, { token: comoAdmin(), cuerpo: { ...resto, activa: false } });
  const fuera = await estimar();
  await cliente.pedir('PUT', `/admin/zonas/${id}`, { token: comoAdmin(), cuerpo: { ...resto, activa: true } });

  assert.deepEqual([fuera.estado, fuera.cuerpo.error.codigo], [422, 'FUERA_DE_ZONA']);
  assert.equal((await estimar()).estado, 200);
});

test('solo el administrador usa los endpoints de administración: los demás reciben 403', async () => {
  const llamadas = [
    ['GET', '/choferes'],
    ['PATCH', `/choferes/${choferA.id}/habilitacion`, { habilitado: true }],
    ['GET', '/admin/tarifa'],
    ['PUT', '/admin/tarifa', TARIFA],
    ['GET', '/admin/zonas'],
    ['PUT', `/admin/zonas/${ZONA.id}`, { nombre: 'Hackeada', centro: CENTRO, radioM: 1, activa: false }],
  ];

  for (const usuario of [pasajeroA, pasajeroB, choferA, operador]) {
    for (const [metodo, ruta, cuerpo] of llamadas) {
      const respuesta = await cliente.pedir(metodo, ruta, { token: tokenDe(usuario), cuerpo });
      assert.equal(respuesta.estado, 403, `${usuario.rol} ${metodo} ${ruta}`);
      assert.equal(respuesta.cuerpo.error.codigo, 'PROHIBIDO');
    }
  }
  assert.deepEqual((await cliente.pedir('GET', '/admin/tarifa', { token: comoAdmin() })).cuerpo, TARIFA);
  assert.equal((await cliente.pedir('GET', '/admin/zonas', { token: comoAdmin() })).cuerpo.items[0].nombre, ZONA.nombre);
});

test('GET /operador/viajes lista los viajes abiertos con el pasajero y filtra por estado', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const solicitado = await sembrarViaje(trips.base);
  const asignado = await sembrarViaje(trips.base, { pasajeroId: pasajeroB.id, choferId: choferA.id, hasta: 'asignado' });
  const cancelado = await sembrarViaje(trips.base);
  await cliente.pedir('POST', `/viajes/${cancelado.id}/cancelar`, { token: tokenDe(pasajeroA), cuerpo: {} });

  const todos = await cliente.pedir('GET', '/operador/viajes', { token: tokenDe(operador) });
  const soloAsignados = await cliente.pedir('GET', '/operador/viajes?estado=asignado', { token: tokenDe(operador) });

  assert.equal(todos.estado, 200);
  assert.deepEqual(todos.cuerpo.items.map((v) => v.id).sort(), [solicitado.id, asignado.id].sort());
  assert.ok(todos.cuerpo.items.every((v) => typeof v.pasajeroId === 'string'));
  assert.deepEqual(soloAsignados.cuerpo.items.map((v) => v.id), [asignado.id]);
});

test('GET /operador/viajes rechaza estados terminales o desconocidos y parámetros de más', async () => {
  for (const consulta of ['?estado=finalizado', '?estado=cancelado_pasajero', '?estado=inventado', '?limite=5']) {
    const respuesta = await cliente.pedir('GET', `/operador/viajes${consulta}`, { token: tokenDe(operador) });
    assert.equal(respuesta.estado, 400, consulta);
  }
});
