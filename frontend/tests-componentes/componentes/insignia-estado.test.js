import { describe, expect, it } from 'vitest';
import InsigniaEstado from '../../src/components/insignia-estado.vue';
import { ETIQUETA_ESTADO } from '../../src/lib/formato.js';
import { montar } from '../apoyo/montar.js';

const CASOS = [
  ['programado', 'Programado', 'badge-info'],
  ['solicitado', 'Buscando chofer', 'badge-warning'],
  ['asignado', 'Chofer asignado', 'badge-success'],
  ['chofer_en_camino', 'Chofer en camino', 'badge-warning'],
  ['en_curso', 'En viaje', 'badge-secondary'],
  ['finalizado', 'Finalizado', 'badge-success'],
  ['cancelado_pasajero', 'Cancelado por el pasajero', 'badge-error'],
  ['cancelado_chofer', 'Cancelado por el chofer', 'badge-error'],
  ['cancelado_operador', 'Cancelado por el operador', 'badge-error'],
  ['sin_choferes_disponibles', 'Sin choferes disponibles', 'badge-error'],
];

describe('insignia-estado', () => {
  it.each(CASOS)('el estado %s muestra "%s" con la clase %s', (estado, texto, clase) => {
    const insignia = montar(InsigniaEstado, { props: { estado } });
    expect(insignia.text()).toBe(texto);
    expect(insignia.classes()).toContain(clase);
  });

  it('todo estado con etiqueta tiene un color propio y no cae en el gris de los desconocidos', () => {
    for (const estado of Object.keys(ETIQUETA_ESTADO)) {
      const insignia = montar(InsigniaEstado, { props: { estado } });
      expect(insignia.classes(), estado).not.toContain('badge-ghost');
    }
  });

  it('un estado desconocido se muestra tal cual y en gris', () => {
    const insignia = montar(InsigniaEstado, { props: { estado: 'estado_nuevo' } });
    expect(insignia.text()).toBe('estado_nuevo');
    expect(insignia.classes()).toContain('badge-ghost');
  });
});
