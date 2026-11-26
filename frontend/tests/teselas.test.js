import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crearVista } from '../src/lib/proyeccion.js';
import { teselasVisibles, zoomParaEscala } from '../src/lib/teselas.js';

const RESISTENCIA = { lat: -27.4512, lng: -58.9867 };
const URL_BASE = 'https://tile.openstreetmap.org';
const vistaDe = (metrosPorPixel, ancho = 800, alto = 600) => crearVista({ centro: RESISTENCIA, metrosPorPixel, ancho, alto });

describe('zoomParaEscala', () => {
  it('a 1 m por píxel en Resistencia corresponde al zoom 17', () => {
    assert.equal(zoomParaEscala(RESISTENCIA.lat, 1), 17);
  });

  it('alejar la vista baja el zoom y acercarla lo sube', () => {
    assert.ok(zoomParaEscala(RESISTENCIA.lat, 20) < zoomParaEscala(RESISTENCIA.lat, 5));
  });

  it('nunca sale del rango que sirven las teselas', () => {
    assert.equal(zoomParaEscala(RESISTENCIA.lat, 0.00001), 19);
    assert.equal(zoomParaEscala(RESISTENCIA.lat, 100000000), 0);
  });
});

describe('teselasVisibles', () => {
  it('sin dirección configurada no hay teselas', () => {
    assert.deepEqual(teselasVisibles(vistaDe(5), ''), []);
  });

  it('cubre toda la pantalla, sin huecos entre teselas contiguas', () => {
    const vista = vistaDe(5);
    const teselas = teselasVisibles(vista, URL_BASE);
    assert.ok(teselas.length > 0);
    assert.ok(Math.min(...teselas.map((t) => t.x)) <= 0);
    assert.ok(Math.min(...teselas.map((t) => t.y)) <= 0);
    assert.ok(Math.max(...teselas.map((t) => t.x + t.ancho)) >= vista.ancho);
    assert.ok(Math.max(...teselas.map((t) => t.y + t.alto)) >= vista.alto);
  });

  it('la tesela que contiene al centro de la vista se dibuja alrededor del centro de la pantalla', () => {
    const vista = vistaDe(5);
    const delCentro = teselasVisibles(vista, URL_BASE).find((t) => t.x <= vista.ancho / 2 && t.x + t.ancho >= vista.ancho / 2 && t.y <= vista.alto / 2 && t.y + t.alto >= vista.alto / 2);
    assert.ok(delCentro);
  });

  it('el tamaño de la tesela en pantalla coincide con la escala de la vista', () => {
    const vista = vistaDe(5);
    const [tesela] = teselasVisibles(vista, URL_BASE);
    const zoom = Number(tesela.clave.split('/')[0]);
    const metrosPorTesela = 156543.03392 * Math.cos((RESISTENCIA.lat * Math.PI) / 180) * 256 / 2 ** zoom;
    assert.ok(Math.abs((tesela.ancho - 0.5) * vista.metrosPorPixel - metrosPorTesela) / metrosPorTesela < 0.01);
  });

  it('arma la dirección con zoom, columna y fila', () => {
    const [tesela] = teselasVisibles(vistaDe(5), URL_BASE);
    assert.equal(tesela.url, `${URL_BASE}/${tesela.clave}.png`);
    assert.match(tesela.clave, /^\d+\/\d+\/\d+$/);
  });

  it('en un mapa muy grande baja el zoom para no pedir cientos de teselas', () => {
    const teselas = teselasVisibles(vistaDe(1, 4000, 3000), URL_BASE);
    assert.ok(teselas.length > 0 && teselas.length <= 80);
  });

  it('las claves no se repiten', () => {
    const claves = teselasVisibles(vistaDe(3), URL_BASE).map((t) => t.clave);
    assert.equal(new Set(claves).size, claves.length);
  });
});
