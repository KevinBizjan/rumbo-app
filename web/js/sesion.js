const CLAVE = 'rumbo.sesion';

export const PAGINA_DE_ROL = {
  pasajero: 'pasajero.html',
  chofer: 'chofer.html',
  operador: 'operador.html',
  administrador: 'admin.html',
};

export function guardarSesion({ token, expiraEn, usuario }) {
  sessionStorage.setItem(CLAVE, JSON.stringify({ token, expiraEn, usuario }));
}

export function cerrarSesion() {
  sessionStorage.removeItem(CLAVE);
}

export function leerSesion() {
  const crudo = sessionStorage.getItem(CLAVE);
  if (crudo === null) return null;
  const sesion = JSON.parse(crudo);
  if (new Date(sesion.expiraEn).getTime() <= Date.now()) {
    cerrarSesion();
    return null;
  }
  return sesion;
}

export function exigirRol(rol) {
  const sesion = leerSesion();
  if (sesion?.usuario.rol !== rol) {
    location.href = 'index.html';
    return null;
  }
  return sesion;
}
