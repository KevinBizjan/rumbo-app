import { ErrorApi, nuevaClave, pedir } from './api.js';
import { claveDe, guardarClaves, leerClaves, ROLES_DE_PRUEBA } from './claves-demo.js';
import { config } from './config.js';
import { dibujarTarjetas, iniciarMonitor } from './salud.js';
import { guardarSesion, leerSesion, PAGINA_DE_ROL } from './sesion.js';
import { campo, conAviso, crearAviso, el, iniciarPagina, seccion } from './ui.js';

const DEMOS = [
  ['Ciclo completo de un viaje con seguimiento en vivo', 'pasajero.html'],
  ['50 aceptaciones a la vez, cancelar y aceptar a la vez, oferta que vence', 'escenario.html'],
  ['Ver el viaje de otro pasajero', 'pasajero.html'],
  ['Variante B: viajes programados', 'pasajero.html'],
  ['Error con correlación, límite de pedidos e idempotencia', 'observabilidad.html'],
  ['Medición con 500 choferes', 'mediciones.html'],
];

function listaDeDemos() {
  return seccion('Demos', el('ul', {}, ...DEMOS.map(([titulo, pagina]) => el('li', {}, el('a', { href: pagina }, titulo)))));
}

function formularioDeLogin(aviso) {
  const email = campo('Email', { type: 'email', autocomplete: 'username', required: true });
  const password = campo('Contraseña', { type: 'password', autocomplete: 'current-password', required: true });
  const formulario = el('form', {
    onsubmit: async (evento) => {
      evento.preventDefault();
      await iniciarSesion(email.entrada.value, password.entrada.value, aviso);
    },
  }, email.fila, password.fila, el('button', { type: 'submit', class: 'principal' }, 'Entrar'));
  return seccion('Iniciar sesión', formulario);
}

async function iniciarSesion(email, password, aviso) {
  const sesion = await conAviso(aviso, () => pedir('identity', 'POST', '/auth/login', { cuerpo: { email, password } }));
  if (!sesion) return;
  guardarSesion(sesion);
  location.href = PAGINA_DE_ROL[sesion.usuario.rol];
}

function formularioDeRegistro(aviso) {
  const nombre = campo('Nombre', { type: 'text', maxlength: 100, required: true });
  const email = campo('Email', { type: 'email', maxlength: 254, required: true });
  const password = campo('Contraseña (mínimo 10)', { type: 'password', minlength: 10, maxlength: 128, autocomplete: 'new-password', required: true });
  const rol = el('select', {}, el('option', { value: 'pasajero' }, 'Pasajero'), el('option', { value: 'chofer' }, 'Chofer'));
  const formulario = el('form', {
    onsubmit: async (evento) => {
      evento.preventDefault();
      const cuerpo = { email: email.entrada.value, password: password.entrada.value, nombre: nombre.entrada.value.trim(), rol: rol.value };
      const usuario = await conAviso(aviso, () => pedir('identity', 'POST', '/auth/registro', { cuerpo, clave: nuevaClave() }));
      if (usuario) await iniciarSesion(cuerpo.email, cuerpo.password, aviso);
    },
  }, nombre.fila, email.fila, password.fila, el('label', {}, 'Rol', rol), el('button', { type: 'submit' }, 'Registrarme'));
  return seccion('Registro', formulario);
}

function entrarComo(usuario, aviso) {
  try {
    return iniciarSesion(usuario.email, claveDe(usuario.rol), aviso);
  } catch (error) {
    aviso.ok(error.message);
    return undefined;
  }
}

function formularioDeClaves() {
  const guardadas = leerClaves();
  const campos = ROLES_DE_PRUEBA.map((rol) => ({ rol, ...campo(`Contraseña de prueba: ${rol}`, { type: 'password', autocomplete: 'off', value: guardadas[rol] ?? '' }) }));
  const guardar = () => guardarClaves(Object.fromEntries(campos.map(({ rol, entrada }) => [rol, entrada.value])));
  return el('div', { class: 'fila' }, ...campos.map(({ entrada, fila }) => {
    entrada.addEventListener('input', guardar);
    return fila;
  }));
}

async function accesosRapidos(aviso) {
  const { usuariosDemo } = await import('./usuarios-demo.js');
  const botones = usuariosDemo.map((usuario) => el('button', { type: 'button', onclick: () => entrarComo(usuario, aviso) }, usuario.etiqueta));
  return seccion('Accesos rápidos (modo demo)',
    el('p', {}, 'Cada contraseña se escribe una vez y se guarda solo en esta pestaña.'),
    formularioDeClaves(), ...botones);
}

function sesionActiva(sesion) {
  return seccion('Sesión iniciada', el('p', {}, `${sesion.usuario.nombre} (${sesion.usuario.rol})`),
    el('a', { href: PAGINA_DE_ROL[sesion.usuario.rol] }, 'Ir a mi pantalla'));
}

async function montar() {
  const sesion = leerSesion();
  iniciarPagina(sesion);
  const principal = document.querySelector('main');
  const avisoSesion = crearAviso();

  const tablero = el('div', { class: 'tablero' });
  principal.append(seccion('Estado de los servicios', tablero));
  iniciarMonitor({ alMedir: (medidas) => dibujarTarjetas(tablero, medidas), alCambiar: () => undefined });

  if (sesion) principal.append(sesionActiva(sesion));
  const rejilla = el('div', { class: 'rejilla' }, formularioDeLogin(avisoSesion), formularioDeRegistro(avisoSesion));
  principal.append(avisoSesion.elemento, rejilla);
  if (config.MODO_DEMO) principal.append(await accesosRapidos(avisoSesion), listaDeDemos());
}

montar().catch((error) => {
  document.querySelector('main').append(el('p', { class: 'aviso error' }, error instanceof ErrorApi ? error.message : 'No se pudo armar la página'));
});
