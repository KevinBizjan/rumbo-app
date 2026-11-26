import { ErrorApi, armarCurl, pedidosRegistrados, reintentar, suscribirRegistro } from './api.js';
import { cerrarSesion, PAGINA_DE_ROL } from './sesion.js';
import { hora } from './formato.js';

export function el(etiqueta, atributos = {}, ...hijos) {
  const elemento = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (clave.startsWith('on')) elemento.addEventListener(clave.slice(2), valor);
    else if (valor === true) elemento.setAttribute(clave, '');
    else if (valor !== false && valor !== null && valor !== undefined) elemento.setAttribute(clave, valor);
  }
  elemento.append(...hijos.flat().filter((hijo) => hijo !== null && hijo !== undefined && hijo !== false));
  return elemento;
}

export function mensajeDeError(error) {
  if (!(error instanceof ErrorApi)) return error.message || 'Algo falló en la página';
  const espera = error.retryAfter ? ` Reintentar en ${error.retryAfter} s.` : '';
  const campos = error.detalles.map((detalle) => `${detalle.campo}: ${detalle.mensaje}`).join('; ');
  return `${error.codigo} (${error.estado}): ${error.message}${campos ? ` [${campos}]` : ''}${espera}`;
}

export function crearAviso() {
  const aviso = el('p', { class: 'aviso', role: 'status' });
  return {
    elemento: aviso,
    ok(texto) {
      aviso.className = 'aviso ok';
      aviso.textContent = texto;
    },
    error(error) {
      aviso.className = 'aviso error';
      aviso.textContent = mensajeDeError(error);
    },
    limpiar() {
      aviso.className = 'aviso';
      aviso.textContent = '';
    },
  };
}

export async function conAviso(aviso, accion) {
  try {
    return await accion();
  } catch (error) {
    aviso.error(error);
    return undefined;
  }
}

export function seccion(titulo, ...hijos) {
  return el('section', { class: 'tarjeta' }, el('h2', {}, titulo), ...hijos);
}

export function campo(etiqueta, atributos) {
  const entrada = el('input', atributos);
  return { entrada, fila: el('label', {}, etiqueta, entrada) };
}

export function insignia(estado, texto) {
  return el('span', { class: `insignia ${estado}` }, texto ?? estado);
}

export function tabla(columnas, filas) {
  const cabecera = el('tr', {}, ...columnas.map((columna) => el('th', {}, columna)));
  return el('table', {}, el('thead', {}, cabecera), el('tbody', {}, ...filas.map((fila) => el('tr', {}, ...fila.map((celda) => el('td', {}, celda))))));
}

export function montarEncabezado(sesion) {
  const enlaces = el('nav', {}, el('a', { href: 'index.html' }, 'Inicio'));
  if (sesion) enlaces.append(el('a', { href: PAGINA_DE_ROL[sesion.usuario.rol] }, 'Mi pantalla'));
  enlaces.append(
    el('a', { href: 'escenario.html' }, 'Escenario'),
    el('a', { href: 'observabilidad.html' }, 'Observabilidad'),
    el('a', { href: 'mediciones.html' }, 'Mediciones'),
  );
  const quien = sesion
    ? el('span', {}, `${sesion.usuario.nombre} (${sesion.usuario.rol}) `, el('button', {
      type: 'button',
      onclick: () => {
        cerrarSesion();
        location.href = 'index.html';
      },
    }, 'Salir'))
    : el('span', {}, 'Sin sesión');
  document.querySelector('header').replaceChildren(el('strong', {}, 'Rumbo'), enlaces, quien);
}

async function copiar(texto, aviso) {
  try {
    await navigator.clipboard.writeText(texto);
    aviso.textContent = 'Copiado';
  } catch {
    aviso.textContent = texto;
  }
}

function detalleDeEntrada(entrada, destino) {
  const aviso = el('p', { class: 'aviso' });
  const curl = armarCurl({ metodo: entrada.metodo, url: entrada.url, cuerpo: entrada.cuerpo, clave: entrada.clave, conToken: Boolean(entrada.token) });
  destino.replaceChildren(
    el('pre', {}, JSON.stringify({ cuerpoEnviado: entrada.cuerpo ?? null, respuesta: entrada.datos }, null, 2)),
    el('button', { type: 'button', onclick: () => copiar(curl, aviso) }, 'Copiar como curl'),
    el('button', { type: 'button', onclick: () => reintentar(entrada).catch(() => undefined) }, entrada.clave ? 'Reintentar con la misma clave' : 'Repetir pedido'),
    aviso,
  );
}

function filaDeConsola(entrada, detalle) {
  const clase = entrada.estado >= 500 || entrada.estado === 0 ? 'error' : entrada.estado >= 400 ? 'aviso-estado' : 'ok';
  const clave = entrada.clave ? ` clave ${entrada.clave.slice(0, 8)}` : '';
  const correlacion = entrada.idCorrelacion ? ` id ${entrada.idCorrelacion.slice(0, 8)}` : '';
  return el('li', { class: clase, onclick: () => detalleDeEntrada(entrada, detalle) },
    `${hora(entrada.hora)} ${entrada.metodo} ${entrada.ruta} -> ${entrada.estado} ${entrada.ms} ms${clave}${correlacion}`);
}

export function montarConsola(contenedor) {
  const lista = el('ul', { class: 'consola-lista' });
  const detalle = el('div', { class: 'consola-detalle' });
  contenedor.replaceChildren(el('h2', {}, 'Consola de requests'), lista, detalle);
  for (const entrada of [...pedidosRegistrados()].reverse()) lista.prepend(filaDeConsola(entrada, detalle));
  suscribirRegistro((entrada) => {
    lista.prepend(filaDeConsola(entrada, detalle));
    if (lista.children.length > 100) lista.lastChild.remove();
  });
}

export function iniciarPagina(sesion) {
  montarEncabezado(sesion);
  montarConsola(document.querySelector('aside'));
}
