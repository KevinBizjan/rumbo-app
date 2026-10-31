import { distanciaEnMetros } from '../../dominio/distancia.js';

export function crearClienteUbicacionesMemoria() {
  const posiciones = new Map();
  const recorridos = new Map();
  let caido = false;

  return {
    async buscarCandidatos({ lat, lng, radioM, limite }) {
      if (caido) return [];
      return [...posiciones.entries()]
        .map(([choferId, posicion]) => ({ choferId, distanciaM: Math.round(distanciaEnMetros({ lat, lng }, posicion)), lat: posicion.lat, lng: posicion.lng }))
        .filter((candidato) => candidato.distanciaM <= radioM)
        .sort((a, b) => a.distanciaM - b.distanciaM)
        .slice(0, limite);
    },

    async obtenerPosicion(choferId) {
      if (caido || !posiciones.has(choferId)) return null;
      return { ...posiciones.get(choferId) };
    },

    // Un chofer sin recorrido cargado se trata como si location no hubiera respondido.
    async obtenerRecorrido({ choferId }) {
      if (caido || !recorridos.has(choferId)) return null;
      return { distanciaM: recorridos.get(choferId) };
    },

    fijarPosicion(choferId, { lat, lng, actualizadoEn }) {
      posiciones.set(choferId, { lat, lng, actualizadoEn });
    },

    fijarRecorrido(choferId, distanciaM) {
      recorridos.set(choferId, distanciaM);
    },

    caer() {
      caido = true;
    },

    recuperar() {
      caido = false;
    },
  };
}
