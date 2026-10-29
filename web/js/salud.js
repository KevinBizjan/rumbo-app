import { config } from './config.js';
import { el, insignia } from './ui.js';
import { hora } from './formato.js';

const TIMEOUT_MS = 1500;

export const SERVICIOS = [
  { nombre: 'identity', url: config.identity, rutaVivo: '/health', rutaListo: '/ready' },
  { nombre: 'trips', url: config.trips, rutaVivo: '/health', rutaListo: '/ready' },
  { nombre: 'location', url: config.location, rutaVivo: '/health', rutaListo: '/ready' },
  { nombre: 'web', url: config.web, rutaVivo: '/', rutaListo: '/' },
];

export function clasificar({ vivo, listo }) {
  if (!vivo) return 'caido';
  return listo ? 'sano' : 'degradado';
}

export function describirCambio({ nombre, anterior, actual, instante }) {
  if (actual === 'caido') return `${nombre} caído ${hora(instante)}`;
  if (anterior === 'caido') return `${nombre} de vuelta ${hora(instante)}`;
  return `${nombre} ${actual === 'sano' ? 'listo' : 'sin base lista'} ${hora(instante)}`;
}

async function sondear(url) {
  const inicio = performance.now();
  try {
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
    return { ok: respuesta.ok, ms: Math.round(performance.now() - inicio) };
  } catch {
    return { ok: false, ms: null };
  }
}

async function medir(servicio) {
  const vivo = await sondear(`${servicio.url}${servicio.rutaVivo}`);
  const listo = vivo.ok ? await sondear(`${servicio.url}${servicio.rutaListo}`) : { ok: false };
  return { vivo: vivo.ok, listo: listo.ok, ms: vivo.ms };
}

export function iniciarMonitor({ intervaloMs = 2000, alMedir, alCambiar }) {
  const anteriores = new Map();
  async function ciclo() {
    const medidas = await Promise.all(SERVICIOS.map(async (servicio) => ({ servicio, ...(await medir(servicio)) })));
    for (const medida of medidas) {
      const actual = clasificar(medida);
      const anterior = anteriores.get(medida.servicio.nombre);
      if (anterior !== undefined && anterior !== actual) {
        alCambiar(describirCambio({ nombre: medida.servicio.nombre, anterior, actual, instante: new Date() }), actual);
      }
      anteriores.set(medida.servicio.nombre, actual);
    }
    alMedir(medidas.map((medida) => ({ ...medida, estado: clasificar(medida) })));
  }
  ciclo();
  const temporizador = setInterval(ciclo, intervaloMs);
  return () => clearInterval(temporizador);
}

export function dibujarTarjetas(contenedor, medidas) {
  contenedor.replaceChildren(...medidas.map((medida) => el('div', { class: 'tarjeta' },
    el('strong', {}, medida.servicio.nombre),
    ' ',
    insignia(medida.estado, { sano: 'listo', degradado: 'vivo, no listo', caido: 'caído' }[medida.estado]),
    el('div', {}, medida.ms === null ? 'sin respuesta' : `${medida.ms} ms`))));
}
