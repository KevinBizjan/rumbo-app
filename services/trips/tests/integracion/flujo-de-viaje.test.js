import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { calcularTarifa } from '../../src/dominio/tarifa.js';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearCobroMemoria } from '../../src/infra/memoria/cobro-memoria.js';
import { crearNotificadorMemoria } from '../../src/infra/memoria/notificador-memoria.js';
import {
  CENTRO, CERCA, crearCliente, LEJOS, levantarTrips, MUY_LEJOS_DEL_CENTRO, sembrarChofer, sembrarViaje, tokenDe, ubicarChofer, USUARIOS,
} from '../ayudas.js';

const TARIFA = { baseCent: 150000, porKmCent: 90000, porMinCent: 15000, minimaCent: 200000, distanciaMaxM: 50000 };
const { pasajeroA, choferA, choferB, operador } = USUARIOS;
const pasajero = tokenDe(pasajeroA);
const chofer = tokenDe(choferA);
let trips;
let cliente;
let pasarela;
let ubicaciones;

before(async () => {
  pasarela = crearCobroMemoria();
  ubicaciones = crearClienteUbicacionesMemoria();
  trips = await levantarTrips({ externos: { pasarela, ubicaciones } });
  cliente = crearCliente(trips.url);
});

beforeEach(async () => {
  await trips.reiniciar();
  pasarela.recuperar();
  pasarela.cobros.length = 0;
});

after(() => trips.cerrar());

async function contar(tabla) {
  const { rows: [{ cantidad }] } = await trips.base.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
  return cantidad;
}

async function estadoEnBase(viajeId) {
  const { rows: [fila] } = await trips.base.query(
    'SELECT estado, precio_final_cent, base_tarifa_final FROM viajes WHERE id = $1',
    [viajeId],
  );
  return fila;
}

test('estimar, solicitar, aceptar la oferta, ir en camino, iniciar y finalizar con cobro', async () => {
  await sembrarChofer(trips.base, { id: choferA.id, disponible: true });
  ubicarChofer(ubicaciones, choferA.id);

  const estimacion = await cliente.pedir('POST', '/viajes/estimacion', { token: pasajero, cuerpo: { origen: CENTRO, destino: CERCA } });
  assert.equal(estimacion.estado, 200);
  assert.deepEqual(Object.keys(estimacion.cuerpo).sort(), ['distanciaM', 'duracionS', 'precioEstimadoCent']);

  const solicitud = await cliente.pedir('POST', '/viajes', { token: pasajero, cuerpo: { origen: CENTRO, destino: CERCA } });
  assert.equal(solicitud.estado, 201);
  assert.equal(solicitud.cuerpo.estado, 'solicitado');
  assert.equal(solicitud.cuerpo.pasajeroId, pasajeroA.id);
  assert.equal(solicitud.cuerpo.precioEstimadoCent, estimacion.cuerpo.precioEstimadoCent);
  const viajeId = solicitud.cuerpo.id;

  const ofertas = await cliente.pedir('GET', '/choferes/yo/ofertas', { token: chofer });
  assert.deepEqual(ofertas.cuerpo.items.map((oferta) => oferta.viajeId), [viajeId]);

  const aceptado = await cliente.pedir('POST', `/viajes/${viajeId}/aceptar`, { token: chofer });
  assert.equal(aceptado.estado, 200);
  assert.equal(aceptado.cuerpo.estado, 'asignado');
  assert.equal(aceptado.cuerpo.choferId, choferA.id);

  const enCamino = await cliente.pedir('POST', `/viajes/${viajeId}/en-camino`, { token: chofer });
  assert.equal(enCamino.estado, 200);
  assert.equal(enCamino.cuerpo.estado, 'chofer_en_camino');

  const iniciado = await cliente.pedir('POST', `/viajes/${viajeId}/iniciar`, { token: chofer });
  assert.equal(iniciado.estado, 200);
  assert.equal(iniciado.cuerpo.estado, 'en_curso');

  ubicaciones.fijarRecorrido(choferA.id, 2500);
  const finalizado = await cliente.pedir('POST', `/viajes/${viajeId}/finalizar`, { token: chofer });
  assert.equal(finalizado.estado, 200);
  const { cuerpo } = finalizado;
  assert.equal(cuerpo.estado, 'finalizado');
  assert.equal(cuerpo.baseTarifaFinal, 'recorrido_real');
  assert.equal(cuerpo.distanciaRealM, 2500);
  assert.equal(cuerpo.precioFinalCent, calcularTarifa(TARIFA, { distanciaM: 2500, duracionS: cuerpo.duracionRealS }));
  assert.equal(cuerpo.cobro.montoCent, cuerpo.precioFinalCent);
  assert.equal(cuerpo.cobro.estado, 'aprobado');

  assert.equal(await contar('cobros'), 1);
  const { rows: [cobro] } = await trips.base.query('SELECT viaje_id, monto_cent FROM cobros');
  assert.deepEqual([cobro.viaje_id, cobro.monto_cent], [viajeId, cuerpo.precioFinalCent]);
  assert.equal((await estadoEnBase(viajeId)).estado, 'finalizado');

  const consulta = await cliente.pedir('GET', `/viajes/${viajeId}`, { token: pasajero });
  assert.equal(consulta.cuerpo.estado, 'finalizado');
  assert.equal(consulta.cuerpo.precioFinalCent, cuerpo.precioFinalCent);
});

