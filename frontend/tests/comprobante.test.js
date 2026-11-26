import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describirPago, importeDelComprobante, lineasDelComprobante, textoDelComprobante } from '../src/lib/comprobante.js';

const VIAJE = {
  id: '3f9c2a10-aaaa-4bbb-8ccc-000000000001',
  distanciaEstM: 1800,
  distanciaRealM: 2500,
  duracionRealS: 540,
  precioFinalCent: 366000,
  baseTarifaFinal: 'recorrido_real',
  finalizadoEn: '2026-11-12T15:00:00.000Z',
};
const COBRO = { id: 'c1', montoCent: 366000, estado: 'aprobado', referencia: 'ref-123', creadoEn: '2026-11-12T15:00:01.000Z' };
const CHOFER = { nombre: 'Chofer Uno', modelo: 'Toyota Etios', patente: 'AA101AA' };

const etiquetas = (lineas) => lineas.map(([etiqueta]) => etiqueta);
const valorDe = (lineas, etiqueta) => lineas.find(([candidata]) => candidata === etiqueta)?.[1];

describe('describirPago', () => {
  it('un cobro aprobado se llama pago para el pasajero y cobro para el chofer', () => {
    assert.equal(describirPago(COBRO, 'pasajero').titulo, 'Pago aprobado');
    assert.equal(describirPago(COBRO, 'chofer').titulo, 'Cobro aprobado');
    assert.equal(describirPago(COBRO, 'pasajero').estado, 'aprobado');
  });

  it('un cobro rechazado se muestra como rechazado y aclara que el viaje terminó', () => {
    const pago = describirPago({ ...COBRO, estado: 'rechazado' }, 'pasajero');
    assert.equal(pago.estado, 'rechazado');
    assert.equal(pago.titulo, 'Pago rechazado');
    assert.match(pago.detalle, /terminó/);
  });

  it('sin cobro no afirma que se pagó: solo dice que el viaje se completó y que se confirma el pago', () => {
    const pago = describirPago(null, 'pasajero');
    assert.equal(pago.estado, 'pendiente');
    assert.equal(pago.titulo, 'Viaje completado');
    assert.doesNotMatch(pago.titulo, /aprobado/i);
  });
});

describe('importeDelComprobante', () => {
  it('usa el monto del cobro y, sin cobro, el precio final del viaje', () => {
    assert.equal(importeDelComprobante({ viaje: VIAJE, cobro: { ...COBRO, montoCent: 100 } }), 100);
    assert.equal(importeDelComprobante({ viaje: VIAJE, cobro: null }), 366000);
  });
});

describe('lineasDelComprobante', () => {
  it('el pasajero ve al chofer y la referencia del pago', () => {
    const lineas = lineasDelComprobante({ viaje: VIAJE, cobro: COBRO, chofer: CHOFER, rol: 'pasajero' });
    assert.equal(valorDe(lineas, 'Chofer'), 'Chofer Uno · Toyota Etios · AA101AA');
    assert.equal(valorDe(lineas, 'Referencia del pago'), 'ref-123');
    assert.equal(valorDe(lineas, 'Distancia'), '2,5 km');
    assert.equal(valorDe(lineas, 'Duración'), '9 min 0 s');
    assert.equal(valorDe(lineas, 'Precio calculado'), 'Por el recorrido real');
  });

  it('el chofer no ve una línea con su propio nombre', () => {
    assert.ok(!etiquetas(lineasDelComprobante({ viaje: VIAJE, cobro: COBRO, chofer: CHOFER, rol: 'chofer' })).includes('Chofer'));
  });

  it('sin recorrido real la distancia es la estimada y el precio sale de la estimación', () => {
    const viaje = { ...VIAJE, distanciaRealM: null, baseTarifaFinal: 'estimacion' };
    const lineas = lineasDelComprobante({ viaje, cobro: COBRO, chofer: null, rol: 'pasajero' });
    assert.equal(valorDe(lineas, 'Distancia'), '1,8 km (estimada)');
    assert.equal(valorDe(lineas, 'Precio calculado'), 'Por la estimación');
  });

  it('sin cobro no inventa una referencia de pago', () => {
    assert.ok(!etiquetas(lineasDelComprobante({ viaje: VIAJE, cobro: null, chofer: CHOFER, rol: 'pasajero' })).includes('Referencia del pago'));
  });
});

describe('textoDelComprobante', () => {
  it('arma un texto copiable con el título, el importe y el detalle', () => {
    const texto = textoDelComprobante({ viaje: VIAJE, cobro: COBRO, chofer: CHOFER, rol: 'pasajero' });
    const lineas = texto.split('\n');
    assert.equal(lineas[0], 'Rumbo - Pago aprobado');
    assert.match(lineas[1], /^Importe: \$ 3\.660,00$/);
    assert.ok(lineas.includes('Referencia del pago: ref-123'));
  });
});
