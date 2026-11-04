import { describe, expect, it } from 'vitest';
import MapaVivo from '../../src/components/mapa-vivo.vue';
import { distanciaEnMetros } from '../../src/lib/geo.js';
import { CENTRO, zonaDePrueba } from '../apoyo/datos.js';
import { montar } from '../apoyo/montar.js';

const FACTOR_DE_ZOOM = 1.4;
const METROS_POR_PIXEL_MINIMO = 1;
const METROS_POR_PIXEL_MAXIMO = 400;
// El mapa usa 111320 m por grado y distanciaEnMetros mide sobre una esfera: difieren en torno al 0,1 %.
const TOLERANCIA_DE_ESCALA = 0.005;
const ZONA = zonaDePrueba();

const montarMapa = (props = {}) => montar(MapaVivo, { props: { zonas: [ZONA], seleccionable: true, ...props } });

const lienzo = (mapa) => mapa.get('svg[role="img"]');
const enPantalla = (mapa) => {
  const { cx, cy, r } = mapa.get('circle[stroke-dasharray]').attributes();
  return { x: Number(cx), y: Number(cy), r: Number(r) };
};
const metrosPorPixel = (mapa) => ZONA.radioM / enPantalla(mapa).r;

const evento = (x, y) => ({ clientX: x, clientY: y, pointerId: 1 });
const presionar = (mapa, x, y) => lienzo(mapa).trigger('pointerdown', evento(x, y));
const mover = (mapa, x, y) => lienzo(mapa).trigger('pointermove', evento(x, y));
const soltar = (mapa, x, y) => lienzo(mapa).trigger('pointerup', evento(x, y));

async function tocar(mapa, { x, y }) {
  await presionar(mapa, x, y);
  await soltar(mapa, x, y);
}

async function arrastrar(mapa, desde, hasta) {
  await presionar(mapa, desde.x, desde.y);
  await mover(mapa, hasta.x, hasta.y);
  await soltar(mapa, hasta.x, hasta.y);
}

const elegido = (mapa) => mapa.emitted('elegir')?.[0]?.[0];

describe('mapa-vivo: elegir un punto', () => {
  it('tocar el centro de la zona elige el centro de la zona', async () => {
    const mapa = montarMapa();
    await tocar(mapa, enPantalla(mapa));
    expect(elegido(mapa).lat).toBeCloseTo(CENTRO.lat, 6);
    expect(elegido(mapa).lng).toBeCloseTo(CENTRO.lng, 6);
  });

  it('tocar el borde del círculo elige un punto a radioM metros, al este si es a la derecha y al norte si es arriba', async () => {
    const mapa = montarMapa();
    const { x, y, r } = enPantalla(mapa);

    await tocar(mapa, { x: x + r, y });
    const este = elegido(mapa);
    expect(Math.abs(distanciaEnMetros(CENTRO, este) - ZONA.radioM)).toBeLessThan(ZONA.radioM * TOLERANCIA_DE_ESCALA);
    expect(este.lng).toBeGreaterThan(CENTRO.lng);
    expect(este.lat).toBeCloseTo(CENTRO.lat, 6);

    await tocar(mapa, { x, y: y - r });
    const norte = mapa.emitted('elegir')[1][0];
    expect(norte.lat).toBeGreaterThan(CENTRO.lat);
    expect(norte.lng).toBeCloseTo(CENTRO.lng, 6);
  });

  it('un temblor de menos de 6 px sigue siendo un toque', async () => {
    const mapa = montarMapa();
    const { x, y } = enPantalla(mapa);
    await presionar(mapa, x, y);
    await mover(mapa, x + 5, y);
    await soltar(mapa, x + 5, y);
    expect(mapa.emitted('elegir')).toHaveLength(1);
    expect(enPantalla(mapa).x).toBeCloseTo(x, 3);
  });

  it('sin la propiedad seleccionable un toque no elige nada', async () => {
    const mapa = montarMapa({ seleccionable: false });
    await tocar(mapa, enPantalla(mapa));
    expect(mapa.emitted('elegir')).toBeUndefined();
  });
});

