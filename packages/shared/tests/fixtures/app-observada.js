import express from 'express';
import { contextoDePedido } from '../../src/contexto.js';
import { crearPool } from '../../src/db.js';
import { crearLogger, crearRegistroDePedidos } from '../../src/logger.js';
import { apagarObservabilidad, crearMetricasHttp, registrarMetricasDelProceso } from '../../src/observabilidad.js';
import { levantar } from '../ayudas.js';

registrarMetricasDelProceso({ servicio: 'prueba' });
const logger = crearLogger();
const pool = crearPool({ url: process.env.SHARED_TEST_DATABASE_URL, logger });
const app = express();
app.use(contextoDePedido);
app.use(crearRegistroDePedidos(logger, { metricas: crearMetricasHttp({ servicio: 'prueba' }) }));
app.get('/eco', (req, res) => res.json({ ok: true }));
app.get('/viajes/:id', async (req, res) => {
  await pool.query('SELECT 1');
  await fetch(`${req.protocol}://${req.get('host')}/eco`);
  logger.info('Dentro del pedido', { viajeId: req.params.id });
  res.json({ ok: true });
});

const servidor = await levantar(app);
await fetch(`${servidor.url}/viajes/abc`);
await servidor.cerrar();
await pool.end();
await apagarObservabilidad();
