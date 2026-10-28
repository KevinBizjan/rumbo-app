import { ChoferOcupado, ViajeNoDisponible } from '../../dominio/errores.js';
import { seSolapan } from '../../dominio/ventana.js';
import { Viaje } from '../../dominio/viaje.js';
import { crearTablasMemoria } from './tablas-memoria.js';

const ESTADOS_EN_AGENDA = ['asignado', 'chofer_en_camino', 'en_curso'];

export function crearRepositorioViajesMemoria(tablas = crearTablasMemoria()) {
  function leer(id) {
    const datos = tablas.viajes.get(id);
    return datos ? new Viaje(structuredClone(datos)) : null;
  }

  return {
    async crear(viaje) {
      if (tablas.viajes.has(viaje.id)) throw new Error(`Ya existe el viaje ${viaje.id}`);
      verificarRestricciones(viaje, tablas.viajes.values());
      tablas.viajes.set(viaje.id, structuredClone(viaje));
      return leer(viaje.id);
    },

    async buscarPorId(id) {
      return leer(id);
    },

    // El mutex de la unidad de trabajo ya serializa las transacciones: no hace falta retener nada más.
    async bloquearPorId(id) {
      return leer(id);
    },

    async guardar(viaje) {
      const guardado = tablas.viajes.get(viaje.id);
      if (!guardado || guardado.version !== viaje.version) throw new ViajeNoDisponible();
      verificarRestricciones(viaje, tablas.viajes.values());
      tablas.viajes.set(viaje.id, { ...structuredClone(viaje), version: viaje.version + 1 });
      return leer(viaje.id);
    },

    async buscarChoferesOcupados({ choferIds, ventana }) {
      const buscados = new Set(choferIds);
      const ocupados = new Set();
      for (const viaje of tablas.viajes.values()) {
        const ocupa = ocupaAhora(viaje) || (ocupaAgenda(viaje) && seSolapan(viaje.ventana, ventana));
        if (buscados.has(viaje.choferId) && ocupa) ocupados.add(viaje.choferId);
      }
      return [...ocupados];
    },

    async bloquearConOfertasVencidas({ ahora, limite }) {
      const vencidas = [...tablas.ofertas.values()].filter((oferta) => oferta.estado === 'pendiente' && oferta.venceEn <= ahora);
      const ids = new Set(vencidas.map((oferta) => oferta.viajeId));
      return [...tablas.viajes.values()]
        .filter((viaje) => ids.has(viaje.id) && ['solicitado', 'programado'].includes(viaje.estado))
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, limite)
        .map((viaje) => leer(viaje.id));
    },

    async registrarCobro(cobro) {
      if (tablas.cobros.has(cobro.viajeId)) throw new Error(`El viaje ${cobro.viajeId} ya tiene un cobro`);
      tablas.cobros.set(cobro.viajeId, structuredClone(cobro));
    },

    async buscarCobro(viajeId) {
      const cobro = tablas.cobros.get(viajeId);
      return cobro ? structuredClone(cobro) : null;
    },
  };
}

// Replica el índice viajes_un_activo_por_chofer y la restricción viajes_sin_solapamiento de la base.
function verificarRestricciones(viaje, existentes) {
  if (viaje.choferId === null) return;
  for (const otro of existentes) {
    if (otro.id === viaje.id || otro.choferId !== viaje.choferId) continue;
    const dosActivosAhora = ocupaAhora(viaje) && ocupaAhora(otro);
    const ventanasSolapadas = ocupaAgenda(viaje) && ocupaAgenda(otro) && seSolapan(viaje.ventana, otro.ventana);
    if (dosActivosAhora || ventanasSolapadas) throw new ChoferOcupado();
  }
}

function ocupaAhora(viaje) {
  return ['chofer_en_camino', 'en_curso'].includes(viaje.estado)
    || (viaje.estado === 'asignado' && viaje.programadoPara === null);
}

function ocupaAgenda(viaje) {
  return ESTADOS_EN_AGENDA.includes(viaje.estado);
}
