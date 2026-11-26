import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { centavosAPesos, kilometrosAMetros, metrosAKilometros, pesosACentavos } from '../src/lib/dinero.js';

describe('dinero', () => {
  it('muestra los centavos como pesos con dos decimales', () => {
    assert.equal(centavosAPesos(150000), '1500.00');
    assert.equal(centavosAPesos(5), '0.05');
  });

  it('convierte los pesos a centavos enteros sin errores de coma flotante', () => {
    assert.equal(pesosACentavos('1500'), 150000);
    assert.equal(pesosACentavos('19.99'), 1999);
    assert.equal(pesosACentavos('0,1'), 10);
    assert.ok(Number.isInteger(pesosACentavos('33.33')));
  });

  it('rechaza lo que no es un importe válido, incluidos más de dos decimales', () => {
    for (const texto of ['', 'abc', '-5', 'Infinity', '1.005', '1e3', '1,2,3', ' ']) assert.equal(pesosACentavos(texto), null, texto);
  });

  it('ida y vuelta: lo que se muestra se vuelve a enviar igual', () => {
    for (const centavos of [0, 5, 199, 150000, 123456789]) assert.equal(pesosACentavos(centavosAPesos(centavos)), centavos);
  });
});

describe('distancia máxima', () => {
  it('convierte entre metros y kilómetros', () => {
    assert.equal(metrosAKilometros(50000), '50');
    assert.equal(kilometrosAMetros('50'), 50000);
    assert.equal(kilometrosAMetros('2,5'), 2500);
  });

  it('rechaza cero, negativos y texto', () => {
    for (const texto of ['0', '-1', '', 'x']) assert.equal(kilometrosAMetros(texto), null, texto);
  });
});
