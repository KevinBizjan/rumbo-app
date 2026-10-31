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

export function representarNotificacion(notificacion) {
  return {
    id: notificacion.id,
    tipo: notificacion.tipo,
    mensaje: notificacion.mensaje,
    viajeId: notificacion.viajeId,
    leida: notificacion.leida,
    creadoEn: notificacion.creadoEn,
  };
}

export function representarZona(zona) {
  return {
    id: zona.id,
    nombre: zona.nombre,
    centro: { lat: zona.centro.lat, lng: zona.centro.lng },
    radioM: zona.radioM,
    activa: zona.activa,
  };
}

export function representarTarifa(parametros) {
  return {
    baseCent: parametros.baseCent,
    porKmCent: parametros.porKmCent,
    porMinCent: parametros.porMinCent,
    minimaCent: parametros.minimaCent,
    distanciaMaxM: parametros.distanciaMaxM,
  };
}

export function representarChoferConPosicion(chofer, posicion) {
  return {
    id: chofer.usuarioId,
    nombre: chofer.nombre,
    patente: chofer.patente,
    modelo: chofer.modelo,
    posicion: posicion && {
      lat: posicion.lat,
      lng: posicion.lng,
      actualizadoEn: new Date(posicion.actualizadoEn).toISOString(),
    },
  };
}

export function representarSeguimiento({ viaje, chofer, posicion }) {
  return { estado: viaje.estado, chofer: representarChoferConPosicion(chofer, posicion) };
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
