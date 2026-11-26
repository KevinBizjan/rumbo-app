export function crearEventosMemoria() {
  const publicados = [];
  const escuchadores = new Map();

  return {
    publicados,

    publicar(viajeId, evento) {
      publicados.push({ viajeId, evento });
      for (const escuchador of escuchadores.get(viajeId) ?? []) escuchador(evento);
    },

    suscribir(viajeId, escuchador) {
      if (!escuchadores.has(viajeId)) escuchadores.set(viajeId, new Set());
      escuchadores.get(viajeId).add(escuchador);
      return () => escuchadores.get(viajeId).delete(escuchador);
    },
  };
}
