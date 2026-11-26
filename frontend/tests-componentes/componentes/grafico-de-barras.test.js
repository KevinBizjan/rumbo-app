import { describe, expect, it } from 'vitest';
import GraficoDeBarras from '../../src/components/grafico-de-barras.vue';
import { montar } from '../apoyo/montar.js';

const GRUPOS = [
  { etiqueta: 'Ingenua', clase: 'fill-error', valores: [100, 50] },
  { etiqueta: 'Final', clase: 'fill-success', valores: [25, 0] },
];

const alturas = (grafico) => grafico.findAll('rect').map((barra) => Number(barra.attributes('height')));

describe('grafico-de-barras', () => {
  it('dibuja una barra por cada valor de cada grupo, con la clase de su grupo', () => {
    const barras = montar(GraficoDeBarras, { props: { grupos: GRUPOS } }).findAll('rect');
    expect(barras).toHaveLength(4);
    expect(barras.map((barra) => barra.classes()[0])).toEqual(['fill-error', 'fill-error', 'fill-success', 'fill-success']);
  });

  it('la barra más alta ocupa el alto máximo y las demás son proporcionales', () => {
    expect(alturas(montar(GraficoDeBarras, { props: { grupos: GRUPOS } }))).toEqual([150, 75, 37.5, 0]);
  });

  it('escribe el valor sobre cada barra redondeado a un decimal y la etiqueta de cada grupo', () => {
    const grafico = montar(GraficoDeBarras, { props: { grupos: [{ etiqueta: 'Sin bloqueo', clase: 'fill-error', valores: [12.345, 3] }] } });
    expect(grafico.findAll('text').map((texto) => texto.text())).toEqual(['12.3', '3', 'Sin bloqueo']);
  });

  it('cada grupo empieza a la derecha del anterior y su etiqueta queda bajo su primera barra', () => {
    const grafico = montar(GraficoDeBarras, { props: { grupos: GRUPOS } });
    const equis = grafico.findAll('rect').map((barra) => Number(barra.attributes('x')));
    const etiquetas = grafico.findAll('text').filter((texto) => ['Ingenua', 'Final'].includes(texto.text()));
    expect(equis[2]).toBeGreaterThan(equis[1]);
    expect(etiquetas.map((texto) => Number(texto.attributes('x')))).toEqual([equis[0], equis[2]]);
  });

  it('con todos los valores en cero no dibuja alturas inválidas', () => {
    const grafico = montar(GraficoDeBarras, { props: { grupos: [{ etiqueta: 'Nada', clase: 'fill-neutral', valores: [0, 0] }] } });
    expect(alturas(grafico)).toEqual([0, 0]);
  });

  it('sin grupos solo dibuja el eje', () => {
    const grafico = montar(GraficoDeBarras, { props: { grupos: [] } });
    expect(grafico.findAll('rect')).toHaveLength(0);
    expect(grafico.findAll('line')).toHaveLength(1);
  });
});
