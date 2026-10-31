import { config } from '../config.js';
import { hora } from './formato.js';

const TIMEOUT_MS = 1500;

export const SERVICIOS = [
  { nombre: 'identity', url: config.identity },
  { nombre: 'trips', url: config.trips },
  { nombre: 'location', url: config.location },
];

export function clasificar({ vivo, listo }) {
  if (!vivo) return 'caido';
  return listo ? 'sano' : 'degradado';
}

export function describirCambio({ nombre, anterior, actual, instante }) {
  if (actual === 'caido') return `${nombre} caído a las ${hora(instante)}`;
  if (anterior === 'caido') return `${nombre} volvió a las ${hora(instante)}`;
  return `${nombre} ${actual === 'sano' ? 'está listo' : 'responde pero su base no está lista'} (${hora(instante)})`;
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

export async function medir(servicio) {
  const vivo = await sondear(`${servicio.url}/health`);
  const listo = vivo.ok ? await sondear(`${servicio.url}/ready`) : { ok: false };
  const medida = { vivo: vivo.ok, listo: listo.ok, ms: vivo.ms };
  return { servicio, ...medida, estado: clasificar(medida) };
}
