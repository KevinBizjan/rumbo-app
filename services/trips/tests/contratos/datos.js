import { randomUUID } from 'node:crypto';
import { Oferta } from '../../src/dominio/oferta.js';
import { Viaje } from '../../src/dominio/viaje.js';

export const AHORA = new Date('2026-10-01T12:00:00.123Z');

export function viajeDePrueba(cambios = {}) {
  const viaje = Viaje.solicitar({
    pasajeroId: randomUUID(),
    origen: { lat: -27.4512, lng: -58.9867 },
    destino: { lat: -27.4612, lng: -58.9767 },
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
    ahora: AHORA,
  });
  return Object.assign(viaje, cambios);
}

export function viajeAsignado({ choferId, inicio, fin, programadoPara = null, estado = 'asignado', ...resto }) {
  return viajeDePrueba({
    choferId,
    estado,
    programadoPara,
    ventana: { inicio: new Date(inicio), fin: new Date(fin) },
    asignadoEn: AHORA,
    ...resto,
  });
}

export async function crearChofer(choferes, usuarioId = randomUUID()) {
  await choferes.guardarPerfil({ usuarioId, nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios', ahora: AHORA });
  return usuarioId;
}

export function ofertaDePrueba({ viajeId, choferId, ...cambios }) {
  return new Oferta({
    id: randomUUID(), viajeId, choferId, orden: 1, oleada: 1, estado: 'pendiente',
    venceEn: new Date('2026-10-01T12:00:20.000Z'), creadoEn: AHORA, respondidaEn: null, ...cambios,
  });
}
