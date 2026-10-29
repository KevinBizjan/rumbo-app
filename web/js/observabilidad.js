import { nuevaClave, pedidosRegistrados, pedir } from './api.js';
import { config } from './config.js';
import { comandoDeLog, ERRORES_CONTROLADOS, PASOS } from './errores-controlados.js';
import { hora } from './formato.js';
import { dibujarTarjetas, iniciarMonitor } from './salud.js';
import { leerSesion } from './sesion.js';
import { crearAviso, el, iniciarPagina, seccion } from './ui.js';

const sesion = leerSesion();
const principal = document.querySelector('main');

const PASOS_DE_LA_CORRECCION = [
  'Copiá el idCorrelacion de la respuesta.',
  'Buscalo en el log del servicio con el comando de arriba y leé la causa en la línea JSON.',
  'Escribí el test que reproduce el error: tiene que fallar.',
  'Corregí el código hasta que el test pase.',
  'Repetí el pedido con el botón de abajo: ahora tiene que responder bien.',
];

const GUION_DEL_INCIDENTE = [
  ['1', 'Carga suave: npm run simular', 'Cuatro tarjetas verdes', 'Tablero sano'],
  ['2', 'docker compose stop location', 'location pasa a caído; pedir un viaje devuelve sin_choferes_disponibles', '"Servicios activos" cae y salta la alerta'],
  ['3', 'Diagnosticar', 'El idCorrelacion de la respuesta lleva al log', 'Del log a la traza por trace_id'],
  ['4', 'docker compose start location', 'La tarjeta vuelve a verde y queda la hora', 'El servicio vuelve a figurar activo'],
  ['5', 'Verificar', '"Repetir el pedido": ahora asigna', 'Los errores bajan'],
];

const GLOSARIO = [
  ['p95', 'El 95 % de los pedidos tarda menos que este valor.'],
  ['Pedidos por segundo', 'Cuánto trabajo atiende el servicio.'],
  ['Tasa de errores', 'Parte de las respuestas que son 5xx.'],
  ['Servicios activos', 'Cuántos servicios responden; si cae, salta la alerta.'],
  ['Memoria y CPU', 'Consumo del proceso; sube con la carga.'],
];

function panelDeServicios() {
  const tablero = el('div', { class: 'tablero' });
  const historia = el('ul', {});
  iniciarMonitor({
    alMedir: (medidas) => dibujarTarjetas(tablero, medidas),
    alCambiar: (texto) => historia.prepend(el('li', {}, texto)),
  });
  return seccion('1. Estado de los servicios (cada 2 s)', tablero, el('h2', {}, 'Línea de tiempo'), historia);
}

function panelDelRecorrido() {
  const selector = el('select', {}, ...ERRORES_CONTROLADOS.map((error) => el('option', { value: error.id }, error.etiqueta)));
  const camino = el('div', { class: 'recorrido' });
  const respuesta = el('pre', {}, 'Elegí un error y ejecutalo.');
  const comando = el('code', {});
  const aviso = crearAviso();

  function dibujarCamino(recorrido) {
    camino.replaceChildren(...PASOS.flatMap((paso, indice) => {
      const marca = paso === recorrido?.cortadoEn ? 'cortado' : recorrido?.activos.includes(paso) ? 'activo' : '';
      return [indice > 0 ? ' -> ' : '', el('span', { class: marca }, paso)];
    }));
  }

  async function ejecutar() {
    const error = ERRORES_CONTROLADOS.find((candidato) => candidato.id === selector.value);
    if (error.requiereSesion && !sesion) {
      aviso.ok('Iniciá sesión (como pasajero) para este error');
      return;
    }
    aviso.limpiar();
    await error.ejecutar({ token: sesion?.token });
    const entrada = pedidosRegistrados()[0];
    dibujarCamino(error.recorrido);
    respuesta.textContent = JSON.stringify({ estado: entrada.estado, ms: entrada.ms, respuesta: entrada.datos }, null, 2);
    comando.textContent = entrada.idCorrelacion ? comandoDeLog(error.servicio, entrada.idCorrelacion) : 'La respuesta no trae idCorrelacion';
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(comando.textContent);
      aviso.ok('Copiado');
    } catch {
      aviso.ok('Seleccioná el comando y copialo a mano');
    }
  }

  dibujarCamino(null);
  return {
    tarjeta: seccion('2. Cómo viaja un error', el('label', {}, 'Error controlado', selector),
      el('button', { type: 'button', class: 'principal', onclick: ejecutar }, 'Ejecutar'),
      camino, el('h2', {}, 'Respuesta real'), respuesta,
      el('p', {}, 'Para el 500 real: docker compose stop postgres, ejecutar, y docker compose start postgres.'),
      el('h2', {}, 'Buscarlo en el log'), el('p', {}, comando), el('button', { type: 'button', onclick: copiar }, 'Copiar comando'), aviso.elemento),
  };
}

function panelDeLaCorreccion() {
  const resultado = el('pre', {}, '');
  async function repetir() {
    if (!sesion) {
      resultado.textContent = 'Iniciá sesión como pasajero para repetir el pedido.';
      return;
    }
    try {
      const viaje = await pedir('trips', 'POST', '/viajes', {
        token: sesion.token,
        cuerpo: { origen: { lat: -27.4512, lng: -58.9867 }, destino: { lat: -27.465, lng: -58.97 } },
        clave: nuevaClave(),
      });
      resultado.textContent = `${hora(new Date())} viaje ${viaje.id.slice(0, 8)} en estado ${viaje.estado}`;
    } catch (error) {
      resultado.textContent = `${hora(new Date())} ${error.estado} ${error.codigo}`;
    }
  }
  return seccion('3. Cómo se corrige', el('ol', {}, ...PASOS_DE_LA_CORRECCION.map((paso) => el('li', {}, paso))),
    el('button', { type: 'button', class: 'principal', onclick: repetir }, 'Repetir el pedido'), resultado);
}

function panelDelTablero() {
  const enlace = config.GRAFANA_URL
    ? el('p', {}, el('a', { href: config.GRAFANA_URL, target: '_blank', rel: 'noopener' }, 'Abrir el tablero de Grafana'))
    : el('p', {}, 'GRAFANA_URL no está configurada en js/config.js.');
  return seccion('4. Tablero y capturas', enlace,
    el('ul', {}, ...GLOSARIO.map(([termino, definicion]) => el('li', {}, el('strong', {}, `${termino}: `), definicion))),
    el('p', {}, 'Las capturas "antes, durante y después" quedan en docs/observabilidad/ como respaldo sin internet.'));
}

function panelDelGuion() {
  const filas = GUION_DEL_INCIDENTE.map((fila) => el('tr', {}, ...fila.map((celda) => el('td', {}, celda))));
  return seccion('Guion del incidente',
    el('table', {}, el('thead', {}, el('tr', {}, ...['Paso', 'Acción', 'En esta página', 'En Grafana'].map((titulo) => el('th', {}, titulo)))), el('tbody', {}, ...filas)));
}

iniciarPagina(sesion);
principal.append(panelDeServicios(), panelDelRecorrido().tarjeta, panelDeLaCorreccion(), panelDelTablero(), panelDelGuion());