describe('mapa-vivo: arrastrar', () => {
  it('un arrastre de 6 px o más no elige un punto y desplaza la vista lo que se arrastró', async () => {
    const mapa = montarMapa();
    const antes = enPantalla(mapa);
    await arrastrar(mapa, { x: 400, y: 300 }, { x: 460, y: 330 });
    expect(mapa.emitted('elegir')).toBeUndefined();
    expect(enPantalla(mapa).x).toBeCloseTo(antes.x + 60, 1);
    expect(enPantalla(mapa).y).toBeCloseTo(antes.y + 30, 1);
    expect(enPantalla(mapa).r).toBeCloseTo(antes.r, 1);
  });

  it('el límite es 6 px: con 6 ya es un arrastre', async () => {
    const mapa = montarMapa();
    const { x, y } = enPantalla(mapa);
    await arrastrar(mapa, { x, y }, { x: x + 6, y });
    expect(mapa.emitted('elegir')).toBeUndefined();
    expect(enPantalla(mapa).x).toBeCloseTo(x + 6, 3);
  });

  it('varios movimientos seguidos se miden desde donde empezó el gesto y no se acumulan', async () => {
    const mapa = montarMapa();
    const antes = enPantalla(mapa);
    await presionar(mapa, 400, 300);
    await mover(mapa, 430, 300);
    await mover(mapa, 460, 330);
    await soltar(mapa, 460, 330);
    expect(enPantalla(mapa).x).toBeCloseTo(antes.x + 60, 1);
    expect(enPantalla(mapa).y).toBeCloseTo(antes.y + 30, 1);
  });

  it('arrastrar aunque no sea seleccionable también desplaza la vista', async () => {
    const mapa = montarMapa({ seleccionable: false });
    const antes = enPantalla(mapa);
    await arrastrar(mapa, { x: 400, y: 300 }, { x: 350, y: 300 });
    expect(enPantalla(mapa).x).toBeCloseTo(antes.x - 50, 3);
  });

  it('después de arrastrar aparece el botón para recentrar y vuelve a la vista inicial', async () => {
    const mapa = montarMapa();
    const antes = enPantalla(mapa);
    expect(mapa.find('[aria-label="Recentrar el mapa"]').exists()).toBe(false);

    await arrastrar(mapa, { x: 400, y: 300 }, { x: 500, y: 300 });
    await mapa.get('[aria-label="Recentrar el mapa"]').trigger('click');

    expect(enPantalla(mapa).x).toBeCloseTo(antes.x, 3);
    expect(mapa.find('[aria-label="Recentrar el mapa"]').exists()).toBe(false);
  });
});

describe('mapa-vivo: zoom', () => {
  it('el botón Acercar agranda la escala en 1,4 y Alejar la reduce en la misma proporción', async () => {
    const mapa = montarMapa();
    const inicial = enPantalla(mapa).r;
    await mapa.get('[aria-label="Acercar"]').trigger('click');
    expect(enPantalla(mapa).r).toBeCloseTo(inicial * FACTOR_DE_ZOOM, 3);
    await mapa.get('[aria-label="Alejar"]').trigger('click');
    expect(enPantalla(mapa).r).toBeCloseTo(inicial, 3);
  });

  it('el zoom de los botones deja fijo el centro de la pantalla', async () => {
    const mapa = montarMapa();
    const antes = enPantalla(mapa);
    await mapa.get('[aria-label="Acercar"]').trigger('click');
    expect(enPantalla(mapa).x - 400).toBeCloseTo((antes.x - 400) * FACTOR_DE_ZOOM, 3);
    expect(enPantalla(mapa).y - 300).toBeCloseTo((antes.y - 300) * FACTOR_DE_ZOOM, 3);
  });

  it('la rueda hacia arriba acerca y hacia abajo aleja', async () => {
    const mapa = montarMapa();
    const inicial = enPantalla(mapa).r;
    await lienzo(mapa).trigger('wheel', { deltaY: -100, clientX: 400, clientY: 300 });
    expect(enPantalla(mapa).r).toBeCloseTo(inicial * FACTOR_DE_ZOOM, 3);
    await lienzo(mapa).trigger('wheel', { deltaY: 100, clientX: 400, clientY: 300 });
    expect(enPantalla(mapa).r).toBeCloseTo(inicial, 3);
  });

  it('el zoom tiene un máximo de 1 m por píxel y un mínimo de 400 m por píxel', async () => {
    const mapa = montarMapa();
    for (let vez = 0; vez < 30; vez += 1) await mapa.get('[aria-label="Acercar"]').trigger('click');
    expect(metrosPorPixel(mapa)).toBeCloseTo(METROS_POR_PIXEL_MINIMO, 6);
    for (let vez = 0; vez < 40; vez += 1) await mapa.get('[aria-label="Alejar"]').trigger('click');
    expect(metrosPorPixel(mapa)).toBeCloseTo(METROS_POR_PIXEL_MAXIMO, 6);
  });
});

