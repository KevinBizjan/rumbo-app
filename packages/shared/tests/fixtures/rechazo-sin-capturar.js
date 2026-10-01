import express from 'express';
import { crearLogger } from '../../src/logger.js';
import { crearServidor } from '../../src/servidor.js';

const logger = crearLogger();
const servidor = crearServidor({
  app: express(),
  puerto: 0,
  alCerrar: async () => logger.info('alCerrar ejecutado'),
  timeoutMs: 5000,
  logger,
});

await servidor.iniciar();
Promise.reject(new Error('rechazo de prueba'));
