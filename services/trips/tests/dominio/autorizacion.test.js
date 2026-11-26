import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  esParticipante, puedeCancelar, puedeOperarComoChofer, puedeSeguir, puedeVerEventos, puedeVerViaje, vistaDelViaje,
} from '../../src/dominio/autorizacion.js';
import { ESTADOS_ACTIVOS, ESTADOS_NO_TERMINALES, ESTADOS_TERMINALES } from '../../src/dominio/estados.js';
import { Oferta } from '../../src/dominio/oferta.js';
import { Viaje } from '../../src/dominio/viaje.js';
import { ADMINISTRADOR, AHORA, CENTRO, CERCA, CHOFER, OPERADOR, OTRO_CHOFER, OTRO_PASAJERO, PASAJERO } from './preparar.js';

function viajeEn(estado, { choferId = CHOFER.id } = {}) {
  const viaje = Viaje.solicitar({
    pasajeroId: PASAJERO.id,
    origen: CENTRO,
    destino: CERCA,
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
    ahora: AHORA,
  });
  return Object.assign(viaje, { estado, choferId: ESTADOS_ACTIVOS.includes(estado) || estado === 'finalizado' ? choferId : null });
}

function ofertaPara(choferId, { estado = 'pendiente', segundos = 20 } = {}) {
  return new Oferta({
    id: 'oferta-1',
    viajeId: 'viaje-1',
    choferId,
    orden: 1,
    oleada: 1,
    estado,
    venceEn: new Date(AHORA.getTime() + segundos * 1000),
    creadoEn: AHORA,
    respondidaEn: null,
  });
}

test('solo participan el pasajero dueño y el chofer asignado; ningún otro rol', () => {
  const viaje = viajeEn('asignado');

  assert.equal(esParticipante(PASAJERO, viaje), true);
  assert.equal(esParticipante(CHOFER, viaje), true);
  for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, OPERADOR, ADMINISTRADOR]) {
    assert.equal(esParticipante(usuario, viaje), false, `${usuario.rol} ${usuario.id}`);
  }
});

test('un pasajero y un chofer con el mismo id que el viaje pero otro rol no participan', () => {
  const viaje = viajeEn('asignado');

  assert.equal(esParticipante({ id: CHOFER.id, rol: 'pasajero' }, viaje), false);
  assert.equal(esParticipante({ id: PASAJERO.id, rol: 'chofer' }, viaje), false);
});

test('el operador ve cualquier viaje completo y el administrador ninguno', () => {
  const viaje = viajeEn('solicitado');

  assert.equal(vistaDelViaje(OPERADOR, viaje, { oferta: null, ahora: AHORA }), 'completa');
  assert.equal(vistaDelViaje(ADMINISTRADOR, viaje, { oferta: null, ahora: AHORA }), null);
  assert.equal(puedeVerViaje(OPERADOR, viaje, { oferta: null, ahora: AHORA }), true);
  assert.equal(puedeVerViaje(ADMINISTRADOR, viaje, { oferta: null, ahora: AHORA }), false);
});

test('los participantes ven el viaje completo', () => {
  const viaje = viajeEn('en_curso');

  assert.equal(vistaDelViaje(PASAJERO, viaje, { oferta: null, ahora: AHORA }), 'completa');
  assert.equal(vistaDelViaje(CHOFER, viaje, { oferta: null, ahora: AHORA }), 'completa');
});

test('un chofer con una oferta vigente ve el viaje sin el pasajero; vencida, resuelta o ajena no ve nada', () => {
  const viaje = viajeEn('solicitado');

  assert.equal(vistaDelViaje(OTRO_CHOFER, viaje, { oferta: ofertaPara(OTRO_CHOFER.id), ahora: AHORA }), 'oferta');
  assert.equal(vistaDelViaje(OTRO_CHOFER, viaje, { oferta: ofertaPara(OTRO_CHOFER.id, { segundos: -1 }), ahora: AHORA }), null);
  assert.equal(vistaDelViaje(OTRO_CHOFER, viaje, { oferta: ofertaPara(OTRO_CHOFER.id, { estado: 'aceptada' }), ahora: AHORA }), null);
  assert.equal(vistaDelViaje(OTRO_CHOFER, viaje, { oferta: null, ahora: AHORA }), null);
});

test('una oferta no da vista a quien no es chofer', () => {
  const viaje = viajeEn('solicitado');

  assert.equal(vistaDelViaje(OTRO_PASAJERO, viaje, { oferta: ofertaPara(OTRO_PASAJERO.id), ahora: AHORA }), null);
});

test('cancelan el pasajero dueño, el chofer asignado y el operador', () => {
  const viaje = viajeEn('asignado');

  for (const usuario of [PASAJERO, CHOFER, OPERADOR]) assert.equal(puedeCancelar(usuario, viaje), true, usuario.rol);
  for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, ADMINISTRADOR]) assert.equal(puedeCancelar(usuario, viaje), false, usuario.rol);
});

test('en camino, iniciar y finalizar son solo del chofer asignado', () => {
  const viaje = viajeEn('chofer_en_camino');

  assert.equal(puedeOperarComoChofer(CHOFER, viaje), true);
  for (const usuario of [OTRO_CHOFER, PASAJERO, OPERADOR, ADMINISTRADOR, { id: CHOFER.id, rol: 'pasajero' }]) {
    assert.equal(puedeOperarComoChofer(usuario, viaje), false, `${usuario.rol} ${usuario.id}`);
  }
});

test('se sigue un viaje solo mientras está activo, y solo lo siguen sus participantes', () => {
  for (const estado of ESTADOS_ACTIVOS) {
    const viaje = viajeEn(estado);
    assert.equal(puedeSeguir(PASAJERO, viaje), true, estado);
    assert.equal(puedeSeguir(CHOFER, viaje), true, estado);
    for (const usuario of [OTRO_PASAJERO, OTRO_CHOFER, OPERADOR, ADMINISTRADOR]) {
      assert.equal(puedeSeguir(usuario, viaje), false, `${estado} ${usuario.rol}`);
    }
  }
  for (const estado of ['programado', 'solicitado', ...ESTADOS_TERMINALES]) {
    const viaje = viajeEn(estado);
    assert.equal(puedeSeguir(PASAJERO, viaje), false, estado);
    assert.equal(puedeSeguir(CHOFER, viaje), false, estado);
  }
});

test('los eventos los ven los participantes en cualquier estado, también el terminal', () => {
  for (const estado of [...ESTADOS_NO_TERMINALES, ...ESTADOS_TERMINALES]) {
    const viaje = viajeEn(estado);
    assert.equal(puedeVerEventos(PASAJERO, viaje), true, estado);
    assert.equal(puedeVerEventos(OTRO_PASAJERO, viaje), false, estado);
    assert.equal(puedeVerEventos(OPERADOR, viaje), false, estado);
  }
});