test('el pasajero y el chofer reciben el cobro al consultar el viaje finalizado; el operador y un ajeno no', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  const finalizado = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: chofer });

  for (const [rol, token] of [['pasajero', pasajero], ['chofer', chofer]]) {
    const consulta = await cliente.pedir('GET', `/viajes/${viaje.id}`, { token });
    assert.equal(consulta.estado, 200, rol);
    assert.deepEqual(consulta.cuerpo.cobro, finalizado.cuerpo.cobro, rol);
    assert.deepEqual(Object.keys(consulta.cuerpo.cobro).sort(), ['creadoEn', 'estado', 'id', 'montoCent', 'referencia'], rol);
  }

  const delOperador = await cliente.pedir('GET', `/viajes/${viaje.id}`, { token: tokenDe(operador) });
  assert.equal(delOperador.estado, 200);
  assert.equal('cobro' in delOperador.cuerpo, false);

  const ajeno = await cliente.pedir('GET', `/viajes/${viaje.id}`, { token: tokenDe(USUARIOS.pasajeroB) });
  assert.equal(ajeno.estado, 404);
  assert.equal(JSON.stringify(ajeno.cuerpo).includes(finalizado.cuerpo.cobro.referencia), false);
});

test('un viaje en curso no trae cobro', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const enCurso = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });

  const consulta = await cliente.pedir('GET', `/viajes/${enCurso.id}`, { token: pasajero });

  assert.equal(consulta.estado, 200);
  assert.equal('cobro' in consulta.cuerpo, false);
});

test('si location no devuelve el recorrido se cobra la estimación y queda marcado', async () => {
  await sembrarChofer(trips.base, { id: choferB.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferB.id, hasta: 'en_curso' });

  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: tokenDe(choferB) });

  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.cuerpo.baseTarifaFinal, 'estimacion');
  assert.equal(respuesta.cuerpo.precioFinalCent, viaje.precioEstimadoCent);
  assert.equal(respuesta.cuerpo.distanciaRealM, null);
  assert.equal(respuesta.cuerpo.cobro.montoCent, viaje.precioEstimadoCent);
});

test('con la pasarela caída responde 503, el viaje sigue en curso y no hay cobro; el reintento cobra', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });
  pasarela.caer();

  const fallida = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: chofer });

  assert.equal(fallida.estado, 503);
  assert.equal(fallida.cuerpo.error.codigo, 'SERVICIO_NO_DISPONIBLE');
  assert.deepEqual(await estadoEnBase(viaje.id), { estado: 'en_curso', precio_final_cent: null, base_tarifa_final: null });
  assert.equal(await contar('cobros'), 0);
  assert.ok(trips.lineasDeLog.some((linea) => linea.includes('Error no controlado')));

  pasarela.recuperar();
  const reintento = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: chofer });

  assert.equal(reintento.estado, 200);
  assert.equal(await contar('cobros'), 1);
});

test('finalizar dos veces cobra una vez y la segunda responde 409', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });

  const primera = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: chofer });
  const segunda = await cliente.pedir('POST', `/viajes/${viaje.id}/finalizar`, { token: chofer });

  assert.equal(primera.estado, 200);
  assert.equal(segunda.estado, 409);
  assert.equal(segunda.cuerpo.error.codigo, 'TRANSICION_INVALIDA');
  assert.equal(await contar('cobros'), 1);
});

