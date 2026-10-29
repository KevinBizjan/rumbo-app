import { ErrorApi, nuevaClave, pedir } from './api.js';
import { claveDe, guardarClaves, leerClaves, ROLES_DE_PRUEBA } from './claves-demo.js';
import { config } from './config.js';
import { dibujarTarjetas, iniciarMonitor } from './salud.js';
import { guardarSesion, leerSesion, PAGINA_DE_ROL } from './sesion.js';
import { campo, conAviso, crearAviso, el, iniciarPagina, seccion } from './ui.js';

const PASOS_DE_LA_DEMO = [
  ['1. Ciclo completo con seguimiento en vivo', 'pasajero.html', 'Pedí un viaje como pasajero y aceptalo desde chofer.html en otra pestaña (o usá escenario.html).'],
  ['2. 50 aceptaciones simultáneas', 'escenario.html', 'En la terminal: npm run test:concurrencia. En la web: "aceptar a la vez".'],
  ['3. Cancelar y aceptar a la vez', 'escenario.html', 'Botón "cancelar y aceptar a la vez".'],
  ['4. Oferta que vence con la app cerrada', 'escenario.html', 'Con OLEADA_TAMANO=1 y OFERTA_TTL_S=10 en .env: "cerrar app" en el chofer ofertado.'],
  ['5. Ubicación de un viaje ajeno', 'pasajero.html', 'Consultar el seguimiento de un viaje de otro usuario: 404 sin datos.'],
  ['6. 500 choferes y medición', 'mediciones.html', 'npm run simular y npm run medir:solicitud; los gráficos muestran ingenua frente a final.'],
  ['7. Variante B: viajes programados', 'pasajero.html', 'Agendar con PROGRAMADO_ANTELACION_MIN=2 y PROGRAMADO_MIN_ANTICIPACION_MIN=4; ver operador.html.'],
  ['Bloques B3 a B6', 'observabilidad.html', 'Servicios caídos, recorrido de un error, 429 e idempotencia.'],
];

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
    el('p', {}, 'Las contraseñas de los usuarios de prueba están en el README. Se guardan solo en esta pestaña.'),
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
  if (config.MODO_DEMO) principal.append(await accesosRapidos(avisoSesion));

  principal.append(seccion('Guion de la demo', el('ul', {}, ...PASOS_DE_LA_DEMO.map(([titulo, pagina, detalle]) => el('li', {},
    el('a', { href: pagina }, titulo), ` - ${detalle}`)))));
}

montar().catch((error) => {
  document.querySelector('main').append(el('p', { class: 'aviso error' }, error instanceof ErrorApi ? error.message : 'No se pudo armar la página'));
});
