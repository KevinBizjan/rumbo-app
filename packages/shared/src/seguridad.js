import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { z } from 'zod';
import { crearErrorHttp } from './errores.js';

z.config(z.locales.es());

const NADA = z.strictObject({});

export const esquemaClaveIdempotencia = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,128}$/, 'Debe tener de 8 a 128 caracteres entre letras, dígitos, - y _');

// Detrás de un proxy, req.ip sale de X-Forwarded-For solo si se declara cuántos proxies hay: sin eso, el límite
// de tasa vería a todos los clientes con la IP del proxy. Con 0 la cabecera se ignora y no se puede falsificar.
export function aplicarSeguridadBase(app, { origenes, proxiesConfiables = 0 }) {
  app.set('trust proxy', proxiesConfiables);
  app.use(helmet());
  app.use(cors({
    origin: origenes,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
    // Sin esto el navegador oculta estas cabeceras a una página de otro origen, como el front.
    exposedHeaders: ['X-Request-Id', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'],
  }));
  app.use(express.json({ limit: '100kb' }));
}

export function validar({ params = NADA, query = NADA, body = NADA, headers } = {}) {
  for (const [parte, esquema] of Object.entries({ params, query, body })) exigirEstricto(parte, esquema);
  return (req, res, next) => {
    const partes = { params: [params, req.params], query: [query, req.query], body: [body, req.body ?? {}] };
    if (headers) partes.headers = [headers, req.headers];
    const validado = {};
    const detalles = [];
    for (const [parte, [esquema, valor]] of Object.entries(partes)) {
      const resultado = esquema.safeParse(valor);
      if (resultado.success) validado[parte] = resultado.data;
      else detalles.push(...detallesDeValidacion(parte, resultado.error));
    }
    if (detalles.length > 0) return next(errorDeValidacion(detalles));
    req.validado = validado;
    next();
  };
}

export function errorDeValidacion(detalles) {
  return crearErrorHttp(400, 'VALIDACION_FALLIDA', 'Los datos del pedido no son válidos', detalles);
}

export function detallesDeValidacion(parte, error) {
  return error.issues.flatMap((problema) => {
    const ruta = [parte, ...problema.path];
    if (problema.code === 'unrecognized_keys') {
      return problema.keys.map((clave) => ({ campo: [...ruta, clave].join('.'), mensaje: 'Campo no permitido' }));
    }
    return [{ campo: ruta.join('.'), mensaje: problema.message }];
  });
}

function exigirEstricto(parte, esquema) {
  if (esquema.def?.catchall?.def?.type !== 'never') {
    throw new Error(`validar: el esquema de ${parte} tiene que ser z.strictObject() o .strict()`);
  }
}
