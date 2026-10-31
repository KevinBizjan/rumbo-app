export function crearListarViajesDelOperador({ listarViajesEnCurso, choferes, ubicaciones }) {
  return async function listarViajesDelOperador({ estado = null } = {}) {
    const viajes = await listarViajesEnCurso({ estado });
    const ids = [...new Set(viajes.map((viaje) => viaje.choferId).filter(Boolean))];
    // Si location no responde la posición es null: nunca se muestra una vencida ni la de otro chofer.
    const detalles = new Map(await Promise.all(ids.map(async (id) => [id, {
      chofer: await choferes.buscarPorId(id),
      posicion: await ubicaciones.obtenerPosicion(id),
    }])));
    return viajes.map((viaje) => ({ viaje, ...(detalles.get(viaje.choferId) ?? { chofer: null, posicion: null }) }));
  };
}
