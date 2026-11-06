import express from 'express';
import { contextoDePedido } from '@rumbo/shared/contexto.js';
import { crearManejadorDeErrores } from '@rumbo/shared/errores.js';
import { crearRegistroDePedidos } from '@rumbo/shared/logger.js';
import { crearMetricasHttp } from '@rumbo/shared/observabilidad.js';
import { crearRutaDeMetricas } from '@rumbo/shared/metricas.js';
import { crearRutasDeSalud } from '@rumbo/shared/salud.js';
import { aplicarSeguridadBase } from '@rumbo/shared/seguridad.js';
import { mapaDeErrores } from './mapa-de-errores.js';
import { crearRutasDeAutenticacion } from './rutas.js';

export function crearApp({ pool, carpetaMigraciones, casosDeUso, storeIdempotencia, config, logger }) {
  const app = express();
  app.use(contextoDePedido);
  app.use(crearRegistroDePedidos(logger, { metricas: crearMetricasHttp({ servicio: 'identity' }) }));
  aplicarSeguridadBase(app, { origenes: config.origenesCors, proxiesConfiables: config.proxiesConfiables });
  app.use(crearRutasDeSalud({ pool, carpetaMigraciones, logger }));
  app.use(crearRutaDeMetricas({ claveInterna: config.claveInterna }));
  app.use(crearRutasDeAutenticacion({ casosDeUso, storeIdempotencia, config, logger }));
  app.use(crearManejadorDeErrores({ mapa: mapaDeErrores, logger }));
  return app;
}
