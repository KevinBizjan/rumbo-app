import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filasDeTabla } from '../src/tabla.js';

const LATENCIA = (p50, p95, p99) => ({ latenciaMs: { cantidad: 100, p50, p95, p99, max: p99 } });

function corrida(cambios = {}) {
  return {
    escenario: 'ingenuo',
    corrida: 2,
    choferes: 500,
    solicitud: LATENCIA(41.5, 120.25, 180),
    health: LATENCIA(2, 9.5, 31),
    asignacion: { p50: 1800, p95: 2950.4 },
    pedidosPorSegundo: 311.2,
    lagEventLoopMs: { location: { p99: 55.1, max: 90 }, trips: { p99: 20, max: 33.3 } },
    rssMb: { location: 101, trips: 140 },
    ...cambios,
  };
}

test('las filas siguen el orden de las columnas de docs/mediciones.md, con la asignación en segundos', () => {
  const { solicitudes, livianos } = filasDeTabla(corrida());

  assert.equal(solicitudes, '| Ingenua, 500 choferes | 2 | 41.5 | 120.25 | 180 | 1.80 | 2.95 | 311.2 |');
  assert.equal(livianos, '| Ingenua, 500 choferes | 2 | 2 | 9.5 | 31 | 55.1 | 90 | 20 | 33.3 | 101 | 140 |');
});

test('la línea de base se rotula sin choferes y no tiene tiempo de asignación', () => {
  const { solicitudes } = filasDeTabla(corrida({ escenario: 'base', choferes: 0, asignacion: undefined }));

  assert.match(solicitudes, /^\| Base \(sin carga\) \| 2 \| 41\.5 \| 120\.25 \| 180 \| — \| — \| 311\.2 \|$/);
});

test('si ningún viaje llegó a asignarse la asignación aparece como guion y no como cero', () => {
  const { solicitudes } = filasDeTabla(corrida({ asignacion: { p50: null, p95: null } }));

  assert.match(solicitudes, /\| — \| — \|/);
});

test('el escenario optimizado se rotula como versión final', () => {
  const { livianos } = filasDeTabla(corrida({ escenario: 'optimizado' }));

  assert.ok(livianos.startsWith('| Final, 500 choferes |'));
});
