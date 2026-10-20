import { Router } from 'express';
import { autenticar, requerirRol } from '@rumbo/shared/auth.js';
import { validar } from '@rumbo/shared/seguridad.js';
import {
  esquemaCancelacion, esquemaDisponibilidad, esquemaIdDeViaje, esquemaPerfil, esquemaViaje,
} from './esquemas.js';
import { representarChofer, representarCobro, representarOferta, representarViaje } from './representaciones.js';

export function crearRutas({ casosDeUso, config }) {
  const autenticado = autenticar({ secreto: config.secretoJwt });
  const rutas = Router();

  rutas.post('/viajes/estimacion', autenticado, requerirRol('pasajero'), validar({ body: esquemaViaje }), async (req, res) => {
    res.json(await casosDeUso.estimarViaje(req.validado.body));
  });

  rutas.post('/viajes', autenticado, requerirRol('pasajero'), validar({ body: esquemaViaje }), async (req, res) => {
    const viaje = await casosDeUso.solicitarViaje({ usuario: req.usuario, ...req.validado.body });
    res.status(201).json(representarViaje(viaje));
  });

  rutas.get(
    '/viajes/:id',
    autenticado,
    requerirRol('pasajero', 'chofer', 'operador'),
    validar({ params: esquemaIdDeViaje }),
    async (req, res) => {
      const { viaje, vista } = await casosDeUso.obtenerViaje({ usuario: req.usuario, viajeId: req.validado.params.id });
      res.json(representarViaje(viaje, { sinPasajero: vista === 'oferta' }));
    },
  );

  rutas.post(
    '/viajes/:id/cancelar',
    autenticado,
    requerirRol('pasajero', 'chofer', 'operador'),
    validar({ params: esquemaIdDeViaje, body: esquemaCancelacion }),
    async (req, res) => {
      const viaje = await casosDeUso.cancelarViaje({
        usuario: req.usuario,
        viajeId: req.validado.params.id,
        motivo: req.validado.body.motivo,
      });
      res.json(representarViaje(viaje));
    },
  );

  rutas.post(
    '/viajes/:id/aceptar',
    autenticado,
    requerirRol('chofer'),
    validar({ params: esquemaIdDeViaje }),
    async (req, res) => {
      const viaje = await casosDeUso.aceptarOferta({ usuario: req.usuario, viajeId: req.validado.params.id });
      res.json(representarViaje(viaje));
    },
  );

  rutas.post(
    '/viajes/:id/en-camino',
    autenticado,
    requerirRol('chofer'),
    validar({ params: esquemaIdDeViaje }),
    async (req, res) => {
      const viaje = await casosDeUso.marcarEnCamino({ usuario: req.usuario, viajeId: req.validado.params.id });
      res.json(representarViaje(viaje));
    },
  );

  rutas.post(
    '/viajes/:id/iniciar',
    autenticado,
    requerirRol('chofer'),
    validar({ params: esquemaIdDeViaje }),
    async (req, res) => {
      const viaje = await casosDeUso.iniciarViaje({ usuario: req.usuario, viajeId: req.validado.params.id });
      res.json(representarViaje(viaje));
    },
  );

  rutas.post(
    '/viajes/:id/finalizar',
    autenticado,
    requerirRol('chofer'),
    validar({ params: esquemaIdDeViaje }),
    async (req, res) => {
      const { viaje, cobro } = await casosDeUso.finalizarViaje({ usuario: req.usuario, viajeId: req.validado.params.id });
      res.json({ ...representarViaje(viaje), cobro: representarCobro(cobro) });
    },
  );

  rutas.get('/choferes/yo/ofertas', autenticado, requerirRol('chofer'), validar(), async (req, res) => {
    const ofertas = await casosDeUso.listarOfertasDelChofer({ usuario: req.usuario });
    res.json({ items: ofertas.map(representarOferta) });
  });

  rutas.put('/choferes/yo/perfil', autenticado, requerirRol('chofer'), validar({ body: esquemaPerfil }), async (req, res) => {
    res.json(representarChofer(await casosDeUso.guardarPerfilChofer({ usuario: req.usuario, ...req.validado.body })));
  });

  rutas.put(
    '/choferes/yo/disponibilidad',
    autenticado,
    requerirRol('chofer'),
    validar({ body: esquemaDisponibilidad }),
    async (req, res) => {
      res.json(representarChofer(await casosDeUso.cambiarDisponibilidad({ usuario: req.usuario, ...req.validado.body })));
    },
  );

  return rutas;
}
