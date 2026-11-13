import { Router } from 'express';
import { autenticar, requerirRol } from '@rumbo/shared/auth.js';
import { exigirIdempotencia } from '@rumbo/shared/idempotencia.js';
import { crearLimiteDeTasa } from '@rumbo/shared/limite-de-tasa.js';
import { validar } from '@rumbo/shared/seguridad.js';
import {
  esquemaCancelacion, esquemaConsultaDeCercanos, esquemaDisponibilidad, esquemaIdDeViaje, esquemaPerfil, esquemaViaje, esquemaViajeProgramado,
} from './esquemas.js';
import {
  representarChofer, representarCobro, representarNotificacion, representarOferta, representarViaje,
} from './representaciones.js';

const SOLICITUDES_POR_MINUTO = 30;
const ESTIMACIONES_POR_MINUTO = 60;
const CONSULTAS_DE_CERCANOS_POR_MINUTO = 60;
const UN_MINUTO_MS = 60_000;

export function crearRutas({ casosDeUso, storeIdempotencia, config, logger }) {
  const autenticado = autenticar({ secreto: config.secretoJwt });
  const idempotente = (operacion) => exigirIdempotencia({ store: storeIdempotencia, operacion, logger });
  const limiteDeSolicitudes = crearLimiteDeTasa({
    maximo: SOLICITUDES_POR_MINUTO,
    ventanaMs: UN_MINUTO_MS,
    clave: (req) => req.usuario.id,
  });
  const limiteDeEstimaciones = crearLimiteDeTasa({
    maximo: ESTIMACIONES_POR_MINUTO,
    ventanaMs: UN_MINUTO_MS,
    clave: (req) => req.usuario.id,
  });
  const limiteDeCercanos = crearLimiteDeTasa({
    maximo: CONSULTAS_DE_CERCANOS_POR_MINUTO,
    ventanaMs: UN_MINUTO_MS,
    clave: (req) => req.usuario.id,
  });
  const rutas = Router();

  rutas.post(
    '/viajes/estimacion',
    autenticado,
    requerirRol('pasajero'),
    limiteDeEstimaciones,
    validar({ body: esquemaViaje }),
    async (req, res) => {
      res.json(await casosDeUso.estimarViaje(req.validado.body));
    },
  );

  rutas.post(
    '/viajes',
    autenticado,
    requerirRol('pasajero'),
    limiteDeSolicitudes,
    validar({ body: esquemaViaje }),
    idempotente('solicitar-viaje'),
    async (req, res) => {
      const viaje = await casosDeUso.solicitarViaje({ usuario: req.usuario, ...req.validado.body });
      res.status(201).json(representarViaje(viaje));
    },
  );

  rutas.post(
    '/viajes/programados',
    autenticado,
    requerirRol('pasajero'),
    limiteDeSolicitudes,
    validar({ body: esquemaViajeProgramado }),
    idempotente('agendar-viaje'),
    async (req, res) => {
      const viaje = await casosDeUso.agendarViaje({ usuario: req.usuario, ...req.validado.body });
      res.status(201).json(representarViaje(viaje));
    },
  );

  rutas.get(
    '/viajes/:id',
    autenticado,
    requerirRol('pasajero', 'chofer', 'operador'),
    validar({ params: esquemaIdDeViaje }),
    async (req, res) => {
      const { viaje, vista, cobro } = await casosDeUso.obtenerViaje({ usuario: req.usuario, viajeId: req.validado.params.id });
      const representacion = representarViaje(viaje, { sinPasajero: vista === 'oferta' });
      res.json(cobro ? { ...representacion, cobro: representarCobro(cobro) } : representacion);
    },
  );

  rutas.post(
    '/viajes/:id/cancelar',
    autenticado,
    requerirRol('pasajero', 'chofer', 'operador'),
    validar({ params: esquemaIdDeViaje, body: esquemaCancelacion }),
    idempotente('cancelar-viaje'),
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
    idempotente('aceptar-oferta'),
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
    idempotente('finalizar-viaje'),
    async (req, res) => {
      const { viaje, cobro } = await casosDeUso.finalizarViaje({ usuario: req.usuario, viajeId: req.validado.params.id });
      res.json({ ...representarViaje(viaje), cobro: representarCobro(cobro) });
    },
  );

  rutas.get('/zonas', autenticado, requerirRol('pasajero', 'chofer', 'operador', 'administrador'), validar(), async (req, res) => {
    res.json({ items: await casosDeUso.listarZonasActivas() });
  });

  rutas.get(
    '/choferes/cercanos',
    autenticado,
    requerirRol('pasajero'),
    limiteDeCercanos,
    validar({ query: esquemaConsultaDeCercanos }),
    async (req, res) => {
      res.json(await casosDeUso.listarChoferesCercanos(req.validado.query));
    },
  );

  rutas.get('/choferes/yo/ofertas', autenticado, requerirRol('chofer'), validar(), async (req, res) => {
    const ofertas = await casosDeUso.listarOfertasDelChofer({ usuario: req.usuario });
    res.json({ items: ofertas.map(representarOferta) });
  });

  rutas.get('/notificaciones', autenticado, requerirRol('pasajero', 'chofer'), validar(), async (req, res) => {
    const notificaciones = await casosDeUso.listarNotificaciones({ usuario: req.usuario });
    res.json({ items: notificaciones.map(representarNotificacion) });
  });

  rutas.get('/choferes/yo', autenticado, requerirRol('chofer'), validar(), async (req, res) => {
    res.json(representarChofer(await casosDeUso.obtenerPerfilChofer({ usuario: req.usuario })));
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
