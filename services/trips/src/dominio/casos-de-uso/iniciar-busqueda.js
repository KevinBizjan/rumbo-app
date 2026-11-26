import { filtrarAptos } from '../filtrar-aptos.js';
import { crearOleadas } from '../oleadas.js';
import { calcularVentana } from '../ventana.js';

export function crearIniciarBusqueda({ ubicaciones, choferes, viajes, busqueda }) {
  return async function iniciarBusqueda({ viaje, ahora }) {
    const candidatos = await ubicaciones.buscarCandidatos({
      lat: viaje.origen.lat,
      lng: viaje.origen.lng,
      radioM: busqueda.radioM,
      limite: busqueda.candidatosMax,
    });
    const inicio = viaje.programadoPara ?? ahora;
    const ventana = calcularVentana({ inicio, duracionEstS: viaje.duracionEstS, margenMin: busqueda.margenMin });
    const aptos = await filtrarAptos({
      candidatos,
      choferes,
      viajes,
      ventana,
      incluirActivosAhora: viaje.programadoPara === null,
    });

    return crearOleadas({
      viajeId: viaje.id,
      choferIds: aptos.map((candidato) => candidato.choferId),
      oleadaTamano: busqueda.oleadaTamano,
      ofertaTtlS: busqueda.ofertaTtlS,
      ahora,
    });
  };
}
