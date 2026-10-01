import { rateLimit } from 'express-rate-limit';
import { crearErrorHttp } from './errores.js';

export function crearLimiteDeTasa({ maximo, ventanaMs, clave }) {
  return rateLimit({
    limit: maximo,
    windowMs: ventanaMs,
    keyGenerator: clave,
    standardHeaders: 'draft-6',
    legacyHeaders: false,
    handler: (req, res, next) => {
      next(crearErrorHttp(429, 'LIMITE_EXCEDIDO', 'Demasiados pedidos; probá de nuevo más tarde'));
    },
  });
}
