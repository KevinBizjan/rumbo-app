import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import {
  CENTRO, CERCA, crearCliente, esperarHasta, levantarTrips, sembrarChofer, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const { pasajeroA, pasajeroB, choferA, choferB, operador } = USUARIOS;
const UN_MINUTO = 60_000;
const ubicaciones = crearClienteUbicacionesMemoria();
const reloj = crearRelojManual(new Date());
let trips;
let cliente;

before(async () => {
  trips = await levantarTrips({ externos: { ubicaciones, reloj }, variables: { WORKER_INTERVALO_MS: '20' } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  await sembrarChofer(trips.base, { id: choferB.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id);
});

after(() => trips.cerrar());

const en = (minutos) => new Date(reloj.ahora().getTime() + minutos * UN_MINUTO);
const avanzar = (minutos) => reloj.avanzar(minutos * UN_MINUTO);
const agendar = (cuerpo, opciones = {}) => cliente.pedir('POST', '/viajes/programados', { token: tokenDe(pasajeroA), cuerpo, ...opciones });
const datos = (minutos = 120) => ({ origen: CENTRO, destino: CERCA, programadoPara: en(minutos).toISOString() });

async function filaDelViaje(id) {
  const { rows: [fila] } = await trips.base.query(
    `SELECT estado, chofer_id, programado_para, busqueda_desde, busqueda_iniciada_en, lower(ventana) AS ventana_inicio, upper(ventana) AS ventana_fin
     FROM viajes WHERE id = $1`,
    [id],
  );
  return fila;
}

test('agendar responde 201 con el viaje programado, sin chofer, y guarda cuándo empieza la búsqueda', async () => {
  const respuesta = await agendar(datos(120));

  assert.equal(respuesta.estado, 201);
  assert.equal(respuesta.cuerpo.estado, 'programado');
  assert.equal(respuesta.cuerpo.choferId, null);
  assert.equal(respuesta.cuerpo.pasajeroId, pasajeroA.id);
  assert.equal(respuesta.cuerpo.programadoPara, en(120).toISOString());
  assert.ok(respuesta.cuerpo.precioEstimadoCent > 0);
  const fila = await filaDelViaje(respuesta.cuerpo.id);
  assert.equal(fila.busqueda_desde.getTime(), en(120 - trips.config.programacion.antelacionMin).getTime());
  assert.equal(fila.busqueda_iniciada_en, null);
});

test('acepta una hora con desfase horario y la guarda como el mismo instante', async () => {
  const instante = en(180);
  const horaLocal = new Date(instante.getTime() - 3 * 60 * UN_MINUTO).toISOString().replace('Z', '-03:00');

  const respuesta = await agendar({ ...datos(), programadoPara: horaLocal });

  assert.equal(respuesta.estado, 201);
  assert.equal(respuesta.cuerpo.programadoPara, instante.toISOString());
  assert.equal((await filaDelViaje(respuesta.cuerpo.id)).programado_para.getTime(), instante.getTime());
});

test('repetir la misma Idempotency-Key devuelve el mismo viaje y no crea otro', async () => {
  const encabezados = { 'Idempotency-Key': 'agenda-0001-prueba' };

  const primera = await agendar(datos(), { encabezados });
  const segunda = await agendar(datos(), { encabezados });
  const otra = await agendar(datos());

  assert.equal(primera.estado, 201);
  assert.deepEqual(segunda.cuerpo, primera.cuerpo);
  assert.notEqual(otra.cuerpo.id, primera.cuerpo.id);
  const { rows: [{ cantidad }] } = await trips.base.query('SELECT count(*)::int AS cantidad FROM viajes');
  assert.equal(cantidad, 2);
});

test('aplica las validaciones de la estimación: origen fuera de zona responde 422 FUERA_DE_ZONA', async () => {
  const respuesta = await agendar({ ...datos(), origen: { lat: -26.0, lng: -58.9867 } });

  assert.deepEqual([respuesta.estado, respuesta.cuerpo.error.codigo], [422, 'FUERA_DE_ZONA']);
});

test('antes de la hora de búsqueda nadie recibe ofertas; a su hora, el chofer cercano recibe la oferta y la acepta', async () => {
  const { cuerpo: viaje } = await agendar(datos(120));
  const ofertas = () => cliente.pedir('GET', '/choferes/yo/ofertas', { token: tokenDe(choferA) });

  avanzar(120 - trips.config.programacion.antelacionMin - 1);
  assert.equal(await trips.casosDeUso.iniciarBusquedaProgramados(), 0);
  assert.deepEqual((await ofertas()).cuerpo.items, []);

  avanzar(1);
  assert.equal(await trips.casosDeUso.iniciarBusquedaProgramados(), 1);
  const recibidas = (await ofertas()).cuerpo.items;
  assert.deepEqual(recibidas.map((oferta) => oferta.viajeId), [viaje.id]);
  assert.equal((await filaDelViaje(viaje.id)).estado, 'programado');

  const aceptada = await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });
  assert.equal(aceptada.estado, 200);
  assert.equal(aceptada.cuerpo.estado, 'asignado');
  assert.equal(aceptada.cuerpo.choferId, choferA.id);
  const fila = await filaDelViaje(viaje.id);
  const hora = new Date(viaje.programadoPara).getTime();
  const margenMs = trips.config.margenVentanaMin * UN_MINUTO;
  assert.equal(fila.ventana_inicio.getTime(), hora - margenMs);
  assert.equal(fila.ventana_fin.getTime(), hora + viaje.duracionEstS * 1000 + margenMs);
});

test('el chofer solo puede salir desde PROGRAMADO_INICIO_ANTICIPACION_MIN antes de la hora, y después sigue el ciclo normal', async () => {
  const { cuerpo: viaje } = await agendar(datos(120));
  avanzar(120 - trips.config.programacion.antelacionMin);
  await trips.casosDeUso.iniciarBusquedaProgramados();
  await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });
  const inicio = trips.config.programacion.inicioAnticipacionMin;
  const salir = () => cliente.pedir('POST', `/viajes/${viaje.id}/en-camino`, { token: tokenDe(choferA) });

  const temprano = await salir();
  avanzar(trips.config.programacion.antelacionMin - inicio - 1);
  const casi = await salir();
  avanzar(1);
  const aTiempo = await salir();
  const iniciado = await cliente.pedir('POST', `/viajes/${viaje.id}/iniciar`, { token: tokenDe(choferA) });
  const finalizado = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferA) });

  for (const rechazo of [temprano, casi]) assert.deepEqual([rechazo.estado, rechazo.cuerpo.error.codigo], [409, 'TRANSICION_INVALIDA']);
  assert.deepEqual([aTiempo.estado, aTiempo.cuerpo.estado], [200, 'chofer_en_camino']);
  assert.equal(iniciado.cuerpo.estado, 'en_curso');
  assert.equal(finalizado.cuerpo.estado, 'finalizado');
  assert.equal(finalizado.cuerpo.cobro.estado, 'aprobado');
});

