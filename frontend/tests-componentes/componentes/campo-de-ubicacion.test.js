import { describe, expect, it } from 'vitest';
import CampoDeUbicacion from '../../src/components/campo-de-ubicacion.vue';
import { montar } from '../apoyo/montar.js';

const PUNTO = { lat: -27.45123456, lng: -58.98671234 };

const montarCampo = (props = {}, opciones = {}) => montar(CampoDeUbicacion, {
  props: { tipo: 'destino', titulo: 'Destino', ...props },
  ...opciones,
});

describe('campo-de-ubicacion', () => {
  it('sin valor invita a tocar el mapa y no muestra coordenadas', () => {
    const campo = montarCampo();
    expect(campo.text()).toContain('Tocá el mapa para elegirlo');
    expect(campo.text()).not.toMatch(/\d\.\d{4}/);
  });

  it('con valor muestra la etiqueta y las coordenadas con cuatro decimales', () => {
    const campo = montarCampo({ valor: PUNTO, etiqueta: 'Centro de Resistencia' });
    expect(campo.text()).toContain('Centro de Resistencia');
    expect(campo.text()).toContain('-27.4512, -58.9867');
    expect(campo.text()).not.toContain('Tocá el mapa');
  });

  it('un clic y la tecla Enter lo activan', async () => {
    const campo = montarCampo();
    await campo.get('[role="button"]').trigger('click');
    await campo.get('[role="button"]').trigger('keydown.enter');
    expect(campo.emitted('activar')).toHaveLength(2);
  });

  it('el campo activo se resalta', () => {
    expect(montarCampo({ activo: true }).get('[role="button"]').classes()).toContain('border-primary');
    expect(montarCampo({ activo: false }).get('[role="button"]').classes()).not.toContain('border-primary');
  });

  it('solo el destino con valor tiene botón para quitarlo', () => {
    expect(montarCampo({ tipo: 'destino', valor: PUNTO }).find('[aria-label="Quitar el destino"]').exists()).toBe(true);
    expect(montarCampo({ tipo: 'destino', valor: null }).find('[aria-label="Quitar el destino"]').exists()).toBe(false);
    expect(montarCampo({ tipo: 'origen', valor: PUNTO }).find('[aria-label="Quitar el destino"]').exists()).toBe(false);
  });

  it('quitar el destino emite limpiar y no lo activa', async () => {
    const campo = montarCampo({ tipo: 'destino', valor: PUNTO });
    await campo.get('[aria-label="Quitar el destino"]').trigger('click');
    expect(campo.emitted('limpiar')).toHaveLength(1);
    expect(campo.emitted('activar')).toBeUndefined();
  });

  it('muestra el error debajo del campo solo si lo hay', () => {
    expect(montarCampo({ error: 'Ese punto está fuera de la zona de servicio.' }).get('p.text-error').text())
      .toBe('Ese punto está fuera de la zona de servicio.');
    expect(montarCampo().find('p.text-error').exists()).toBe(false);
  });

  it('muestra lo que se le pasa por el slot dentro del campo', () => {
    const campo = montarCampo({}, { slots: { default: '<button aria-label="Usar mi ubicación">GPS</button>' } });
    expect(campo.get('[role="button"]').find('[aria-label="Usar mi ubicación"]').exists()).toBe(true);
  });
});
