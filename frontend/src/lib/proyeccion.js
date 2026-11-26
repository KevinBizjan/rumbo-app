const METROS_POR_GRADO = 111320;
const METROS_POR_PIXEL_MINIMO = 1;
const METROS_POR_PIXEL_MAXIMO = 400;

const limitar = (valor) => Math.min(Math.max(valor, METROS_POR_PIXEL_MINIMO), METROS_POR_PIXEL_MAXIMO);
const coseno = (lat) => Math.cos((lat * Math.PI) / 180);

export function crearVista({ centro, metrosPorPixel, ancho, alto }) {
  const cos = coseno(centro.lat);
  return {
    centro,
    metrosPorPixel,
    ancho,
    alto,
    aPantalla(punto) {
      return {
        x: ancho / 2 + ((punto.lng - centro.lng) * cos * METROS_POR_GRADO) / metrosPorPixel,
        y: alto / 2 - ((punto.lat - centro.lat) * METROS_POR_GRADO) / metrosPorPixel,
      };
    },
    aGeo({ x, y }) {
      return {
        lat: centro.lat - ((y - alto / 2) * metrosPorPixel) / METROS_POR_GRADO,
        lng: centro.lng + ((x - ancho / 2) * metrosPorPixel) / (cos * METROS_POR_GRADO),
      };
    },
    metrosAPantalla: (metros) => metros / metrosPorPixel,
  };
}

// Elige centro y escala para que todos los puntos entren en el área que dejan libre los márgenes (el panel de acciones).
export function ajustarVista(puntos, { ancho, alto, margen, metrosPorPixelMinimo = 2 }) {
  if (puntos.length === 0) return null;
  const lat0 = puntos.reduce((suma, punto) => suma + punto.lat, 0) / puntos.length;
  const lng0 = puntos.reduce((suma, punto) => suma + punto.lng, 0) / puntos.length;
  const cos = coseno(lat0);
  const este = puntos.map((punto) => (punto.lng - lng0) * cos * METROS_POR_GRADO);
  const norte = puntos.map((punto) => (punto.lat - lat0) * METROS_POR_GRADO);
  const [minX, maxX] = [Math.min(...este), Math.max(...este)];
  const [minY, maxY] = [Math.min(...norte), Math.max(...norte)];

  const libreX = Math.max(ancho - margen.izquierda - margen.derecha, 1);
  const libreY = Math.max(alto - margen.arriba - margen.abajo, 1);
  const metrosPorPixel = limitar(Math.max((maxX - minX) / libreX, (maxY - minY) / libreY, metrosPorPixelMinimo));

  // El centro del área libre no coincide con el de la pantalla: se corre el centro de la vista en sentido contrario.
  const desfaseX = (margen.izquierda - margen.derecha) / 2;
  const desfaseY = (margen.arriba - margen.abajo) / 2;
  const centroEste = (minX + maxX) / 2 - desfaseX * metrosPorPixel;
  const centroNorte = (minY + maxY) / 2 + desfaseY * metrosPorPixel;
  return {
    centro: { lat: lat0 + centroNorte / METROS_POR_GRADO, lng: lng0 + centroEste / (cos * METROS_POR_GRADO) },
    metrosPorPixel,
  };
}

// Arrastrar el mapa dxPx hacia la derecha mueve el centro de la vista hacia la izquierda.
export function desplazarVista(vista, dxPx, dyPx) {
  const centro = vista.aGeo({ x: vista.ancho / 2 - dxPx, y: vista.alto / 2 - dyPx });
  return { centro, metrosPorPixel: vista.metrosPorPixel };
}

// Cambia la escala dejando fijo el punto del mapa que está bajo `ancla` (en píxeles).
export function acercarVista(vista, factor, ancla) {
  const metrosPorPixel = limitar(vista.metrosPorPixel / factor);
  const geoAncla = vista.aGeo(ancla);
  const escalada = crearVista({ centro: vista.centro, metrosPorPixel, ancho: vista.ancho, alto: vista.alto });
  const donde = escalada.aPantalla(geoAncla);
  return desplazarVista(escalada, ancla.x - donde.x, ancla.y - donde.y);
}
