export function crearPurgarHistorial({ ubicaciones, politicaRetencion, reloj }) {
  return async function purgarHistorial() {
    return ubicaciones.purgar({ antesDe: politicaRetencion.corteDePurga(reloj.ahora()) });
  };
}
