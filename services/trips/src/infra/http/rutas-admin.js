import { Router } from 'express';
import { autenticar, requerirRol } from '@rumbo/shared/auth.js';
import { validar } from '@rumbo/shared/seguridad.js';
import {
  esquemaConsultaDeChoferes, esquemaConsultaDeOperador, esquemaHabilitacion, esquemaIdDeChofer, esquemaIdDeZona,
  esquemaTarifa, esquemaZona,
} from './esquemas.js';
import {
  representarChofer, representarChoferConPosicion, representarTarifa, representarViaje, representarZona,
} from './representaciones.js';

export function crearRutasAdmin({ casosDeUso, config }) {
  const autenticado = autenticar({ secreto: config.secretoJwt });
  const administrador = [autenticado, requerirRol('administrador')];
  const rutas = Router();

  rutas.get('/choferes', ...administrador, validar({ query: esquemaConsultaDeChoferes }), async (req, res) => {
    const choferes = await casosDeUso.listarChoferes({ habilitado: req.validado.query.habilitado ?? null });
    res.json({ items: choferes.map(representarChofer) });
  });

  rutas.patch(
    '/choferes/:id/habilitacion',
    ...administrador,
    validar({ params: esquemaIdDeChofer, body: esquemaHabilitacion }),
    async (req, res) => {
      const chofer = await casosDeUso.cambiarHabilitacion({
        choferId: req.validado.params.id,
        habilitado: req.validado.body.habilitado,
      });
      res.json(representarChofer(chofer));
    },
  );

  rutas.get('/admin/tarifa', ...administrador, validar(), async (req, res) => {
    res.json(representarTarifa(await casosDeUso.obtenerTarifa()));
  });

  rutas.put('/admin/tarifa', ...administrador, validar({ body: esquemaTarifa }), async (req, res) => {
    res.json(representarTarifa(await casosDeUso.guardarTarifa(req.validado.body)));
  });

  rutas.get('/admin/zonas', ...administrador, validar(), async (req, res) => {
    res.json({ items: (await casosDeUso.listarZonas()).map(representarZona) });
  });

  rutas.put(
    '/admin/zonas/:id',
    ...administrador,
    validar({ params: esquemaIdDeZona, body: esquemaZona }),
    async (req, res) => {
      const zona = await casosDeUso.guardarZona({ id: req.validado.params.id, ...req.validado.body });
      res.json(representarZona(zona));
    },
  );

  rutas.get(
    '/operador/viajes',
    autenticado,
    requerirRol('operador'),
    validar({ query: esquemaConsultaDeOperador }),
    async (req, res) => {
      const viajes = await casosDeUso.listarViajesDelOperador({ estado: req.validado.query.estado ?? null });
      res.json({
        items: viajes.map(({ viaje, chofer, posicion }) => ({
          ...representarViaje(viaje),
          chofer: chofer && representarChoferConPosicion(chofer, posicion),
        })),
      });
    },
  );

  return rutas;
}
