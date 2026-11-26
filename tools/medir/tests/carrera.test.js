import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filaDeCarrera, resumirExitosas } from '../src/carrera.js';
import { leerArgumentosCarrera } from '../src/config.js';

test('el bloqueo es obligatorio y el resto toma el protocolo: 3 corridas, 100 viajes y 50 aceptaciones', () => {
  assert.deepEqual(leerArgumentosCarrera(['--bloqueo', 'on']), { bloqueo: 'on', corridas: 3, viajes: 100, aceptaciones: 50 });
  assert.throws(() => leerArgumentosCarrera([]), /--bloqueo/);
});

test('un bloqueo desconocido, una sola aceptación o un argumento extra se rechazan', () => {
  assert.throws(() => leerArgumentosCarrera(['--bloqueo', 'quizas']), /--bloqueo/);
  assert.throws(() => leerArgumentosCarrera(['--bloqueo', 'on', '--aceptaciones', '1']), /--aceptaciones/);
  assert.throws(() => leerArgumentosCarrera(['--bloqueo', 'on', '--duracion-s', '60']));
  assert.equal(leerArgumentosCarrera(['--bloqueo', 'off', '--salida', 'x.json']).salida, 'x.json');
});

test('resume las aceptaciones exitosas por viaje: mínimo, máximo y cuántos viajes tuvieron más de una', () => {
  assert.deepEqual(resumirExitosas([1, 1, 1]), { viajes: 3, minimo: 1, maximo: 1, viajesConMasDeUna: 0 });
  assert.deepEqual(resumirExitosas([1, 4, 10, 1]), { viajes: 4, minimo: 1, maximo: 10, viajesConMasDeUna: 2 });
});

test('la fila sigue el orden de las columnas de docs/mediciones.md sección 2', () => {
  const fila = filaDeCarrera({
    bloqueo: 'off',
    corrida: 2,
    exitosas: { viajes: 100, minimo: 1, maximo: 9, viajesConMasDeUna: 97 },
    aceptar: { latenciaMs: { p50: 80.5, p95: 210, p99: 300.25 } },
    pedidosPorSegundo: 412.3,
    lagEventLoopMs: { p99: 31.2, max: 77 },
    rssMb: 143,
  });

  assert.equal(fila, '| Sin bloqueo (`off`) | 2 | 97 de 100 | 1 / 9 | 80.5 | 210 | 300.25 | 412.3 | 31.2 | 77 | 143 |');
});
