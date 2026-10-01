import { randomUUID } from 'node:crypto';
import { ErrorDeDominio } from './errores.js';

export const crearViaje = () => ({ id: randomUUID(), error: ErrorDeDominio });
