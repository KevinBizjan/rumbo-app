// Los candidatos de location son una pista: se filtran contra la base y la decisión final se toma al aceptar, bajo bloqueo.
export async function filtrarAptos({ candidatos, choferes, viajes, ventana, incluirActivosAhora }) {
  const ids = candidatos.map((candidato) => candidato.choferId);
  if (ids.length === 0) return [];

  const [disponibles, ocupados] = await Promise.all([
    choferes.buscarDisponibles(ids),
    viajes.buscarChoferesOcupados({ choferIds: ids, ventana, incluirActivosAhora }),
  ]);
  const aptos = new Set(disponibles.map((chofer) => chofer.usuarioId));
  for (const choferId of ocupados) aptos.delete(choferId);
  return candidatos.filter((candidato) => aptos.has(candidato.choferId));
}
