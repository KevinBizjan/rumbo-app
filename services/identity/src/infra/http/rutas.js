import { Router } from 'express';
import { autenticar } from '@rumbo/shared/auth.js';
import { exigirIdempotencia } from '@rumbo/shared/idempotencia.js';
import { crearLimiteDeTasa } from '@rumbo/shared/limite-de-tasa.js';
import { validar } from '@rumbo/shared/seguridad.js';
import { normalizarEmail } from '../../dominio/usuario.js';
import { esquemaLogin, esquemaRegistro } from './esquemas.js';

export function crearRutasDeAutenticacion({ casosDeUso, storeIdempotencia, config, logger }) {
  const limite = { maximo: config.loginLimite, ventanaMs: config.loginVentanaMs };
  const rutas = Router();

  rutas.post(
    '/auth/registro',
    crearLimiteDeTasa(limite),
    validar({ body: esquemaRegistro }),
    exigirIdempotencia({ store: storeIdempotencia, operacion: 'registrar-usuario', logger }),
    async (req, res) => {
      res.status(201).json(await casosDeUso.registrarUsuario(req.validado.body));
    },
  );

  rutas.post(
    '/auth/login',
    crearLimiteDeTasa(limite),
    validar({ body: esquemaLogin }),
    crearLimiteDeTasa({ ...limite, clave: (req) => normalizarEmail(req.validado.body.email) }),
    async (req, res) => {
      res.json(await casosDeUso.iniciarSesion(req.validado.body));
    },
  );

  rutas.get('/auth/yo', autenticar({ secreto: config.secretoJwt }), validar(), async (req, res) => {
    res.json(await casosDeUso.obtenerUsuario(req.usuario.id));
  });

  return rutas;
}
