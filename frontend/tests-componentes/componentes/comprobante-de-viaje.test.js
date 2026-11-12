import { afterEach, describe, expect, it, vi } from 'vitest';
import ComprobanteDeViaje from '../../src/components/comprobante-de-viaje.vue';
import { vaciarPromesas } from '../apoyo/asincronia.js';
import { cobroDePrueba, perfilDeChofer, viajeFinalizadoDePrueba } from '../apoyo/datos.js';
import { montar } from '../apoyo/montar.js';

const CHOFER = perfilDeChofer({ nombre: 'Marcos Gómez' });

const montarComprobante = (props = {}) => montar(ComprobanteDeViaje, {
  props: { viaje: viajeFinalizadoDePrueba(), cobro: cobroDePrueba(), chofer: CHOFER, rol: 'pasajero', ...props },
});

afterEach(() => vi.unstubAllGlobals());

describe('comprobante-de-viaje', () => {
  it('el pasajero ve el pago aprobado, el total, la referencia y los datos del chofer', () => {
    const texto = montarComprobante().text();

    expect(texto).toContain('Pago aprobado');
    expect(texto).toContain('$ 915,00');
    expect(texto).toContain('ref-abc123');
    expect(texto).toContain('Marcos Gómez · Fiat Cronos · AB123CD');
    expect(texto).toContain('3,4 km');
  });

  it('el chofer ve "Cobro aprobado" y no ve una línea con el chofer', () => {
    const texto = montarComprobante({ rol: 'chofer', chofer: null }).text();

    expect(texto).toContain('Cobro aprobado');
    expect(texto).not.toContain('Marcos Gómez');
  });

  it('un cobro rechazado usa el sello de error y aclara que el viaje terminó', () => {
    const comprobante = montarComprobante({ cobro: cobroDePrueba({ estado: 'rechazado' }) });

    expect(comprobante.text()).toContain('Pago rechazado');
    expect(comprobante.text()).toContain('el pago no se aprobó');
    expect(comprobante.get('.sello').classes()).toContain('bg-error');
  });

  it('sin cobro muestra el viaje como completado, sin sello de aprobado ni referencia', () => {
    const comprobante = montarComprobante({ cobro: null });

    expect(comprobante.text()).toContain('Viaje completado');
    expect(comprobante.text()).not.toContain('Referencia del pago');
    expect(comprobante.get('.sello').classes()).not.toContain('bg-success');
  });

  it('"Copiar comprobante" copia el texto y avisa', async () => {
    const escribir = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { clipboard: { writeText: escribir } });
    const comprobante = montarComprobante();

    await comprobante.get('button').trigger('click');
    await vaciarPromesas();

    expect(escribir).toHaveBeenCalledTimes(1);
    expect(escribir.mock.calls[0][0]).toContain('Rumbo - Pago aprobado');
    expect(escribir.mock.calls[0][0]).toContain('Referencia del pago: ref-abc123');
    expect(comprobante.text()).toContain('Comprobante copiado.');
  });

  it('si el navegador no deja copiar lo dice en vez de quedarse callado', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denegado')) } });
    const comprobante = montarComprobante();

    await comprobante.get('button').trigger('click');
    await vaciarPromesas();

    expect(comprobante.text()).toContain('No se pudo copiar el comprobante.');
  });
});
