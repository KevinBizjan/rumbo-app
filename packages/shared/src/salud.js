import { Router } from 'express';
import { migracionesPendientes } from './db.js';

export function crearRutasDeSalud({ pool, carpetaMigraciones, logger }) {
  const rutas = Router();
  rutas.get('/health', (req, res) => {
    res.json({ estado: 'vivo' });
  });
  rutas.get('/ready', async (req, res) => {
    const motivo = await motivoParaNoEstarListo({ apagando: req.app.locals.apagando, pool, carpetaMigraciones, logger });
    if (motivo) return res.status(503).json({ estado: 'no_listo', motivo });
    res.json({ estado: 'listo' });
  });
  return rutas;
}

async function motivoParaNoEstarListo({ apagando, pool, carpetaMigraciones, logger }) {
  if (apagando) return 'apagando';
  try {
    await pool.query('SELECT 1');
  } catch (error) {
    logger.warn('La base no responde', { error });
    return 'base_no_disponible';
  }
  const pendientes = await migracionesPendientes(pool, carpetaMigraciones);
  return pendientes.length > 0 ? 'migraciones_pendientes' : null;
}
