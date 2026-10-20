export function representarViaje(viaje, { sinPasajero = false } = {}) {
  const representacion = {
    id: viaje.id,
    estado: viaje.estado,
    pasajeroId: viaje.pasajeroId,
    choferId: viaje.choferId,
    origen: viaje.origen,
    destino: viaje.destino,
    programadoPara: viaje.programadoPara,
    distanciaEstM: viaje.distanciaEstM,
    duracionEstS: viaje.duracionEstS,
    precioEstimadoCent: viaje.precioEstimadoCent,
    distanciaRealM: viaje.distanciaRealM,
    duracionRealS: viaje.duracionRealS,
    precioFinalCent: viaje.precioFinalCent,
    baseTarifaFinal: viaje.baseTarifaFinal,
    canceladoPor: viaje.canceladoPor,
    motivoCancelacion: viaje.motivoCancelacion,
    creadoEn: viaje.creadoEn,
    asignadoEn: viaje.asignadoEn,
    finalizadoEn: viaje.finalizadoEn,
    version: viaje.version,
  };
  if (sinPasajero) delete representacion.pasajeroId;
  return representacion;
}

export function representarOferta({ oferta, viaje }) {
  return {
    viajeId: viaje.id,
    origen: viaje.origen,
    destino: viaje.destino,
    precioEstimadoCent: viaje.precioEstimadoCent,
    venceEn: oferta.venceEn,
  };
}

export function representarCobro(cobro) {
  return {
    id: cobro.id,
    montoCent: cobro.montoCent,
    estado: cobro.estado,
    referencia: cobro.referencia,
    creadoEn: cobro.creadoEn,
  };
}

export function representarChofer(chofer) {
  return {
    id: chofer.usuarioId,
    nombre: chofer.nombre,
    patente: chofer.patente,
    modelo: chofer.modelo,
    habilitado: chofer.habilitado,
    disponible: chofer.disponible,
  };
}
