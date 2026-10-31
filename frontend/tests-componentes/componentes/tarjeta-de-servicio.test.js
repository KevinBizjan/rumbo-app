import { describe, expect, it } from 'vitest';
import TarjetaDeServicio from '../../src/components/tarjeta-de-servicio.vue';
import { montar } from '../apoyo/montar.js';

const CASOS = [
  ['sano', 'Listo', 'badge-success', 'bg-success'],
  ['degradado', 'Sin base lista', 'badge-warning', 'bg-warning'],
  ['caido', 'Caído', 'badge-error', 'bg-error'],
];

describe('tarjeta-de-servicio', () => {
  it.each(CASOS)('el servicio %s se muestra como "%s" con insignia y punto de color', (estado, texto, insignia, punto) => {
    const tarjeta = montar(TarjetaDeServicio, { props: { nombre: 'identity', estado, ms: 12 } });
    expect(tarjeta.get('.badge').text()).toBe(texto);
    expect(tarjeta.get('.badge').classes()).toContain(insignia);
    expect(tarjeta.get('span.rounded-full').classes()).toContain(punto);
    expect(tarjeta.text()).toContain('identity');
  });

  it('el punto late mientras el servicio responde y deja de latir cuando está caído', () => {
    const sano = montar(TarjetaDeServicio, { props: { nombre: 'trips', estado: 'sano', ms: 5 } });
    const caido = montar(TarjetaDeServicio, { props: { nombre: 'trips', estado: 'caido', ms: null } });
    expect(sano.get('span.rounded-full').classes()).toContain('animate-pulse');
    expect(caido.get('span.rounded-full').classes()).not.toContain('animate-pulse');
  });

  it('muestra los milisegundos de la respuesta, también cuando son cero', () => {
    expect(montar(TarjetaDeServicio, { props: { nombre: 'trips', estado: 'sano', ms: 42 } }).get('p').text()).toBe('42 ms');
    expect(montar(TarjetaDeServicio, { props: { nombre: 'trips', estado: 'sano', ms: 0 } }).get('p').text()).toBe('0 ms');
  });

  it('sin medición muestra "Sin respuesta"', () => {
    const tarjeta = montar(TarjetaDeServicio, { props: { nombre: 'location', estado: 'caido' } });
    expect(tarjeta.get('p').text()).toBe('Sin respuesta');
  });
});
