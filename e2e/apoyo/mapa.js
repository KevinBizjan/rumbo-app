import { expect } from '@playwright/test';
import { ESPERAS, VIAJE } from '../datos.js';

// El mapa es un SVG: no tiene elementos por lugar. Para tocar una coordenada se calibra primero con
// dos toques (el campo muestra la coordenada elegida) y con eso se calcula el píxel del punto buscado.
const LADO_IZQUIERDO_OCUPADO_PX = 520;
const MARGEN_DERECHO_PX = 80;
const MARGEN_SUPERIOR_PX = 120;
const MARGEN_INFERIOR_PX = 40;
const VECES_QUE_SE_ALEJA_COMO_MAXIMO = 8;
const TOLERANCIA_DEL_TOQUE_M = 300;
const METROS_POR_GRADO = 111320;

const CALIBRACION = { primero: { x: 0.6, y: 0.4 }, segundo: { x: 0.85, y: 0.75 } };

const campoDe = (pagina, nombre) => pagina.getByRole('button', { name: new RegExp(`^${nombre}`) });

async function coordenadasDe(campo) {
  const coincidencia = (await campo.innerText()).match(/(-?\d+\.\d+), (-?\d+\.\d+)/);
  return coincidencia ? { lat: Number(coincidencia[1]), lng: Number(coincidencia[2]) } : null;
}

async function tocar(pagina, campo, pixel) {
  const anterior = await coordenadasDe(campo);
  await campo.click();
  await pagina.mouse.click(pixel.x, pixel.y);
  await expect.poll(() => coordenadasDe(campo), { timeout: ESPERAS.pantallaMs }).not.toEqual(anterior);
  return coordenadasDe(campo);
}

async function calibrar(pagina, campo, caja) {
  const enCaja = ({ x, y }) => ({ x: caja.x + caja.width * x, y: caja.y + caja.height * y });
  const pixelA = enCaja(CALIBRACION.primero);
  const pixelB = enCaja(CALIBRACION.segundo);
  const geoA = await tocar(pagina, campo, pixelA);
  const geoB = await tocar(pagina, campo, pixelB);
  return {
    aPixel: (punto) => ({
      x: pixelA.x + ((punto.lng - geoA.lng) * (pixelB.x - pixelA.x)) / (geoB.lng - geoA.lng),
      y: pixelA.y + ((punto.lat - geoA.lat) * (pixelB.y - pixelA.y)) / (geoB.lat - geoA.lat),
    }),
  };
}

function distanciaEnMetros(a, b) {
  const norte = (a.lat - b.lat) * METROS_POR_GRADO;
  const este = (a.lng - b.lng) * METROS_POR_GRADO * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(norte, este);
}

export async function elegirPunto(pagina, nombreDelCampo, punto) {
  const campo = campoDe(pagina, nombreDelCampo);
  const mapa = pagina.getByRole('img', { name: 'Mapa en vivo' });
  const caja = await mapa.boundingBox();
  const libre = {
    izquierda: caja.x + LADO_IZQUIERDO_OCUPADO_PX,
    derecha: caja.x + caja.width - MARGEN_DERECHO_PX,
    arriba: caja.y + MARGEN_SUPERIOR_PX,
    abajo: caja.y + caja.height - MARGEN_INFERIOR_PX,
  };
  const dentro = ({ x, y }) => x >= libre.izquierda && x <= libre.derecha && y >= libre.arriba && y <= libre.abajo;

  for (let alejadas = 0; alejadas <= VECES_QUE_SE_ALEJA_COMO_MAXIMO; alejadas++) {
    const { aPixel } = await calibrar(pagina, campo, caja);
    const pixel = aPixel(punto);
    if (dentro(pixel)) {
      const elegido = await tocar(pagina, campo, pixel);
      expect(distanciaEnMetros(elegido, punto), `el toque cayó lejos de ${nombreDelCampo}`).toBeLessThan(TOLERANCIA_DEL_TOQUE_M);
      return;
    }
    await pagina.getByRole('button', { name: 'Alejar' }).click();
  }
  throw new Error(`El punto ${JSON.stringify(punto)} no entra en el mapa ni alejándolo ${VECES_QUE_SE_ALEJA_COMO_MAXIMO} veces`);
}

export async function elegirTrayecto(pagina, trayecto = VIAJE) {
  await elegirPunto(pagina, 'Origen', trayecto.origen);
  await elegirPunto(pagina, 'Destino', trayecto.destino);
}
