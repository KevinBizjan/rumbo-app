import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAXIMA_ANTICIPACION_DIAS, validarProgramacion } from '../../src/dominio/programacion.js';
import { Viaje } from '../../src/dominio/viaje.js';
import { AHORA, CENTRO, CERCA, MARGEN_MIN, PASAJERO, PROGRAMACION } from './preparar.js';

const UN_MINUTO = 60_000;
const despues = (minutos) => new Date(AHORA.getTime() + minutos * UN_MINUTO);

function programado(minutosHasta = 120) {
  return Viaje.agendar({
    pasajeroId: PASAJERO.id,
    origen: CENTRO,
    destino: CERCA,
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
    programadoPara: despues(minutosHasta),
    antelacionMin: PROGRAMACION.antelacionMin,
    ahora: AHORA,
  });
}

const chofer = { usuarioId: 'chofer-1', habilitado: true };

test('agendar crea un viaje programado sin chofer y con la búsqueda por empezar antelacionMin antes de la hora', () => {
  const viaje = programado(120);

  assert.equal(viaje.estado, 'programado');
  assert.equal(viaje.choferId, null);
  assert.equal(viaje.programadoPara.getTime(), despues(120).getTime());
  assert.equal(viaje.busquedaDesde.getTime(), despues(120 - PROGRAMACION.antelacionMin).getTime());
  assert.equal(viaje.busquedaIniciadaEn, null);
  assert.equal(viaje.version, 1);
});

test('la fecha se acepta desde la anticipación mínima exacta hasta 30 días exactos', () => {
  const validar = (programadoPara) => validarProgramacion({ programadoPara, ahora: AHORA, minAnticipacionMin: PROGRAMACION.minAnticipacionMin });

  assert.doesNotThrow(() => validar(despues(PROGRAMACION.minAnticipacionMin)));
  assert.doesNotThrow(() => validar(despues(MAXIMA_ANTICIPACION_DIAS * 24 * 60)));
});

test('una fecha con menos anticipación que la mínima, con más de 30 días o que no es una fecha se rechaza', () => {
  const validar = (programadoPara) => () => validarProgramacion({ programadoPara, ahora: AHORA, minAnticipacionMin: PROGRAMACION.minAnticipacionMin });
  const justoDespuesDelMaximo = new Date(despues(MAXIMA_ANTICIPACION_DIAS * 24 * 60).getTime() + 1);

  for (const fecha of [despues(PROGRAMACION.minAnticipacionMin - 1), AHORA, despues(-60), justoDespuesDelMaximo, new Date('no es fecha'), '2026-10-02T12:00:00Z', null]) {
    assert.throws(validar(fecha), { codigo: 'PROGRAMACION_INVALIDA' }, String(fecha));
  }
});

test('un programado asignado toma su ventana alrededor de la hora pedida y no de ahora', () => {
  const viaje = programado(120);

  viaje.asignar({ chofer, margenMin: MARGEN_MIN, ahora: AHORA });

  assert.equal(viaje.estado, 'asignado');
  assert.equal(viaje.ventana.inicio.getTime(), despues(120 - MARGEN_MIN).getTime());
  assert.equal(viaje.ventana.fin.getTime(), despues(120).getTime() + 216 * 1000 + MARGEN_MIN * UN_MINUTO);
});

test('la búsqueda se registra una sola vez y solo en un viaje programado', () => {
  const viaje = programado();

  viaje.registrarInicioDeBusqueda({ ahora: AHORA });

  assert.equal(viaje.busquedaIniciadaEn.getTime(), AHORA.getTime());
  assert.throws(() => viaje.registrarInicioDeBusqueda({ ahora: AHORA }), { codigo: 'TRANSICION_INVALIDA' });
  const inmediato = Viaje.solicitar({
    pasajeroId: PASAJERO.id, origen: CENTRO, destino: CERCA, estimacion: { distanciaM: 1, duracionS: 1, precioEstimadoCent: 1 }, ahora: AHORA,
  });
  assert.throws(() => inmediato.registrarInicioDeBusqueda({ ahora: AHORA }), { codigo: 'TRANSICION_INVALIDA' });
});

test('un programado solo sale desde inicioAnticipacionMin antes de la hora pedida', () => {
  const salida = (minutosAntes) => {
    const viaje = programado(120);
    viaje.asignar({ chofer, margenMin: MARGEN_MIN, ahora: AHORA });
    return () => viaje.marcarEnCamino({ ahora: despues(120 - minutosAntes), inicioAnticipacionMin: PROGRAMACION.inicioAnticipacionMin });
  };

  assert.throws(salida(PROGRAMACION.inicioAnticipacionMin + 1), { codigo: 'TRANSICION_INVALIDA', message: /desde 15 minutos antes/ });
  assert.throws(salida(120), { codigo: 'TRANSICION_INVALIDA' });
  assert.doesNotThrow(salida(PROGRAMACION.inicioAnticipacionMin));
  assert.doesNotThrow(salida(0));
  assert.doesNotThrow(salida(-10));
});

test('un viaje inmediato sale sin esperar y un rechazo por hora no cambia el viaje', () => {
  const inmediato = Viaje.solicitar({
    pasajeroId: PASAJERO.id, origen: CENTRO, destino: CERCA, estimacion: { distanciaM: 1, duracionS: 1, precioEstimadoCent: 1 }, ahora: AHORA,
  });
  inmediato.asignar({ chofer, margenMin: MARGEN_MIN, ahora: AHORA });
  assert.doesNotThrow(() => inmediato.marcarEnCamino({ ahora: AHORA, inicioAnticipacionMin: PROGRAMACION.inicioAnticipacionMin }));

  const viaje = programado(120);
  viaje.asignar({ chofer, margenMin: MARGEN_MIN, ahora: AHORA });
  assert.throws(() => viaje.marcarEnCamino({ ahora: AHORA, inicioAnticipacionMin: PROGRAMACION.inicioAnticipacionMin }));
  assert.equal(viaje.estado, 'asignado');
});

test('un programado se puede cancelar antes y después de asignarse', () => {
  const sinAsignar = programado();
  sinAsignar.cancelar({ actor: 'pasajero', ahora: AHORA });
  const asignado = programado();
  asignado.asignar({ chofer, margenMin: MARGEN_MIN, ahora: AHORA });
  asignado.cancelar({ actor: 'pasajero', ahora: AHORA });

  assert.equal(sinAsignar.estado, 'cancelado_pasajero');
  assert.equal(asignado.estado, 'cancelado_pasajero');
});
