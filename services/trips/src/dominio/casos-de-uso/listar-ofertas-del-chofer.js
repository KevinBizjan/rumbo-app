export function crearListarOfertasDelChofer({ ofertas, viajes, reloj }) {
  return async function listarOfertasDelChofer({ usuario }) {
    const vigentes = await ofertas.listarVigentesDelChofer(usuario.id, reloj.ahora());
    const conViaje = await Promise.all(vigentes.map(async (oferta) => ({ oferta, viaje: await viajes.buscarPorId(oferta.viajeId) })));
    return conViaje.filter(({ viaje }) => viaje.estaBuscandoChofer());
  };
}
