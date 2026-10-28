import { crearOleadas } from '../oleadas.js';
import { calcularVentana } from '../ventana.js';

// Los candidatos de location son una pista: se filtran contra la base y la decisión final se toma al aceptar, bajo bloqueo.
export function crearIniciarBusqueda({ ubicaciones, choferes, viajes, busqueda }) {
  return async function iniciarBusqueda({ viaje, ahora }) {
    const candidatos = await ubicaciones.buscarCandidatos({
      lat: viaje.origen.lat,
      lng: viaje.origen.lng,
      radioM: busqueda.radioM,
      limite: busqueda.candidatosMax,
    });
    const ids = candidatos.map((candidato) => candidato.choferId);
    if (ids.length === 0) return [];

    const inicio = viaje.programadoPara ?? ahora;
    const ventana = calcularVentana({ inicio, duracionEstS: viaje.duracionEstS, margenMin: busqueda.margenMin });
    const [disponibles, ocupados] = await Promise.all([
      choferes.buscarDisponibles(ids),
      viajes.buscarChoferesOcupados({ choferIds: ids, ventana, incluirActivosAhora: viaje.programadoPara === null }),
    ]);
    const aptos = new Set(disponibles.map((chofer) => chofer.usuarioId));
    for (const choferId of ocupados) aptos.delete(choferId);

    return crearOleadas({
      viajeId: viaje.id,
      choferIds: ids.filter((choferId) => aptos.has(choferId)),
      oleadaTamano: busqueda.oleadaTamano,
      ofertaTtlS: busqueda.ofertaTtlS,
      ahora,
    });
  };
}
