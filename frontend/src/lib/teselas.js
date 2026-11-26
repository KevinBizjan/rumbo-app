const ZOOM_MAXIMO = 19;
const TESELAS_MAXIMAS = 80;
const METROS_POR_PIXEL_EN_EL_ECUADOR_ZOOM_0 = 156543.03392;
const SUPERPOSICION_PX = 0.5;

const aRadianes = (grados) => (grados * Math.PI) / 180;
const aGrados = (radianes) => (radianes * 180) / Math.PI;
const limitar = (valor, minimo, maximo) => Math.min(Math.max(valor, minimo), maximo);

const columnaDe = (lng, n) => ((lng + 180) / 360) * n;
const filaDe = (lat, n) => {
  const radianes = aRadianes(lat);
  return ((1 - Math.log(Math.tan(radianes) + 1 / Math.cos(radianes)) / Math.PI) / 2) * n;
};
const lngDeColumna = (columna, n) => (columna / n) * 360 - 180;
const latDeFila = (fila, n) => aGrados(Math.atan(Math.sinh(Math.PI * (1 - (2 * fila) / n))));

export function zoomParaEscala(lat, metrosPorPixel) {
  const exacto = Math.log2((METROS_POR_PIXEL_EN_EL_ECUADOR_ZOOM_0 * Math.cos(aRadianes(lat))) / metrosPorPixel);
  return limitar(Math.round(exacto), 0, ZOOM_MAXIMO);
}

function teselasEnZoom(vista, urlBase, zoom) {
  const n = 2 ** zoom;
  const noroeste = vista.aGeo({ x: 0, y: 0 });
  const sureste = vista.aGeo({ x: vista.ancho, y: vista.alto });
  const indice = (valor) => limitar(Math.floor(valor), 0, n - 1);
  const columnas = [indice(columnaDe(noroeste.lng, n)), indice(columnaDe(sureste.lng, n))];
  const filas = [indice(filaDe(noroeste.lat, n)), indice(filaDe(sureste.lat, n))];

  const teselas = [];
  for (let fila = filas[0]; fila <= filas[1]; fila++) {
    for (let columna = columnas[0]; columna <= columnas[1]; columna++) {
      const origen = vista.aPantalla({ lat: latDeFila(fila, n), lng: lngDeColumna(columna, n) });
      const fin = vista.aPantalla({ lat: latDeFila(fila + 1, n), lng: lngDeColumna(columna + 1, n) });
      teselas.push({
        clave: `${zoom}/${columna}/${fila}`,
        url: `${urlBase}/${zoom}/${columna}/${fila}.png`,
        x: origen.x,
        y: origen.y,
        ancho: fin.x - origen.x + SUPERPOSICION_PX,
        alto: fin.y - origen.y + SUPERPOSICION_PX,
      });
    }
  }
  return teselas;
}

// Las teselas se ubican con la misma vista que el resto del mapa: en una zona de pocos kilómetros la proyección local y la de las teselas coinciden.
export function teselasVisibles(vista, urlBase) {
  if (!urlBase) return [];
  for (let zoom = zoomParaEscala(vista.centro.lat, vista.metrosPorPixel); zoom >= 0; zoom--) {
    const teselas = teselasEnZoom(vista, urlBase, zoom);
    if (teselas.length <= TESELAS_MAXIMAS) return teselas;
  }
  return [];
}
