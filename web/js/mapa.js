const METROS_POR_GRADO = 111320;
const ANCHO = 420;
const ALTO = 300;
const MARGEN = 24;
const NS = 'http://www.w3.org/2000/svg';

export function proyectar(puntos, zonas = []) {
  const todos = [...puntos, ...zonas.map((zona) => zona.centro)];
  if (todos.length === 0) return null;
  const lat0 = todos.reduce((suma, punto) => suma + punto.lat, 0) / todos.length;
  const lng0 = todos.reduce((suma, punto) => suma + punto.lng, 0) / todos.length;
  const aPlano = (punto) => ({ x: (punto.lng - lng0) * Math.cos((lat0 * Math.PI) / 180), y: -(punto.lat - lat0) });

  const planos = puntos.map(aPlano);
  for (const zona of zonas) {
    const centro = aPlano(zona.centro);
    const radio = zona.radioM / METROS_POR_GRADO;
    planos.push({ x: centro.x - radio, y: centro.y - radio }, { x: centro.x + radio, y: centro.y + radio });
  }
  const xs = planos.map((punto) => punto.x);
  const ys = planos.map((punto) => punto.y);
  const extension = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1e-5);
  const escala = (Math.min(ANCHO, ALTO) - 2 * MARGEN) / extension;
  const medioX = (Math.max(...xs) + Math.min(...xs)) / 2;
  const medioY = (Math.max(...ys) + Math.min(...ys)) / 2;

  return {
    aPantalla(punto) {
      const plano = aPlano(punto);
      return { x: ANCHO / 2 + (plano.x - medioX) * escala, y: ALTO / 2 + (plano.y - medioY) * escala };
    },
    radioAPantalla: (radioM) => (radioM / METROS_POR_GRADO) * escala,
  };
}

function nodo(nombre, atributos = {}) {
  const elemento = document.createElementNS(NS, nombre);
  for (const [clave, valor] of Object.entries(atributos)) elemento.setAttribute(clave, valor);
  return elemento;
}

function dibujarZona(svg, zona, proyeccion) {
  const centro = proyeccion.aPantalla(zona.centro);
  svg.append(nodo('circle', {
    cx: centro.x,
    cy: centro.y,
    r: proyeccion.radioAPantalla(zona.radioM),
    class: zona.activa === false ? 'zona inactiva' : 'zona',
  }));
  const titulo = nodo('text', { x: centro.x, y: centro.y, class: 'etiqueta' });
  titulo.textContent = zona.nombre ?? '';
  svg.append(titulo);
}

function dibujarPunto(svg, punto, proyeccion) {
  const { x, y } = proyeccion.aPantalla(punto);
  svg.append(nodo('circle', { cx: x, cy: y, r: 6, class: `punto ${punto.tipo ?? ''}` }));
  if (!punto.etiqueta) return;
  const texto = nodo('text', { x: x + 9, y: y + 4, class: 'etiqueta' });
  texto.textContent = punto.etiqueta;
  svg.append(texto);
}

export function crearMapa(contenedor) {
  const svg = nodo('svg', { viewBox: `0 0 ${ANCHO} ${ALTO}`, class: 'mapa', role: 'img', 'aria-label': 'Mapa esquemático' });
  contenedor.append(svg);

  return {
    dibujar({ zonas = [], puntos = [], estela = [] }) {
      svg.replaceChildren();
      const proyeccion = proyectar([...puntos, ...estela], zonas);
      if (proyeccion === null) return;

      for (const zona of zonas) dibujarZona(svg, zona, proyeccion);
      if (estela.length > 1) {
        const trazo = estela.map((punto) => proyeccion.aPantalla(punto)).map(({ x, y }) => `${x},${y}`).join(' ');
        svg.append(nodo('polyline', { points: trazo, class: 'estela' }));
      }
      for (const punto of puntos) dibujarPunto(svg, punto, proyeccion);
    },
  };
}
