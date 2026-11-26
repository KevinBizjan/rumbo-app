import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Oferta } from '../../src/dominio/oferta.js';
import { ADMINISTRADOR, CHOFER, OPERADOR, OTRO_CHOFER, OTRO_PASAJERO, PASAJERO, prepararDominio, sembrarViaje } from './preparar.js';

async function ofrecer(dominio, viaje, choferId, { estado = 'pendiente', segundos = 20 } = {}) {
  const venceEn = new Date(dominio.reloj.ahora().getTime() + segundos * 1000);
  await dominio.ofertas.crear(new Oferta({
    id: randomUUID(), viajeId: viaje.id, choferId, orden: 1, oleada: 1, estado, venceEn, creadoEn: dominio.reloj.ahora(), respondidaEn: null,
  }));
}

test('el pasajero dueño, el chofer asignado y el operador ven el viaje completo', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  for (const usuario of [PASAJERO, CHOFER, OPERADOR]) {
    const resultado = await dominio.obtenerViaje({ usuario, viajeId: viaje.id });
    assert.equal(resultado.vista, 'completa', usuario.rol);
    assert.equal(resultado.viaje.id, viaje.id);
  }
});

test('un pasajero ajeno, un chofer sin relación y un administrador reciben NO_ENCONTRADO', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'asignado' });

  for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, ADMINISTRADOR]) {
    await assert.rejects(dominio.obtenerViaje({ usuario, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' }, usuario.rol);
  }
});

test('un viaje que no existe da el mismo NO_ENCONTRADO que uno ajeno', async () => {
  const { obtenerViaje } = prepararDominio();

  await assert.rejects(obtenerViaje({ usuario: PASAJERO, viajeId: randomUUID() }), { codigo: 'NO_ENCONTRADO' });
});

test('un chofer con una oferta vigente ve el viaje en vista de oferta', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await ofrecer(dominio, viaje, OTRO_CHOFER.id);

  const resultado = await dominio.obtenerViaje({ usuario: OTRO_CHOFER, viajeId: viaje.id });

  assert.equal(resultado.vista, 'oferta');
});

test('una oferta vencida, cancelada o en espera no da acceso al viaje', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio);
  await ofrecer(dominio, viaje, OTRO_CHOFER.id, { segundos: -1 });

  await assert.rejects(dominio.obtenerViaje({ usuario: OTRO_CHOFER, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' });

  const enEspera = prepararDominio();
  const otro = await sembrarViaje(enEspera);
  await ofrecer(enEspera, otro, OTRO_CHOFER.id, { estado: 'en_espera' });
  await assert.rejects(enEspera.obtenerViaje({ usuario: OTRO_CHOFER, viajeId: otro.id }), { codigo: 'NO_ENCONTRADO' });
});

async function sembrarFinalizado(dominio) {
  const viaje = await sembrarViaje(dominio, { estado: 'en_curso' });
  await dominio.finalizarViaje({ usuario: CHOFER, viajeId: viaje.id });
  return viaje;
}

test('el pasajero dueño y el chofer asignado reciben el cobro de un viaje finalizado', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarFinalizado(dominio);

  for (const usuario of [PASAJERO, CHOFER]) {
    const { cobro } = await dominio.obtenerViaje({ usuario, viajeId: viaje.id });
    assert.equal(cobro.viajeId, viaje.id, usuario.rol);
    assert.equal(cobro.estado, 'aprobado', usuario.rol);
    assert.equal(cobro.montoCent, (await dominio.viajes.buscarPorId(viaje.id)).precioFinalCent, usuario.rol);
  }
});

test('el operador ve el viaje finalizado pero no el cobro', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarFinalizado(dominio);

  const resultado = await dominio.obtenerViaje({ usuario: OPERADOR, viajeId: viaje.id });

  assert.equal(resultado.vista, 'completa');
  assert.equal(resultado.cobro, null);
});

test('un viaje que todavía no finalizó no trae cobro', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarViaje(dominio, { estado: 'en_curso' });

  const { cobro } = await dominio.obtenerViaje({ usuario: PASAJERO, viajeId: viaje.id });

  assert.equal(cobro, null);
});

test('un pasajero ajeno no llega al cobro de un viaje finalizado: recibe NO_ENCONTRADO', async () => {
  const dominio = prepararDominio();
  const viaje = await sembrarFinalizado(dominio);

  await assert.rejects(dominio.obtenerViaje({ usuario: OTRO_PASAJERO, viajeId: viaje.id }), { codigo: 'NO_ENCONTRADO' });
});
