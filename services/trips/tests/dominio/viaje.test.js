import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chofer } from '../../src/dominio/chofer.js';
import { Viaje } from '../../src/dominio/viaje.js';

const AHORA = new Date('2026-10-01T12:00:00.000Z');
const PROGRAMADO_PARA = new Date('2026-10-01T18:00:00.000Z');
const ESTIMACION = { distanciaM: 3000, duracionS: 360, precioEstimadoCent: 420000 };
const ORIGEN = { lat: -27.4512, lng: -58.9867 };
const DESTINO = { lat: -27.4612, lng: -58.9767 };
const CHOFER = new Chofer({ usuarioId: 'chofer-1', nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios', habilitado: true, disponible: true });
const ESTADOS = [
  'programado', 'solicitado', 'asignado', 'chofer_en_camino', 'en_curso', 'finalizado',
  'cancelado_pasajero', 'cancelado_chofer', 'cancelado_operador', 'sin_choferes_disponibles',
];

function viajeEn(estado, cambios = {}) {
  const viaje = Viaje.solicitar({ pasajeroId: 'pasajero-1', origen: ORIGEN, destino: DESTINO, estimacion: ESTIMACION, ahora: AHORA });
  const conChofer = ['asignado', 'chofer_en_camino', 'en_curso', 'finalizado', 'cancelado_chofer'].includes(estado);
  return Object.assign(viaje, {
    estado,
    programadoPara: estado === 'programado' ? PROGRAMADO_PARA : null,
    choferId: conChofer ? CHOFER.usuarioId : null,
    ...cambios,
  });
}

const ACCIONES = {
  asignar: (viaje) => viaje.asignar({ chofer: CHOFER, margenMin: 10, ahora: AHORA }),
  marcarSinChoferes: (viaje) => viaje.marcarSinChoferes({ ahora: AHORA }),
  cancelarPasajero: (viaje) => viaje.cancelar({ actor: 'pasajero', ahora: AHORA }),
  cancelarChofer: (viaje) => viaje.cancelar({ actor: 'chofer', motivo: 'Pinché una goma', ahora: AHORA }),
  cancelarOperador: (viaje) => viaje.cancelar({ actor: 'operador', motivo: 'Pedido del soporte', ahora: AHORA }),
  marcarEnCamino: (viaje) => viaje.marcarEnCamino({ ahora: AHORA }),
  iniciar: (viaje) => viaje.iniciar({ ahora: AHORA }),
  finalizar: (viaje) => viaje.finalizar({
    distanciaRealM: 3100, duracionRealS: 400, precioFinalCent: 430000, baseTarifaFinal: 'recorrido_real', ahora: AHORA,
  }),
};

const TRANSICIONES_VALIDAS = {
  programado: { asignar: 'asignado', marcarSinChoferes: 'sin_choferes_disponibles', cancelarPasajero: 'cancelado_pasajero', cancelarOperador: 'cancelado_operador' },
  solicitado: { asignar: 'asignado', marcarSinChoferes: 'sin_choferes_disponibles', cancelarPasajero: 'cancelado_pasajero', cancelarOperador: 'cancelado_operador' },
  asignado: { cancelarPasajero: 'cancelado_pasajero', cancelarChofer: 'cancelado_chofer', cancelarOperador: 'cancelado_operador', marcarEnCamino: 'chofer_en_camino' },
  chofer_en_camino: { cancelarPasajero: 'cancelado_pasajero', cancelarChofer: 'cancelado_chofer', cancelarOperador: 'cancelado_operador', iniciar: 'en_curso' },
  en_curso: { cancelarOperador: 'cancelado_operador', finalizar: 'finalizado' },
};

test('solicitar crea un viaje solicitado, sin chofer, en versión 1 y con copias de las coordenadas', () => {
  const origen = { ...ORIGEN };
  const viaje = Viaje.solicitar({ pasajeroId: 'p1', origen, destino: DESTINO, estimacion: ESTIMACION, ahora: AHORA });
  origen.lat = 0;

  assert.match(viaje.id, /^[0-9a-f-]{36}$/);
  assert.equal(viaje.estado, 'solicitado');
  assert.equal(viaje.choferId, null);
  assert.equal(viaje.version, 1);
  assert.deepEqual(viaje.origen, ORIGEN);
  assert.equal(viaje.precioEstimadoCent, 420000);
  assert.equal(viaje.creadoEn, AHORA);
});

for (const estado of ESTADOS) {
  for (const [accion, aplicar] of Object.entries(ACCIONES)) {
    const hacia = TRANSICIONES_VALIDAS[estado]?.[accion];
    if (hacia) {
      test(`${estado} + ${accion} pasa a ${hacia}`, () => {
        const viaje = viajeEn(estado);

        aplicar(viaje);

        assert.equal(viaje.estado, hacia);
        assert.equal(viaje.actualizadoEn, AHORA);
      });
    } else {
      test(`${estado} + ${accion} se rechaza con TRANSICION_INVALIDA y no cambia nada`, () => {
        const viaje = viajeEn(estado);
        const antes = structuredClone({ ...viaje });

        assert.throws(() => aplicar(viaje), { codigo: 'TRANSICION_INVALIDA' });

        assert.deepEqual({ ...viaje }, antes);
      });
    }
  }
}

test('asignar a un viaje inmediato calcula la ventana desde ahora y guarda al chofer', () => {
  const viaje = viajeEn('solicitado');

  viaje.asignar({ chofer: CHOFER, margenMin: 10, ahora: AHORA });

  assert.equal(viaje.choferId, CHOFER.usuarioId);
  assert.equal(viaje.asignadoEn, AHORA);
  assert.deepEqual(viaje.ventana, { inicio: new Date('2026-10-01T11:50:00.000Z'), fin: new Date('2026-10-01T12:16:00.000Z') });
});

test('asignar a un viaje programado calcula la ventana desde la hora pedida', () => {
  const viaje = viajeEn('programado');

  viaje.asignar({ chofer: CHOFER, margenMin: 10, ahora: AHORA });

  assert.deepEqual(viaje.ventana, { inicio: new Date('2026-10-01T17:50:00.000Z'), fin: new Date('2026-10-01T18:16:00.000Z') });
});

test('un chofer no habilitado no toma el viaje y el viaje queda como estaba', () => {
  const viaje = viajeEn('solicitado');
  const sinHabilitar = new Chofer({ ...CHOFER, habilitado: false });

  assert.throws(() => viaje.asignar({ chofer: sinHabilitar, margenMin: 10, ahora: AHORA }), { codigo: 'CHOFER_NO_HABILITADO' });

  assert.equal(viaje.estado, 'solicitado');
  assert.equal(viaje.choferId, null);
  assert.equal(viaje.ventana, null);
});

test('el chofer y el operador deben dar un motivo y el pasajero no', () => {
  for (const actor of ['chofer', 'operador']) {
    for (const motivo of [undefined, '', '   ']) {
      assert.throws(() => viajeEn('asignado').cancelar({ actor, motivo, ahora: AHORA }), { codigo: 'VALIDACION_FALLIDA' });
    }
  }

  const viaje = viajeEn('asignado');
  viaje.cancelar({ actor: 'pasajero', ahora: AHORA });
  assert.equal(viaje.motivoCancelacion, null);
});

test('cancelar registra quién canceló y el motivo sin espacios en los extremos', () => {
  const viaje = viajeEn('chofer_en_camino');

  viaje.cancelar({ actor: 'chofer', motivo: '  Auto averiado ', ahora: AHORA });

  assert.equal(viaje.estado, 'cancelado_chofer');
  assert.equal(viaje.canceladoPor, 'chofer');
  assert.equal(viaje.motivoCancelacion, 'Auto averiado');
  assert.equal(viaje.choferId, CHOFER.usuarioId);
});

test('un actor que no existe no puede cancelar', () => {
  for (const actor of ['administrador', '__proto__', undefined]) {
    assert.throws(() => viajeEn('solicitado').cancelar({ actor, motivo: 'x', ahora: AHORA }), { codigo: 'VALIDACION_FALLIDA' });
  }
});

test('iniciar guarda cuándo empezó el viaje y finalizar guarda el cierre', () => {
  const viaje = viajeEn('chofer_en_camino');
  const inicio = new Date('2026-10-01T12:05:00.000Z');
  const fin = new Date('2026-10-01T12:25:00.000Z');

  viaje.iniciar({ ahora: inicio });
  viaje.finalizar({ distanciaRealM: 3100, duracionRealS: 1200, precioFinalCent: 435000, baseTarifaFinal: 'recorrido_real', ahora: fin });

  assert.equal(viaje.iniciadoEn, inicio);
  assert.equal(viaje.finalizadoEn, fin);
  assert.equal(viaje.estado, 'finalizado');
  assert.deepEqual(
    [viaje.distanciaRealM, viaje.duracionRealS, viaje.precioFinalCent, viaje.baseTarifaFinal],
    [3100, 1200, 435000, 'recorrido_real'],
  );
});

test('esDelPasajero y esDelChofer comparan contra los ids del viaje y un viaje sin chofer no es de nadie', () => {
  const sinChofer = viajeEn('solicitado');
  const conChofer = viajeEn('asignado');

  assert.equal(sinChofer.esDelPasajero('pasajero-1'), true);
  assert.equal(sinChofer.esDelPasajero('otro'), false);
  assert.equal(conChofer.esDelChofer(CHOFER.usuarioId), true);
  assert.equal(conChofer.esDelChofer('otro'), false);
  assert.equal(sinChofer.esDelChofer(null), false);
});

test('solo un viaje solicitado o programado está buscando chofer', () => {
  for (const estado of ESTADOS) {
    assert.equal(viajeEn(estado).estaBuscandoChofer(), ['solicitado', 'programado'].includes(estado), estado);
  }
});
