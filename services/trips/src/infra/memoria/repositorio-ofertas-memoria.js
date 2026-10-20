import { NoEncontrado } from '../../dominio/errores.js';
import { Oferta } from '../../dominio/oferta.js';
import { crearTablasMemoria } from './tablas-memoria.js';

export function crearRepositorioOfertasMemoria(tablas = crearTablasMemoria()) {
  const leer = (datos) => (datos ? new Oferta(structuredClone(datos)) : null);
  const delViaje = (viajeId) => [...tablas.ofertas.values()].filter((oferta) => oferta.viajeId === viajeId);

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
      return leer(delViaje(viajeId).find((oferta) => oferta.choferId === choferId));
    },

    async listarDelViaje(viajeId) {
      return delViaje(viajeId).sort((a, b) => a.orden - b.orden).map(leer);
    },

    async listarVigentesDelChofer(choferId, ahora) {
      return [...tablas.ofertas.values()]
        .filter((oferta) => oferta.choferId === choferId && oferta.estado === 'pendiente' && oferta.venceEn > ahora)
        .sort((a, b) => a.venceEn - b.venceEn || a.viajeId.localeCompare(b.viajeId))
        .map(leer);
    },

    async guardar(oferta) {
      const existente = tablas.ofertas.get(oferta.id);
      if (!existente) throw new NoEncontrado();
      tablas.ofertas.set(oferta.id, {
        ...existente,
        estado: oferta.estado,
        venceEn: oferta.venceEn,
        respondidaEn: oferta.respondidaEn,
      });
    },

    async cancelarAbiertas(viajeId) {
      for (const oferta of delViaje(viajeId)) {
        if (oferta.estado === 'pendiente' || oferta.estado === 'en_espera') oferta.estado = 'cancelada';
      }
    },
  };
}