test('sin choferes disponibles el pasajero se entera a la hora de búsqueda, con la antelación configurada', async () => {
  await trips.base.query('UPDATE choferes SET disponible = false');
  const { cuerpo: viaje } = await agendar(datos(120));
  avanzar(120 - trips.config.programacion.antelacionMin);

  await trips.casosDeUso.iniciarBusquedaProgramados();

  assert.equal((await filaDelViaje(viaje.id)).estado, 'sin_choferes_disponibles');
  const propias = await cliente.pedir('GET', '/notificaciones', { token: tokenDe(pasajeroA) });
  assert.equal(propias.estado, 200);
  assert.equal(propias.cuerpo.items.length, 1);
  const [aviso] = propias.cuerpo.items;
  assert.deepEqual(Object.keys(aviso).sort(), ['creadoEn', 'id', 'leida', 'mensaje', 'tipo', 'viajeId']);
  assert.deepEqual([aviso.tipo, aviso.viajeId, aviso.leida], ['sin_choferes_disponibles', viaje.id, false]);
  assert.match(aviso.mensaje, /viaje programado/);
  const faltanMs = new Date(viaje.programadoPara).getTime() - reloj.ahora().getTime();
  assert.ok(faltanMs >= trips.config.programacion.antelacionMin * UN_MINUTO);
});

