import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Router } from 'express';
import { requerirClaveInterna } from './auth.js';

export function crearRutaDeMetricas({ claveInterna }) {
  const demora = monitorEventLoopDelay({ resolution: 10 });
  demora.enable();
  const rutas = Router();
  rutas.get('/metricas', requerirClaveInterna(claveInterna), (req, res) => {
    const { rss, heapUsed } = process.memoryUsage();
    res.json({
      lagEventLoopMs: {
        p50: aMilisegundos(demora.percentile(50)),
        p99: aMilisegundos(demora.percentile(99)),
        max: aMilisegundos(demora.max),
      },
      memoria: { rss, heapUsed },
      uptimeS: Math.round(process.uptime()),
    });
  });
  return rutas;
}

function aMilisegundos(nanosegundos) {
  return Math.round(nanosegundos / 10_000) / 100;
}
