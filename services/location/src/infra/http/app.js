import express from 'express';
import { contextoDePedido } from '@rumbo/shared/contexto.js';
import { crearManejadorDeErrores } from '@rumbo/shared/errores.js';
import { crearRegistroDePedidos } from '@rumbo/shared/logger.js';
import { crearRutasDeSalud } from '@rumbo/shared/salud.js';

export function crearApp({ pool, carpetaMigraciones, logger }) {
  const app = express();
  app.use(contextoDePedido);
  app.use(crearRegistroDePedidos(logger));
  app.use(crearRutasDeSalud({ pool, carpetaMigraciones, logger }));
  app.use(crearManejadorDeErrores({ mapa: {}, logger }));
  return app;
}