test('las transiciones fuera de orden responden 409 sin cambiar el viaje', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });

  for (const accion of ['iniciar', 'finalizar']) {
    const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/${accion}`, { token: chofer });
    assert.equal(respuesta.estado, 409, accion);
    assert.equal(respuesta.cuerpo.error.codigo, 'TRANSICION_INVALIDA', accion);
  }

  assert.equal((await estadoEnBase(viaje.id)).estado, 'asignado');
  assert.equal(await contar('cobros'), 0);
});

test('el pasajero cancela un viaje asignado y el chofer recibe la notificación', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'asignado' });

  const respuesta = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: pasajero, cuerpo: {} });

  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.cuerpo.estado, 'cancelado_pasajero');
  assert.equal(respuesta.cuerpo.canceladoPor, 'pasajero');
  const { rows } = await trips.base.query('SELECT usuario_id, viaje_id, tipo FROM notificaciones');
  assert.deepEqual(rows, [{ usuario_id: choferA.id, viaje_id: viaje.id, tipo: 'viaje_cancelado' }]);
});

test('el operador cancela un viaje en curso con motivo y se avisa al pasajero y al chofer', async () => {
  await sembrarChofer(trips.base, { id: choferA.id });
  const viaje = await sembrarViaje(trips.base, { choferId: choferA.id, hasta: 'en_curso' });

  const sinMotivo = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(operador), cuerpo: {} });
  const conMotivo = await cliente.pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: tokenDe(operador), cuerpo: { motivo: 'Emergencia' } });

  assert.equal(sinMotivo.estado, 400);
  assert.equal(conMotivo.estado, 200);
  assert.equal(conMotivo.cuerpo.estado, 'cancelado_operador');
  assert.equal(conMotivo.cuerpo.motivoCancelacion, 'Emergencia');
  const { rows } = await trips.base.query('SELECT usuario_id FROM notificaciones ORDER BY usuario_id');
  assert.deepEqual(rows.map((fila) => fila.usuario_id), [pasajeroA.id, choferA.id].sort());
});

test('el chofer completa su perfil, no puede ponerse disponible sin habilitación y sí con ella', async () => {
  const perfil = await cliente.pedir('PUT', '/choferes/yo/perfil', {
    token: chofer,
    cuerpo: { nombre: 'Ana Pérez', patente: 'AB123CD', modelo: 'Toyota Etios' },
  });
  assert.equal(perfil.estado, 200);
  assert.deepEqual(perfil.cuerpo, {
    id: choferA.id, nombre: 'Ana Pérez', patente: 'AB123CD', modelo: 'Toyota Etios', habilitado: false, disponible: false,
  });

  const sinHabilitar = await cliente.pedir('PUT', '/choferes/yo/disponibilidad', { token: chofer, cuerpo: { disponible: true } });
  assert.equal(sinHabilitar.estado, 403);
  assert.equal(sinHabilitar.cuerpo.error.codigo, 'CHOFER_NO_HABILITADO');

  await trips.base.query('UPDATE choferes SET habilitado = true WHERE usuario_id = $1', [choferA.id]);
  const disponible = await cliente.pedir('PUT', '/choferes/yo/disponibilidad', { token: chofer, cuerpo: { disponible: true } });
  assert.equal(disponible.estado, 200);
  assert.equal(disponible.cuerpo.disponible, true);

  const actualizado = await cliente.pedir('PUT', '/choferes/yo/perfil', {
    token: chofer,
    cuerpo: { nombre: 'Ana Pérez', patente: 'ZZ999ZZ', modelo: 'Toyota Etios' },
  });
  assert.deepEqual([actualizado.cuerpo.patente, actualizado.cuerpo.habilitado, actualizado.cuerpo.disponible], ['ZZ999ZZ', true, true]);
});

test('cambiar la disponibilidad sin haber cargado el perfil responde 404', async () => {
  const respuesta = await cliente.pedir('PUT', '/choferes/yo/disponibilidad', { token: chofer, cuerpo: { disponible: true } });

  assert.equal(respuesta.estado, 404);
});

test('la estimación y la solicitud rechazan origen igual al destino, fuera de zona y sobre el máximo', async () => {
  const casos = [
    [{ origen: CENTRO, destino: CENTRO }, 'ORIGEN_IGUAL_DESTINO'],
    [{ origen: LEJOS, destino: CENTRO }, 'FUERA_DE_ZONA'],
    [{ origen: CENTRO, destino: MUY_LEJOS_DEL_CENTRO }, 'VIAJE_EXCEDE_MAXIMO'],
  ];

  for (const [cuerpo, codigo] of casos) {
    for (const ruta of ['/viajes/estimacion', '/viajes']) {
      const respuesta = await cliente.pedir('POST', ruta, { token: pasajero, cuerpo });
      assert.equal(respuesta.estado, 422, `${ruta} ${codigo}`);
      assert.equal(respuesta.cuerpo.error.codigo, codigo, `${ruta} ${codigo}`);
    }
  }

  assert.equal(await contar('viajes'), 0);
});

test('desactivar la única zona hace que estimar responda FUERA_DE_ZONA', async () => {
  await trips.base.query('UPDATE zonas SET activa = false');

  const respuesta = await cliente.pedir('POST', '/viajes/estimacion', { token: pasajero, cuerpo: { origen: CENTRO, destino: CERCA } });

  assert.equal(respuesta.estado, 422);
  assert.equal(respuesta.cuerpo.error.codigo, 'FUERA_DE_ZONA');
});

test('reemplazar el notificador por uno en memoria solo cambia la composición', async () => {
  const notificador = crearNotificadorMemoria();
  const otro = await levantarTrips({ externos: { notificador } });
  await otro.reiniciar();
  try {
    await sembrarChofer(otro.base, { id: choferA.id });
    const viaje = await sembrarViaje(otro.base, { choferId: choferA.id, hasta: 'asignado' });

    const respuesta = await crearCliente(otro.url).pedir('POST', `/viajes/${viaje.id}/cancelar`, { token: pasajero, cuerpo: {} });

    assert.equal(respuesta.estado, 200);
    assert.deepEqual(notificador.avisos.map((aviso) => aviso.usuarioId), [choferA.id]);
    const { rows: [{ cantidad }] } = await otro.base.query('SELECT count(*)::int AS cantidad FROM notificaciones');
    assert.equal(cantidad, 0);
  } finally {
    await otro.cerrar();
  }
});
