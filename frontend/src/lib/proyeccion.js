const METROS_POR_GRADO = 111320;
const EXTENSION_MINIMA = 1e-5;

export function proyectar(puntos, { ancho, alto, margen = { arriba: 40, abajo: 40, izquierda: 40, derecha: 40 } }) {
  if (puntos.length === 0) return null;
  const lat0 = puntos.reduce((suma, punto) => suma + punto.lat, 0) / puntos.length;
  const lng0 = puntos.reduce((suma, punto) => suma + punto.lng, 0) / puntos.length;
  const aPlano = (punto) => ({ x: (punto.lng - lng0) * Math.cos((lat0 * Math.PI) / 180), y: -(punto.lat - lat0) });

  const planos = puntos.map(aPlano);
  const xs = planos.map((punto) => punto.x);
  const ys = planos.map((punto) => punto.y);
  const extensionX = Math.max(Math.max(...xs) - Math.min(...xs), EXTENSION_MINIMA);
  const extensionY = Math.max(Math.max(...ys) - Math.min(...ys), EXTENSION_MINIMA);

  const libreX = Math.max(ancho - margen.izquierda - margen.derecha, 1);
  const libreY = Math.max(alto - margen.arriba - margen.abajo, 1);
  const escala = Math.min(libreX / extensionX, libreY / extensionY);
  const medioX = (Math.max(...xs) + Math.min(...xs)) / 2;
  const medioY = (Math.max(...ys) + Math.min(...ys)) / 2;
  const centroX = margen.izquierda + libreX / 2;
  const centroY = margen.arriba + libreY / 2;

  return {
    aPantalla(punto) {
      const plano = aPlano(punto);
      return { x: centroX + (plano.x - medioX) * escala, y: centroY + (plano.y - medioY) * escala };
    },
    metrosAPantalla: (metros) => (metros / METROS_POR_GRADO) * escala,
  };
}
