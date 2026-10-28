import { Router } from 'express';
import { autenticar, requerirRol } from '@rumbo/shared/auth.js';
import { validar } from '@rumbo/shared/seguridad.js';
import { codificarCursor } from './cursor.js';
import { esquemaConsultaDeViajes, esquemaIdDeViaje } from './esquemas.js';
import { representarSeguimiento, representarViaje } from './representaciones.js';
import { abrirStreamDeViaje, suscribirConBuffer } from './stream-de-viaje.js';

export function crearRutasSeguimiento({ casosDeUso, enVivo, config, logger }) {
  const autenticado = autenticar({ secreto: config.secretoJwt });
  const participante = [autenticado, requerirRol('pasajero', 'chofer')];
  const rutas = Router();

  rutas.get('/viajes', ...participante, validar({ query: esquemaConsultaDeViajes }), async (req, res) => {
    const { estado = null, limite, desde = null } = req.validado.query;
    const { items, siguiente } = await casosDeUso.listarMisViajes({ usuario: req.usuario, estado, limite, desde });
    res.json({
      items: items.map((viaje) => representarViaje(viaje)),
      siguiente: siguiente && codificarCursor(siguiente),
    });
  });

  rutas.get('/viajes/:id/seguimiento', ...participante, validar({ params: esquemaIdDeViaje }), async (req, res) => {
    const seguimiento = await casosDeUso.obtenerSeguimiento({ usuario: req.usuario, viajeId: req.validado.params.id });
    res.json(representarSeguimiento(seguimiento));
  });

  rutas.get('/viajes/:id/eventos', ...participante, validar({ params: esquemaIdDeViaje }), async (req, res) => {
    const viajeId = req.validado.params.id;
    const suscripcion = suscribirConBuffer(enVivo.eventos, viajeId);
    let viaje;
    try {
      viaje = await casosDeUso.autorizarEventos({ usuario: req.usuario, viajeId });
    } catch (error) {
      suscripcion.cancelar();
      throw error;
    }
    abrirStreamDeViaje({
      res,
      viaje,
      suscripcion,
      posicionDe: enVivo.posicionDe,
      intervaloPosicionMs: enVivo.intervaloPosicionMs,
      logger,
    });
  });

  return rutas;
}
