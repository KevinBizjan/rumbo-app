import express from 'express';
import { contextoDePedido } from '@rumbo/shared/contexto.js';
import { crearManejadorDeErrores } from '@rumbo/shared/errores.js';
import { crearRegistroDePedidos } from '@rumbo/shared/logger.js';
import { crearMetricasHttp } from '@rumbo/shared/observabilidad.js';
import { crearRutaDeMetricas } from '@rumbo/shared/metricas.js';
import { crearRutasDeSalud } from '@rumbo/shared/salud.js';
import { aplicarSeguridadBase } from '@rumbo/shared/seguridad.js';
import { mapaDeErrores } from './mapa-de-errores.js';
import { crearRutas } from './rutas.js';
import { crearRutasAdmin } from './rutas-admin.js';
import { crearRutasSeguimiento } from './rutas-seguimiento.js';

export function crearApp({ pool, carpetaMigraciones, casosDeUso, storeIdempotencia, enVivo, config, logger }) {
  const app = express();
  app.use(contextoDePedido);
  app.use(crearRegistroDePedidos(logger, { metricas: crearMetricasHttp({ servicio: 'trips' }) }));
  aplicarSeguridadBase(app, { origenes: config.origenesCors, proxiesConfiables: config.proxiesConfiables });
  app.use(crearRutasDeSalud({ pool, carpetaMigraciones, logger }));
  app.use(crearRutaDeMetricas({ claveInterna: config.claveInterna }));
  app.use(crearRutas({ casosDeUso, storeIdempotencia, config, logger }));
  app.use(crearRutasSeguimiento({ casosDeUso, enVivo, config, logger }));
  app.use(crearRutasAdmin({ casosDeUso, config }));
  app.use(crearManejadorDeErrores({ mapa: mapaDeErrores, logger }));
  return app;
}
