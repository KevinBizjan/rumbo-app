import { Oferta } from '../../dominio/oferta.js';
import { crearTablasMemoria } from './tablas-memoria.js';

export function crearRepositorioOfertasMemoria(tablas = crearTablasMemoria()) {
  const leer = (datos) => (datos ? new Oferta(structuredClone(datos)) : null);

  return {
    async crear(oferta) {
      for (const existente of tablas.ofertas.values()) {
        if (existente.viajeId === oferta.viajeId && existente.choferId === oferta.choferId) {
          throw new Error(`El chofer ${oferta.choferId} ya tiene una oferta para el viaje ${oferta.viajeId}`);
        }
      }
      tablas.ofertas.set(oferta.id, structuredClone(oferta));
    },

    async buscarPorViajeYChofer(viajeId, choferId) {
      for (const oferta of tablas.ofertas.values()) {
        if (oferta.viajeId === viajeId && oferta.choferId === choferId) return leer(oferta);
      }
      return null;
    },
  };
}
