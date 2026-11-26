import { Router } from 'express';
import { autenticar, requerirClaveInterna, requerirRol } from '@rumbo/shared/auth.js';
import { crearLimiteDeTasa } from '@rumbo/shared/limite-de-tasa.js';
import { validar } from '@rumbo/shared/seguridad.js';
import { esquemaCandidatos, esquemaIdDeChofer, esquemaRecorrido, esquemaUbicacion } from './esquemas.js';

const UBICACIONES_POR_MINUTO = 60;
const UN_MINUTO_MS = 60_000;

export function crearRutas({ casosDeUso, config }) {
  const rutas = Router();
  const limitePorChofer = crearLimiteDeTasa({
    maximo: UBICACIONES_POR_MINUTO,
    ventanaMs: UN_MINUTO_MS,
    clave: (req) => req.usuario.id,
  });

  rutas.post(
    '/ubicaciones',
    autenticar({ secreto: config.secretoJwt }),
    requerirRol('chofer'),
    limitePorChofer,
    validar({ body: esquemaUbicacion }),
    async (req, res) => {
      await casosDeUso.registrarUbicacion({ choferId: req.usuario.id, ...req.validado.body });
      res.status(202).end();
    },
  );

  rutas.use('/interno', crearRutasInternas({ casosDeUso, config }));
  return rutas;
}

function crearRutasInternas({ casosDeUso, config }) {
  const interno = Router();
  interno.use(requerirClaveInterna(config.claveInterna));

  interno.get('/candidatos', validar({ query: esquemaCandidatos }), async (req, res) => {
    res.json({ candidatos: await casosDeUso.buscarCandidatos(req.validado.query) });
  });

  interno.get('/choferes/:id/posicion', validar({ params: esquemaIdDeChofer }), async (req, res) => {
    const { lat, lng, registradoEn } = await casosDeUso.obtenerPosicion({ choferId: req.validado.params.id });
    res.json({ lat, lng, actualizadoEn: registradoEn });
  });

  interno.get('/recorrido', validar({ query: esquemaRecorrido }), async (req, res) => {
    res.json(await casosDeUso.calcularRecorrido(req.validado.query));
  });

  return interno;
}
