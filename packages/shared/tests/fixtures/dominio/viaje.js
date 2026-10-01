import { randomUUID } from 'node:crypto';
import { ErrorDeDominio } from './errores.js';

/** @typedef {import('./errores.js').ErrorDeDominio} ErrorDelViaje */

export const crearViaje = () => ({ id: randomUUID(), error: ErrorDeDominio });
