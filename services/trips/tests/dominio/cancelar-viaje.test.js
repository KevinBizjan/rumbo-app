import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADMINISTRADOR, CHOFER, OPERADOR, OTRO_CHOFER, OTRO_PASAJERO, PASAJERO, prepararDominio, sembrarViaje } from './preparar.js';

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
