import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { esTerminal, extraerEventos } from '../js/sse.js';

describe('extraerEventos', () => {
  it('lee un evento de estado y uno de posicion', () => {
    const texto = 'event: estado\nid: 3\ndata: {"estado":"asignado","version":3}\n\nevent: posicion\ndata: {"lat":-27.4,"lng":-58.9}\n\n';
    const { eventos, resto } = extraerEventos(texto);
    assert.deepEqual(eventos, [
      { tipo: 'estado', datos: { estado: 'asignado', version: 3 } },
      { tipo: 'posicion', datos: { lat: -27.4, lng: -58.9 } },
    ]);
    assert.equal(resto, '');
  });

  it('deja sin procesar el bloque cortado a la mitad', () => {
    const { eventos, resto } = extraerEventos('event: estado\ndata: {"estado":"sol');
    assert.deepEqual(eventos, []);
    assert.equal(resto, 'event: estado\ndata: {"estado":"sol');
  });

  it('completa un bloque cuando llega el resto', () => {
    const primero = extraerEventos('event: estado\ndata: {"estado":"sol');
    const segundo = extraerEventos(`${primero.resto}icitado"}\n\n`);
    assert.deepEqual(segundo.eventos, [{ tipo: 'estado', datos: { estado: 'solicitado' } }]);
  });

  it('ignora el latido y acepta saltos de linea CRLF', () => {
    const { eventos } = extraerEventos(': latido\n\nevent: estado\r\ndata: {"estado":"en_curso"}\r\n\r\n');
    assert.deepEqual(eventos, [{ tipo: 'estado', datos: { estado: 'en_curso' } }]);
  });
});

describe('esTerminal', () => {
  it('reconoce los estados terminales del modelo', () => {
    for (const estado of ['finalizado', 'cancelado_pasajero', 'cancelado_chofer', 'cancelado_operador', 'sin_choferes_disponibles']) {
      assert.equal(esTerminal(estado), true);
    }
    for (const estado of ['programado', 'solicitado', 'asignado', 'chofer_en_camino', 'en_curso']) {
      assert.equal(esTerminal(estado), false);
    }
  });
});
