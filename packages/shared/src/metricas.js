import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Router } from 'express';
import { requerirClaveInterna } from './auth.js';

const RESOLUCION_MS = 10;

export function crearRutaDeMetricas({ claveInterna }) {
  const demora = monitorEventLoopDelay({ resolution: RESOLUCION_MS });
  demora.enable();
  const rutas = Router();
  rutas.get('/metricas', requerirClaveInterna(claveInterna), (req, res) => {
    const { rss, heapUsed } = process.memoryUsage();
    res.json({
      lagEventLoopMs: {
        p50: lagEnMilisegundos(demora.percentile(50)),
        p99: lagEnMilisegundos(demora.percentile(99)),
        max: lagEnMilisegundos(demora.max),
      },
      memoria: { rss, heapUsed },
      uptimeS: Math.round(process.uptime()),
    });
  });
  return rutas;
}

// El histograma guarda el tiempo entre muestras, que incluye la resolución: el lag es lo que sobra.
export function lagEnMilisegundos(nanosegundos) {
  return Math.max(0, Math.round((nanosegundos - RESOLUCION_MS * 1_000_000) / 10_000) / 100);
}
