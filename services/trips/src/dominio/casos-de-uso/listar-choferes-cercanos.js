import { filtrarAptos } from '../filtrar-aptos.js';
import { calcularVentana } from '../ventana.js';

// Solo posiciones: sin id, nombre ni patente. Es una pista para la pantalla, la asignación se decide al aceptar.
export function crearListarChoferesCercanos({ ubicaciones, choferes, viajes, reloj, busqueda }) {
  return async function listarChoferesCercanos({ lat, lng }) {
    const candidatos = await ubicaciones.buscarCandidatos({ lat, lng, radioM: busqueda.radioM, limite: busqueda.candidatosMax });
    const ventana = calcularVentana({ inicio: reloj.ahora(), duracionEstS: 0, margenMin: busqueda.margenMin });
    const aptos = await filtrarAptos({ candidatos, choferes, viajes, ventana, incluirActivosAhora: true });
    return {
      radioM: busqueda.radioM,
      items: aptos.map((candidato) => ({ lat: candidato.lat, lng: candidato.lng })),
    };
  };
}
