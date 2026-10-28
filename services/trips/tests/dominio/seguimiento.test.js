import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { ESTADOS_ACTIVOS } from '../../src/dominio/estados.js';
import {
  ADMINISTRADOR, CENTRO, CHOFER, OPERADOR, OTRO_CHOFER, OTRO_PASAJERO, PASAJERO, prepararDominio, sembrarChofer, sembrarViaje,
} from './preparar.js';

async function viajeConChofer(dominio, estado = 'chofer_en_camino') {
  await sembrarChofer(dominio);
  return sembrarViaje(dominio, { estado });
}

function fijarPosicion(dominio, choferId = CHOFER.id) {
  dominio.ubicaciones.fijarPosicion(choferId, { lat: CENTRO.lat, lng: CENTRO.lng, actualizadoEn: dominio.reloj.ahora() });
}

test('el pasajero y el chofer asignado reciben el chofer y su posición mientras el viaje está activo', async () => {
  for (const estado of ESTADOS_ACTIVOS) {
    const dominio = prepararDominio();
    const viaje = await viajeConChofer(dominio, estado);
    fijarPosicion(dominio);

    for (const usuario of [PASAJERO, CHOFER]) {
      const seguimiento = await dominio.obtenerSeguimiento({ usuario, viajeId: viaje.id });
      assert.equal(seguimiento.viaje.estado, estado);
      assert.equal(seguimiento.chofer.usuarioId, CHOFER.id);
      assert.deepEqual([seguimiento.posicion.lat, seguimiento.posicion.lng], [CENTRO.lat, CENTRO.lng]);
    }
  }
});

test('un pasajero ajeno, un chofer sin relación, el operador y el administrador no obtienen nada y ni se consulta la posición', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConChofer(dominio);
  fijarPosicion(dominio);
  let consultas = 0;
  const original = dominio.ubicaciones.obtenerPosicion;
  dominio.ubicaciones.obtenerPosicion = async (choferId) => {
    consultas += 1;
    return original(choferId);
  };

  for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, OPERADOR, ADMINISTRADOR]) {
    await assert.rejects(dominio.obtenerSeguimiento({ usuario, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' }, usuario.rol);
  }

  assert.equal(consultas, 0);
});

test('un viaje que no existe da el mismo NO_ENCONTRADO que uno ajeno', async () => {
  const dominio = prepararDominio();

  await assert.rejects(dominio.obtenerSeguimiento({ usuario: PASAJERO, viajeId: randomUUID() }), { codigo: 'NO_ENCONTRADO' });
});

test('un viaje que todavía busca chofer o que ya terminó no se sigue', async () => {
  const dominio = prepararDominio();
  const buscando = await sembrarViaje(dominio);
  await assert.rejects(dominio.obtenerSeguimiento({ usuario: PASAJERO, viajeId: buscando.id }), { codigo: 'NO_ENCONTRADO' });

  const enCurso = await viajeConChofer(dominio, 'en_curso');
  await dominio.finalizarViaje({ usuario: CHOFER, viajeId: enCurso.id });

  for (const usuario of [PASAJERO, CHOFER]) {
    await assert.rejects(dominio.obtenerSeguimiento({ usuario, viajeId: enCurso.id }), { codigo: 'NO_ENCONTRADO' }, usuario.rol);
  }
});

test('un viaje cancelado deja de seguirse', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConChofer(dominio, 'asignado');
  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  await assert.rejects(dominio.obtenerSeguimiento({ usuario: PASAJERO, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' });
});

test('si location no responde o no hay posición vigente, la posición es null y lo demás se devuelve igual', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConChofer(dominio);
  fijarPosicion(dominio);
  dominio.ubicaciones.caer();

  const sinLocation = await dominio.obtenerSeguimiento({ usuario: PASAJERO, viajeId: viaje.id });
  const otroViaje = prepararDominio();
  const sinPosicion = await otroViaje.obtenerSeguimiento({ usuario: PASAJERO, viajeId: (await viajeConChofer(otroViaje)).id });

  assert.equal(sinLocation.posicion, null);
  assert.equal(sinLocation.chofer.usuarioId, CHOFER.id);
  assert.equal(sinPosicion.posicion, null);
});

test('la posición que se devuelve es la del chofer asignado y no la de otro', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConChofer(dominio);
  dominio.ubicaciones.fijarPosicion(OTRO_CHOFER.id, { lat: 10, lng: 10, actualizadoEn: dominio.reloj.ahora() });
  fijarPosicion(dominio);

  const { posicion } = await dominio.obtenerSeguimiento({ usuario: PASAJERO, viajeId: viaje.id });

  assert.deepEqual([posicion.lat, posicion.lng], [CENTRO.lat, CENTRO.lng]);
});

test('los eventos los autoriza el dueño y el chofer asignado, también con el viaje terminado', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConChofer(dominio, 'asignado');
  await dominio.cancelarViaje({ usuario: PASAJERO, viajeId: viaje.id });

  for (const usuario of [PASAJERO, CHOFER]) {
    const autorizado = await dominio.autorizarEventos({ usuario, viajeId: viaje.id });
    assert.equal(autorizado.estado, 'cancelado_pasajero');
  }
});

test('los eventos de un viaje ajeno o inexistente dan NO_ENCONTRADO', async () => {
  const dominio = prepararDominio();
  const viaje = await viajeConChofer(dominio);

  for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, OPERADOR, ADMINISTRADOR]) {
    await assert.rejects(dominio.autorizarEventos({ usuario, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' }, usuario.rol);
  }
  await assert.rejects(dominio.autorizarEventos({ usuario: PASAJERO, viajeId: randomUUID() }), { codigo: 'NO_ENCONTRADO' });
});
