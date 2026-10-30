const CLAVE = 'rumbo.sesion';

export const RUTA_DE_ROL = {
  pasajero: '/pasajero',
  chofer: '/chofer',
  operador: '/operador',
  administrador: '/admin',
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
