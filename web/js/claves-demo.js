const CLAVE = 'rumbo.claves-demo';

export const ROLES_DE_PRUEBA = ['administrador', 'operador', 'pasajero', 'chofer'];

export function leerClaves() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE) ?? '{}');
  } catch {
    return {};
  }
}

export function guardarClaves(claves) {
  sessionStorage.setItem(CLAVE, JSON.stringify(claves));
}

export function claveDe(rol) {
  const clave = leerClaves()[rol];
  if (!clave) throw new Error(`Falta la contraseña de prueba de ${rol}: cargala en el inicio (están en el README)`);
  return clave;
}