test('GET /notificaciones devuelve solo las propias', async () => {
  await trips.base.query('UPDATE choferes SET disponible = false');
  await agendar(datos(120));
  avanzar(120 - trips.config.programacion.antelacionMin);
  await trips.casosDeUso.iniciarBusquedaProgramados();

  const ajenas = await cliente.pedir('GET', '/notificaciones', { token: tokenDe(pasajeroB) });
  const delChofer = await cliente.pedir('GET', '/notificaciones', { token: tokenDe(choferA) });
  const sinPermiso = await cliente.pedir('GET', '/notificaciones', { token: tokenDe(operador) });

  assert.deepEqual(ajenas.cuerpo.items, []);
  assert.deepEqual(delChofer.cuerpo.items, []);
  assert.equal(sinPermiso.estado, 403);
  assert.equal((await cliente.pedir('GET', '/notificaciones')).estado, 401);
});

test('el pasajero cancela su programado antes de que empiece la búsqueda y no se busca chofer', async () => {
  const { cuerpo: viaje } = await agendar(datos(120));

  const cancelado = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(pasajeroA), cuerpo: {} });
  avanzar(120);
  const procesados = await trips.casosDeUso.iniciarBusquedaProgramados();

  assert.equal(cancelado.cuerpo.estado, 'cancelado_pasajero');
  assert.equal(procesados, 0);
  const { rows } = await trips.base.query('SELECT 1 FROM ofertas WHERE viaje_id = $1', [viaje.id]);
  assert.equal(rows.length, 0);
});

test('el pasajero cancela su programado ya asignado y el chofer queda libre', async () => {
  const { cuerpo: viaje } = await agendar(datos(120));
  avanzar(120 - trips.config.programacion.antelacionMin);
  await trips.casosDeUso.iniciarBusquedaProgramados();
  await cliente.pedir('POST', `/viajes/${viaje.id}/aceptar`, { token: tokenDe(choferA) });

  const cancelado = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(pasajeroA), cuerpo: {} });

  assert.equal(cancelado.cuerpo.estado, 'cancelado_pasajero');
  const { rows } = await trips.base.query("SELECT 1 FROM viajes WHERE chofer_id = $1 AND estado IN ('asignado', 'chofer_en_camino', 'en_curso')", [choferA.id]);
  assert.equal(rows.length, 0);
  const notificadas = await cliente.pedir('GET', '/notificaciones', { token: tokenDe(choferA) });
  assert.ok(notificadas.cuerpo.items.some((aviso) => aviso.tipo === 'viaje_cancelado'));
});

test('el operador ve los programados abiertos y el historial del pasajero los incluye', async () => {
  const { cuerpo: viaje } = await agendar(datos(120));

  const delOperador = await cliente.pedir('GET', '/operador/viajes?estado=programado', { token: tokenDe(operador) });
  const historial = await cliente.pedir('GET', '/viajes?estado=programado', { token: tokenDe(pasajeroA) });

  assert.deepEqual(delOperador.cuerpo.items.map((v) => v.id), [viaje.id]);
  assert.deepEqual(historial.cuerpo.items.map((v) => v.id), [viaje.id]);
  assert.equal(historial.cuerpo.items[0].programadoPara, viaje.programadoPara);
});

test('el worker de programados arranca la búsqueda solo, cuando llega la hora', async () => {
  const { cuerpo: viaje } = await agendar(datos(120));
  const [, workerProgramados] = trips.workers;
  workerProgramados.iniciar();
  try {
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal((await filaDelViaje(viaje.id)).busqueda_iniciada_en, null, 'todavía no es la hora');

    avanzar(120 - trips.config.programacion.antelacionMin);
    await esperarHasta(async () => (await filaDelViaje(viaje.id)).busqueda_iniciada_en !== null);
  } finally {
    await workerProgramados.detener();
  }

  const { rows } = await trips.base.query("SELECT chofer_id, estado FROM ofertas WHERE viaje_id = $1", [viaje.id]);
  assert.deepEqual(rows, [{ chofer_id: choferA.id, estado: 'pendiente' }]);
});