describe('mapa-vivo: siguiendo un viaje', () => {
  const PINES = [
    { id: 'origen', tipo: 'origen', etiqueta: 'Origen', lat: CENTRO.lat, lng: CENTRO.lng },
    { id: 'destino', tipo: 'destino', etiqueta: 'Destino', lat: CENTRO.lat + 0.01, lng: CENTRO.lng + 0.01 },
  ];
  const montarSeguimiento = () => montarMapa({ seguir: true, seleccionable: true, pines: PINES, zonas: [] });
  const estiloDelPin = (mapa) => mapa.get('.marcador-estatico').attributes('style');

  it('no se puede elegir un punto', async () => {
    const mapa = montarSeguimiento();
    await tocar(mapa, { x: 400, y: 300 });
    expect(mapa.emitted('elegir')).toBeUndefined();
  });

  it('no se puede arrastrar: los marcadores no se mueven', async () => {
    const mapa = montarSeguimiento();
    const antes = estiloDelPin(mapa);
    await arrastrar(mapa, { x: 400, y: 300 }, { x: 520, y: 380 });
    expect(estiloDelPin(mapa)).toBe(antes);
  });

  it('no ofrece los botones de zoom ni el de recentrar', () => {
    const mapa = montarSeguimiento();
    expect(mapa.find('[aria-label="Acercar"]').exists()).toBe(false);
    expect(mapa.find('[aria-label="Alejar"]').exists()).toBe(false);
  });

  it('al empezar a seguir descarta la vista que el usuario había movido', async () => {
    const mapa = montarMapa({ pines: PINES });
    await arrastrar(mapa, { x: 400, y: 300 }, { x: 500, y: 300 });
    expect(mapa.find('[aria-label="Recentrar el mapa"]').exists()).toBe(true);
    await mapa.setProps({ seguir: true });
    await mapa.setProps({ seguir: false });
    expect(mapa.find('[aria-label="Recentrar el mapa"]').exists()).toBe(false);
  });
});

