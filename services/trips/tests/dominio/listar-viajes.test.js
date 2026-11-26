import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CHOFER, OPERADOR, OTRO_CHOFER, OTRO_PASAJERO, PASAJERO, prepararDominio, sembrarOferta, sembrarViaje,
} from './preparar.js';

const UN_SEGUNDO = 1000;

async function sembrarSerie(dominio, cantidad, datos = {}) {
  const viajes = [];
  for (let i = 0; i < cantidad; i += 1) {
    viajes.push(await sembrarViaje(dominio, datos));
    dominio.reloj.avanzar(UN_SEGUNDO);
  }
  return viajes;
}

const ids = (viajes) => viajes.map((viaje) => viaje.id);

test('el pasajero ve solo sus viajes, del más nuevo al más viejo', async () => {
  const dominio = prepararDominio();
  const propios = await sembrarSerie(dominio, 3, { pasajeroId: PASAJERO.id, estado: 'solicitado' });
  await sembrarSerie(dominio, 2, { pasajeroId: OTRO_PASAJERO.id });

  const { items, siguiente } = await dominio.listarMisViajes({ usuario: PASAJERO });

  assert.deepEqual(ids(items), ids(propios).reverse());
  assert.equal(siguiente, null);
});

test('el chofer ve los viajes que tiene asignados y no aquellos que solo se le ofrecieron', async () => {
  const dominio = prepararDominio();
  const asignado = await sembrarViaje(dominio, { estado: 'asignado', choferId: CHOFER.id });
  dominio.reloj.avanzar(UN_SEGUNDO);
  const soloOfrecido = await sembrarViaje(dominio, { pasajeroId: OTRO_PASAJERO.id });
  await sembrarOferta(dominio, soloOfrecido, CHOFER.id);

  const propios = await dominio.listarMisViajes({ usuario: CHOFER });
  const ajenos = await dominio.listarMisViajes({ usuario: OTRO_CHOFER });

  assert.deepEqual(ids(propios.items), [asignado.id]);
  assert.deepEqual(ajenos.items, []);
});

test('filtra por estado', async () => {
  const dominio = prepararDominio();
  const [solicitado] = await sembrarSerie(dominio, 1, { estado: 'solicitado' });
  const cancelado = await sembrarViaje(dominio);
  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: cancelado.id });

  const soloCancelados = await dominio.listarMisViajes({ usuario: PASAJERO, estado: 'cancelado_pasajero' });
  const soloSolicitados = await dominio.listarMisViajes({ usuario: PASAJERO, estado: 'solicitado' });

  assert.deepEqual(ids(soloCancelados.items), [cancelado.id]);
  assert.deepEqual(ids(soloSolicitados.items), [solicitado.id]);
});

test('pagina con cursor sin repetir ni saltear viajes', async () => {
  const dominio = prepararDominio();
  const viajes = await sembrarSerie(dominio, 5);

  const primera = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 2 });
  const segunda = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 2, desde: primera.siguiente });
  const tercera = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 2, desde: segunda.siguiente });

  assert.deepEqual([primera.items.length, segunda.items.length, tercera.items.length], [2, 2, 1]);
  assert.notEqual(primera.siguiente, null);
  assert.notEqual(segunda.siguiente, null);
  assert.equal(tercera.siguiente, null);
  assert.deepEqual(ids([...primera.items, ...segunda.items, ...tercera.items]), ids(viajes).reverse());
});

test('una página justa no deja un cursor que apunte a una página vacía', async () => {
  const dominio = prepararDominio();
  await sembrarSerie(dominio, 4);

  const primera = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 2 });
  const segunda = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 2, desde: primera.siguiente });

  assert.equal(segunda.items.length, 2);
  assert.equal(segunda.siguiente, null);
});

test('un viaje nuevo entre dos pedidos no corre la página siguiente', async () => {
  const dominio = prepararDominio();
  const viajes = await sembrarSerie(dominio, 4);
  const primera = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 2 });

  await sembrarViaje(dominio);
  const segunda = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 2, desde: primera.siguiente });

  assert.deepEqual(ids(segunda.items), ids(viajes).reverse().slice(2));
});

test('viajes creados en el mismo instante se ordenan por id y cada uno aparece una sola vez', async () => {
  const dominio = prepararDominio();
  const viajes = [];
  for (let i = 0; i < 5; i += 1) viajes.push(await sembrarViaje(dominio));

  const vistos = [];
  let desde = null;
  do {
    const pagina = await dominio.listarMisViajes({ usuario: PASAJERO, limite: 1, desde });
    vistos.push(...ids(pagina.items));
    desde = pagina.siguiente;
  } while (desde);

  assert.deepEqual([...vistos].sort(), ids(viajes).sort());
  assert.equal(new Set(vistos).size, 5);
});

test('rechaza un límite que no es un entero entre 1 y 100', async () => {
  const dominio = prepararDominio();

  for (const limite of [0, -1, 101, 1.5, Number.NaN, '5']) {
    await assert.rejects(dominio.listarMisViajes({ usuario: PASAJERO, limite }), { codigo: 'VALIDACION_FALLIDA' }, String(limite));
  }
  assert.deepEqual((await dominio.listarMisViajes({ usuario: PASAJERO, limite: 100 })).items, []);
});

test('el operador ve los viajes que no terminaron y puede filtrar por estado', async () => {
  const dominio = prepararDominio();
  const solicitado = await sembrarViaje(dominio);
  const enCurso = await sembrarViaje(dominio, { estado: 'en_curso' });
  const cancelado = await sembrarViaje(dominio, { pasajeroId: OTRO_PASAJERO.id });
  await dominio.cancelarViaje({ usuario: OPERADOR, viajeId: cancelado.id, motivo: 'prueba' });

  const todos = await dominio.listarViajesEnCurso();
  const soloEnCurso = await dominio.listarViajesEnCurso({ estado: 'en_curso' });

  assert.deepEqual(ids(todos).sort(), [solicitado.id, enCurso.id].sort());
  assert.deepEqual(ids(soloEnCurso), [enCurso.id]);
});

test('la lista del operador tiene un tope de 200 viajes', async () => {
  const dominio = prepararDominio();
  for (let i = 0; i < 201; i += 1) await sembrarViaje(dominio, { pasajeroId: `pasajero-${i}` });

  assert.equal((await dominio.listarViajesEnCurso()).length, 200);
});
