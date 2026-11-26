import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { esTerminal, extraerEventos } from '../src/lib/sse.js';

describe('extraerEventos', () => {
  it('separa bloques completos y deja el resto pendiente', () => {
    const { eventos, resto } = extraerEventos('event: estado\ndata: {"estado":"asignado"}\n\nevent: posicion\ndata: {"lat":1');
    assert.deepEqual(eventos, [{ tipo: 'estado', datos: { estado: 'asignado' } }]);
    assert.equal(resto, 'event: posicion\ndata: {"lat":1');
  });

  it('acepta saltos de línea de Windows y varios eventos', () => {
    const texto = 'event: estado\r\ndata: {"estado":"solicitado"}\r\n\r\nevent: posicion\r\ndata: {"lat":1,"lng":2}\r\n\r\n';
    const { eventos, resto } = extraerEventos(texto);
    assert.equal(eventos.length, 2);
    assert.deepEqual(eventos[1].datos, { lat: 1, lng: 2 });
    assert.equal(resto, '');
  });

  it('ignora los bloques sin datos, como los comentarios de latido', () => {
    assert.deepEqual(extraerEventos(': latido\n\n').eventos, []);
  });
});

describe('esTerminal', () => {
  it('reconoce los estados en los que el viaje ya no cambia', () => {
    for (const estado of ['finalizado', 'cancelado_pasajero', 'cancelado_chofer', 'cancelado_operador', 'sin_choferes_disponibles']) {
      assert.equal(esTerminal(estado), true, estado);
    }
    for (const estado of ['programado', 'solicitado', 'asignado', 'chofer_en_camino', 'en_curso']) {
      assert.equal(esTerminal(estado), false, estado);
    }
  });
});
