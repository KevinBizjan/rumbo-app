import { leerSesion } from './sesion.js';
import { armarGrupos, ARCHIVOS_CARRERA, ARCHIVOS_TAREA_PESADA, METRICAS_CARRERA, METRICAS_TAREA_PESADA } from './mediciones-datos.js';
import { el, iniciarPagina, seccion } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const ANCHO = 720;
const ALTO = 240;
const BASE_Y = 200;
const ALTO_MAXIMO = 160;
const ANCHO_BARRA = 28;
const SEPARACION_GRUPO = 36;

const principal = document.querySelector('main');

function nodo(nombre, atributos, texto) {
  const elemento = document.createElementNS(NS, nombre);
  for (const [clave, valor] of Object.entries(atributos)) elemento.setAttribute(clave, valor);
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function graficoDeBarras(grupos) {
  const svg = nodo('svg', { viewBox: `0 0 ${ANCHO} ${ALTO}`, class: 'grafico', role: 'img' });
  const maximo = Math.max(...grupos.flatMap((grupo) => grupo.valores), 1);
  const anchoGrupo = grupos[0].valores.length * (ANCHO_BARRA + 4) + SEPARACION_GRUPO;
  svg.append(nodo('line', { x1: 20, x2: ANCHO - 20, y1: BASE_Y, y2: BASE_Y }));

  grupos.forEach((grupo, indiceGrupo) => {
    const origenX = 40 + indiceGrupo * anchoGrupo;
    grupo.valores.forEach((valor, indice) => {
      const alto = (valor / maximo) * ALTO_MAXIMO;
      const x = origenX + indice * (ANCHO_BARRA + 4);
      svg.append(nodo('rect', { x, y: BASE_Y - alto, width: ANCHO_BARRA, height: alto, class: grupo.clase }));
      svg.append(nodo('text', { x: x + ANCHO_BARRA / 2, y: BASE_Y - alto - 4, 'text-anchor': 'middle' }, String(Math.round(valor * 10) / 10)));
    });
    svg.append(nodo('text', { x: origenX, y: BASE_Y + 16 }, grupo.etiqueta));
  });
  return svg;
}

async function cargar(archivos) {
  return Promise.all(archivos.map(async ({ archivo, etiqueta, clase }) => {
    const respuesta = await fetch(`datos/${archivo}`);
    if (!respuesta.ok) throw new Error(`No se pudo leer datos/${archivo}`);
    return { etiqueta, clase, corridas: await respuesta.json() };
  }));
}

function bloqueDeGrafico(conjuntos, metrica) {
  return el('div', {}, el('h2', {}, metrica.titulo), el('p', {}, metrica.hipotesis), graficoDeBarras(armarGrupos(conjuntos, metrica.ruta)));
}

async function arrancar() {
  iniciarPagina(leerSesion());
  try {
    const [tareaPesada, carrera] = await Promise.all([cargar(ARCHIVOS_TAREA_PESADA), cargar(ARCHIVOS_CARRERA)]);
    principal.append(
      seccion('Tarea pesada: 500 choferes enviando su ubicación cada 2 s (tres corridas por escenario)',
        el('p', {}, 'Objetivo de asignación: p95 <= 3 s. Datos de docs/mediciones-datos; el detalle y la conclusión están en docs/mediciones.md.'),
        ...METRICAS_TAREA_PESADA.map((metrica) => bloqueDeGrafico(tareaPesada, metrica))),
      seccion('Carrera principal: 50 aceptaciones simultáneas del mismo viaje (tres corridas)',
        ...METRICAS_CARRERA.map((metrica) => bloqueDeGrafico(carrera, metrica))),
    );
  } catch (error) {
    principal.append(seccion('Mediciones', el('p', { class: 'aviso error' }, error.message)));
  }
}

arrancar();
