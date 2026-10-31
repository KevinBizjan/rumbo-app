const CLAVE = 'rumbo.claves-demo';

export const ROLES_DE_PRUEBA = ['administrador', 'operador', 'pasajero', 'chofer'];

export const USUARIOS_DEMO = [
  { etiqueta: 'Administrador', email: 'admin@rumbo.test', rol: 'administrador' },
  { etiqueta: 'Operador', email: 'operador@rumbo.test', rol: 'operador' },
  { etiqueta: 'Pasajero 1', email: 'pasajero1@rumbo.test', rol: 'pasajero' },
  { etiqueta: 'Pasajero 2', email: 'pasajero2@rumbo.test', rol: 'pasajero' },
  { etiqueta: 'Chofer 1', email: 'chofer1@rumbo.test', rol: 'chofer' },
  { etiqueta: 'Chofer 2', email: 'chofer2@rumbo.test', rol: 'chofer' },
  { etiqueta: 'Chofer 3', email: 'chofer3@rumbo.test', rol: 'chofer' },
  { etiqueta: 'Chofer 4', email: 'chofer4@rumbo.test', rol: 'chofer' },
  { etiqueta: 'Chofer 5 (sin habilitar)', email: 'chofer5@rumbo.test', rol: 'chofer' },
];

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
  if (!clave) throw new Error(`Falta la contraseña de prueba de ${rol}: cargala en el inicio`);
  return clave;
}
