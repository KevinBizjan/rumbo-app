import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearCancelarViaje } from '../../src/dominio/casos-de-uso/cancelar-viaje.js';
import {
  ADMINISTRADOR, CHOFER, OPERADOR, OTRO_CHOFER, OTRO_PASAJERO, PASAJERO, prepararDominio, sembrarCandidato, sembrarOferta, sembrarViaje,
} from './preparar.js';

test('el pasajero dueño cancela un viaje solicitado y no necesita motivo', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);

  const cancelado = await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  assert.equal(cancelado.estado, 'cancelado_pasajero');
  assert.equal(cancelado.canceladoPor, 'pasajero');
  assert.equal(cancelado.version, viaje.version + 1);
  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'cancelado_pasajero');
});

test('el pasajero cancela mientras el chofer viene en camino y se avisa al chofer', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'chofer_en_camino' });

  const cancelado = await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  assert.equal(cancelado.estado, 'cancelado_pasajero');
  assert.equal(cancelado.choferId, CHOFER.id);
  assert.deepEqual(dominio.notificador.avisos.map((aviso) => [aviso.usuarioId, aviso.tipo]), [[CHOFER.id, 'viaje_cancelado']]);
});

test('el pasajero no puede cancelar un viaje en curso', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'en_curso' });

  await assert.rejects(dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id }), { codigo: 'TRANSICION_INVALIDA' });

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'en_curso');
});

test('el chofer asignado cancela con motivo y se avisa al pasajero', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  const cancelado = await dominio.cancelarViaje({ usuario: CHOFER, viajeId: viaje.id, motivo: 'Pinché una goma' });

  assert.equal(cancelado.estado, 'cancelado_chofer');
  assert.equal(cancelado.motivoCancelacion, 'Pinché una goma');
  assert.deepEqual(dominio.notificador.avisos.map((aviso) => aviso.usuarioId), [PASAJERO.id]);
});

test('el chofer y el operador no pueden cancelar sin motivo y el viaje queda como estaba', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  for (const usuario of [CHOFER, OPERADOR]) {
    await assert.rejects(dominio.cancelarViaje({ usuario, viajeId: viaje.id }), { codigo: 'VALIDACION_FALLIDA' }, usuario.rol);
  }

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'asignado');
  assert.deepEqual(dominio.notificador.avisos, []);
});

test('el operador cancela cualquier viaje no terminal, incluso en curso, y avisa a los dos', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'en_curso' });

  const cancelado = await dominio.cancelarViaje({ usuario: OPERADOR, viajeId: viaje.id, motivo: 'Emergencia' });

  assert.equal(cancelado.estado, 'cancelado_operador');
  assert.deepEqual(dominio.notificador.avisos.map((aviso) => aviso.usuarioId).sort(), [CHOFER.id, PASAJERO.id].sort());
});

test('un viaje sin chofer cancelado por el pasajero no avisa a nadie', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);

  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  assert.deepEqual(dominio.notificador.avisos, []);
});

test('un viaje ajeno responde NO_ENCONTRADO y no se modifica', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, ADMINISTRADOR]) {
    await assert.rejects(
      dominio.cancelarViaje({ usuario, viajeId: viaje.id, motivo: 'x' }),
      { codigo: 'NO_ENCONTRADO' },
      usuario.rol,
    );
  }

  assert.equal((await dominio.viajes.buscarPorId(viaje.id)).estado, 'asignado');
});

test('un estado terminal no se puede cancelar de nuevo', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  await assert.rejects(dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id }), { codigo: 'TRANSICION_INVALIDA' });
  await assert.rejects(
    dominio.cancelarViaje({ usuario: OPERADOR, viajeId: viaje.id, motivo: 'x' }),
    { codigo: 'TRANSICION_INVALIDA' },
  );
});

test('dos cancelaciones simultáneas: una gana y la otra recibe TRANSICION_INVALIDA', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  const resultados = await Promise.allSettled([
    dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id }),
    dominio.cancelarViaje({ usuario: CHOFER, viajeId: viaje.id, motivo: 'Me surgió algo' }),
  ]);

  assert.deepEqual(resultados.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(resultados.find((r) => r.status === 'rejected').reason.codigo, 'TRANSICION_INVALIDA');
  const final = await dominio.viajes.buscarPorId(viaje.id);
  assert.equal(final.version, viaje.version + 1);
});

test('publica un evento de estado con el snapshot del viaje cancelado', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);

  const cancelado = await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  assert.deepEqual(dominio.eventos.publicados, [{
    viajeId: viaje.id,
    evento: {
      tipo: 'estado',
      datos: {
        viajeId: viaje.id,
        estado: 'cancelado_pasajero',
        choferId: null,
        version: cancelado.version,
        actualizadoEn: cancelado.actualizadoEn.toISOString(),
      },
    },
  }]);
});

test('cancelar un viaje en búsqueda cancela sus ofertas pendientes y en espera', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await sembrarCandidato(dominio, 'c1');
  await sembrarCandidato(dominio, 'c2');
  await sembrarOferta(dominio, viaje, 'c1');
  await sembrarOferta(dominio, viaje, 'c2', { estado: 'en_espera', oleada: 2, orden: 2, venceEn: null });

  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  const ofertas = await dominio.ofertas.listarDelViaje(viaje.id);
  assert.deepEqual(ofertas.map((oferta) => oferta.estado), ['cancelada', 'cancelada']);
  assert.deepEqual(await dominio.listarOfertasDelChofer({ usuario: { id: 'c1', rol: 'chofer' } }), []);
});

test('cancelar no revive ni pisa las ofertas que ya estaban resueltas', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await sembrarCandidato(dominio, 'c1');
  await sembrarCandidato(dominio, 'c2');
  await sembrarOferta(dominio, viaje, 'c1', { estado: 'vencida' });
  await sembrarOferta(dominio, viaje, 'c2', { orden: 2 });

  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  const ofertas = await dominio.ofertas.listarDelViaje(viaje.id);
  assert.deepEqual(ofertas.map((oferta) => oferta.estado), ['vencida', 'cancelada']);
});

test('un rechazo de la cancelación no toca las ofertas', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await sembrarCandidato(dominio, 'c1');
  await sembrarOferta(dominio, viaje, 'c1');

  await assert.rejects(dominio.cancelarViaje({ usuario: OTRO_PASAJERO, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' });
  await assert.rejects(dominio.cancelarViaje({ usuario: OPERADOR, viajeId: viaje.id }), { codigo: 'VALIDACION_FALLIDA' });

  const ofertas = await dominio.ofertas.listarDelViaje(viaje.id);
  assert.deepEqual(ofertas.map((oferta) => oferta.estado), ['pendiente']);
});

test('bloquea solo el viaje: la cancelación nunca toma el bloqueo de un chofer', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });
  const bloqueos = [];
  const uow = {
    ejecutar: (trabajo) => dominio.uow.ejecutar((repositorios) => trabajo({
      ...repositorios,
      viajes: { ...repositorios.viajes, bloquearPorId: (id) => (bloqueos.push('viaje'), repositorios.viajes.bloquearPorId(id)) },
      choferes: { ...repositorios.choferes, bloquearPorId: (id) => (bloqueos.push('chofer'), repositorios.choferes.bloquearPorId(id)) },
    })),
  };
  const cancelarViaje = crearCancelarViaje({ uow, notificador: dominio.notificador, eventos: dominio.eventos, reloj: dominio.reloj });

  await cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  assert.deepEqual(bloqueos, ['viaje']);
});
