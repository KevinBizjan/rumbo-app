const METROS_POR_GRADO = 111_320;

export const CENTRO_RESISTENCIA = { lat: -27.4512, lng: -58.9867 };

export function desplazar({ lat, lng }, { norteM, esteM }) {
  return {
    lat: lat + norteM / METROS_POR_GRADO,
    lng: lng + esteM / (METROS_POR_GRADO * Math.cos((lat * Math.PI) / 180)),
  };
}

// La raíz cuadrada reparte los puntos parejo sobre el área del círculo y no los amontona en el centro.
export function puntoAleatorio(centro, radioM, azar = Math.random) {
  const distanciaM = radioM * Math.sqrt(azar());
  const angulo = 2 * Math.PI * azar();
  return desplazar(centro, { norteM: distanciaM * Math.sin(angulo), esteM: distanciaM * Math.cos(angulo) });
}
