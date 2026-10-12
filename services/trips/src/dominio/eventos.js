export function eventoDeEstado(viaje) {
  return {
    tipo: 'estado',
    datos: {
      viajeId: viaje.id,
      estado: viaje.estado,
      choferId: viaje.choferId,
      version: viaje.version,
      actualizadoEn: viaje.actualizadoEn.toISOString(),
    },
  };
}
