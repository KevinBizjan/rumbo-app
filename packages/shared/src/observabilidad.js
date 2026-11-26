import { metrics } from '@opentelemetry/api';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { z } from 'zod';
import { cargarConfig } from './config.js';
import { nombreDelServicio } from './servicio.js';

const INTERVALO_DE_METRICAS_MS = 15_000;
const MICROSEGUNDOS_POR_MS = 1000;
const esquemaObservabilidad = z.object({
  OTEL_SDK_DISABLED: z.enum(['true', 'false']),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
  OTEL_EXPORTER_OTLP_HEADERS: z.string().optional(),
});
let sdk = null;

export function iniciarObservabilidad(variables = process.env) {
  const configurada = cargarConfig(esquemaObservabilidad, { OTEL_SDK_DISABLED: 'true', ...variables });
  if (configurada.OTEL_SDK_DISABLED === 'true') return null;
  if (!configurada.OTEL_EXPORTER_OTLP_ENDPOINT) cargarConfig(esquemaObservabilidad.required({ OTEL_EXPORTER_OTLP_ENDPOINT: true }), variables);

  sdk = new NodeSDK({
    serviceName: nombreDelServicio(variables),
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter(), exportIntervalMillis: INTERVALO_DE_METRICAS_MS })],
    logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
    instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation(), new PgInstrumentation(), new UndiciInstrumentation()],
  });
  sdk.start();
  return sdk;
}

export async function apagarObservabilidad() {
  const activo = sdk;
  sdk = null;
  await activo?.shutdown();
}

export function crearMetricasHttp({ servicio, meter = metrics.getMeter('rumbo') }) {
  const pedidos = meter.createCounter('pedidos_http_total');
  const errores = meter.createCounter('errores_http_total');
  const duracion = meter.createHistogram('pedidos_http_duracion_ms');
  return {
    registrarPedido({ metodo, ruta, estado, duracionMs }) {
      const etiquetas = { servicio, metodo, ruta, estado: String(estado) };
      pedidos.add(1, etiquetas);
      duracion.record(duracionMs, etiquetas);
      if (estado >= 500) errores.add(1, etiquetas);
    },
  };
}

export function registrarMetricasDelProceso({ servicio, meter = metrics.getMeter('rumbo') }) {
  let anterior = { uso: process.cpuUsage(), instante: performance.now() };
  meter.createObservableGauge('proceso_memoria_bytes').addCallback((resultado) => {
    const { rss, heapUsed } = process.memoryUsage();
    resultado.observe(rss, { servicio, tipo: 'rss' });
    resultado.observe(heapUsed, { servicio, tipo: 'heap' });
  });
  meter.createObservableGauge('proceso_cpu_porcentaje').addCallback((resultado) => {
    const ahora = { uso: process.cpuUsage(), instante: performance.now() };
    const usadoMs = (ahora.uso.user - anterior.uso.user + ahora.uso.system - anterior.uso.system) / MICROSEGUNDOS_POR_MS;
    resultado.observe(Math.round((usadoMs / (ahora.instante - anterior.instante)) * 10_000) / 100, { servicio });
    anterior = ahora;
  });
}

export function crearContadoresDeCache({ servicio, meter = metrics.getMeter('rumbo') }) {
  const aciertos = meter.createCounter('cache_aciertos_total');
  const fallos = meter.createCounter('cache_fallos_total');
  return {
    acierto: (recurso) => aciertos.add(1, { servicio, recurso }),
    fallo: (recurso) => fallos.add(1, { servicio, recurso }),
  };
}
