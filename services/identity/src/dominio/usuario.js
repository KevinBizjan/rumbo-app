import { randomUUID } from 'node:crypto';
import { DatosInvalidos } from './errores.js';

const ROLES_REGISTRABLES = ['pasajero', 'chofer'];

export function normalizarEmail(email) {
  return email.trim().toLowerCase();
}

export function validarRolRegistrable(rol) {
  if (!ROLES_REGISTRABLES.includes(rol)) {
    throw new DatosInvalidos('El registro solo crea pasajeros y choferes');
  }
}

export function crearUsuario({ email, nombre, rol, passwordHash, ahora }) {
  return {
    id: randomUUID(),
    email: normalizarEmail(email),
    nombre: nombre.trim(),
    rol,
    passwordHash,
    activo: true,
    creadoEn: ahora,
  };
}

export function datosPublicos({ id, email, nombre, rol }) {
  return { id, email, nombre, rol };
}