describe('mapa-vivo: qué dibuja', () => {
  it('un círculo con el nombre por cada zona', () => {
    const zonas = [zonaDePrueba({ id: 'a', nombre: 'Centro' }), zonaDePrueba({ id: 'b', nombre: 'Costanera', centro: { lat: CENTRO.lat + 0.02, lng: CENTRO.lng } })];
    const mapa = montarMapa({ zonas });
    expect(mapa.findAll('circle[stroke-dasharray]')).toHaveLength(2);
    expect(mapa.text()).toContain('Centro');
    expect(mapa.text()).toContain('Costanera');
  });

  it('un marcador móvil con su etiqueta por cada chofer', () => {
    const choferes = [
      { id: 'c1', etiqueta: 'Marcos', lat: CENTRO.lat + 0.001, lng: CENTRO.lng },
      { id: 'c2', etiqueta: 'Lucía', lat: CENTRO.lat, lng: CENTRO.lng + 0.002 },
      { id: 'c3', etiqueta: 'Pedro', lat: CENTRO.lat - 0.002, lng: CENTRO.lng },
    ];
    const mapa = montarMapa({ choferes });
    const marcadores = mapa.findAll('.marcador-movil');
    expect(marcadores).toHaveLength(3);
    expect(marcadores.map((marcador) => marcador.text())).toEqual(['Marcos', 'Lucía', 'Pedro']);
  });

  it('un auto por cada chofer cercano', () => {
    const autos = [{ lat: CENTRO.lat, lng: CENTRO.lng }, { lat: CENTRO.lat + 0.001, lng: CENTRO.lng }];
    expect(montarMapa({ autos }).findAll('.auto-cercano')).toHaveLength(2);
  });

  it('la línea entre origen y destino solo aparece cuando están los dos', () => {
    const origen = { id: 'origen', tipo: 'origen', etiqueta: 'Origen', ...CENTRO };
    const destino = { id: 'destino', tipo: 'destino', etiqueta: 'Destino', lat: CENTRO.lat + 0.01, lng: CENTRO.lng };
    expect(montarMapa({ pines: [origen] }).find('line').exists()).toBe(false);
    expect(montarMapa({ pines: [origen, destino] }).findAll('line')).toHaveLength(1);
  });

  it('sin zonas ni puntos no dibuja nada ni ofrece zoom', () => {
    const mapa = montarMapa({ zonas: [] });
    expect(mapa.findAll('circle')).toHaveLength(0);
    expect(mapa.find('.marcador-estatico').exists()).toBe(false);
    expect(mapa.find('[aria-label="Acercar"]').exists()).toBe(false);
  });
});

describe('mapa-vivo: mapa base de calles', () => {
  const URL_BASE = 'https://tile.openstreetmap.org';
  const teselas = (mapa) => mapa.findAll('.teselas img');

  it('sin dirección de teselas no dibuja imágenes y muestra la cuadrícula', () => {
    const mapa = montarMapa({ urlTeselas: '' });
    expect(teselas(mapa)).toHaveLength(0);
    expect(mapa.text()).toContain('Cuadrícula');
  });

  it('con dirección dibuja las teselas bajo el SVG, con el origen como referer', () => {
    const mapa = montarMapa({ urlTeselas: URL_BASE });
    expect(teselas(mapa).length).toBeGreaterThan(0);
    for (const imagen of teselas(mapa)) {
      expect(imagen.attributes('src')).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
      expect(imagen.attributes('referrerpolicy')).toBe('origin');
    }
    expect(mapa.find('.teselas').element.nextElementSibling.tagName.toLowerCase()).toBe('svg');
  });

  it('el SVG está posicionado: sin eso el navegador pinta las teselas (posicionadas) encima de los marcadores', () => {
    const mapa = montarMapa({ urlTeselas: URL_BASE });
    expect(lienzo(mapa).classes()).toContain('relative');
  });

  it('mientras ninguna tesela cargó sigue la cuadrícula; al cargar una se reemplaza por el mapa y aparece la atribución', async () => {
    const mapa = montarMapa({ urlTeselas: URL_BASE });
    expect(mapa.text()).toContain('Cuadrícula');
    expect(mapa.text()).not.toContain('OpenStreetMap');
    await teselas(mapa)[0].trigger('load');
    expect(mapa.text()).not.toContain('Cuadrícula');
    expect(mapa.get('a').text()).toContain('OpenStreetMap');
  });

  it('una tesela que falla se quita, y si fallan todas queda la cuadrícula', async () => {
    const mapa = montarMapa({ urlTeselas: URL_BASE });
    const cantidad = teselas(mapa).length;
    await teselas(mapa)[0].trigger('error');
    expect(teselas(mapa)).toHaveLength(cantidad - 1);
    while (teselas(mapa).length > 0) await teselas(mapa)[0].trigger('error');
    expect(mapa.text()).toContain('Cuadrícula');
  });

  it('las teselas siguen el arrastre del mapa', async () => {
    const mapa = montarMapa({ urlTeselas: URL_BASE });
    const antes = teselas(mapa)[0].attributes('style');
    await presionar(mapa, 300, 300);
    await mover(mapa, 380, 300);
    await soltar(mapa, 380, 300);
    expect(teselas(mapa)[0].attributes('style')).not.toBe(antes);
  });
});
