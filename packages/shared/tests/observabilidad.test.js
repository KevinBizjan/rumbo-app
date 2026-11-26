import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { InMemoryMetricExporter, MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { crearMetricasHttp } from '../src/observabilidad.js';
import { crearRegistroDePedidos } from '../src/logger.js';
import { nombreDelServicio } from '../src/servicio.js';
import { ejecutarNode, levantar } from './ayudas.js';

const CREDENCIAL_CODIFICADA = Buffer.from('usuario-de-prueba:valor-de-prueba').toString('base64');
const APP_OBSERVADA = fileURLToPath(new URL('./fixtures/app-observada.js', import.meta.url));
const INSTRUMENTACION = new URL('../src/instrumentacion.js', import.meta.url).href;

async function levantarReceptorOtlp() {
  const recibidos = { traces: [], metrics: [], logs: [] };
  const servidor = createServer((req, res) => {
    const partes = [];
    req.on('data', (parte) => partes.push(parte));
    req.on('end', () => {
      const clave = req.url.endsWith('/v1/traces') ? 'traces' : req.url.endsWith('/v1/metrics') ? 'metrics' : 'logs';
      const texto = Buffer.concat(partes).toString('latin1');
      const cuerpo = req.headers['content-type'].includes('json') ? JSON.parse(texto) : null;
      recibidos[clave].push({ cuerpo, texto, autorizacion: req.headers.authorization });
      res.setHeader('Content-Type', 'application/json').end('{}');
    });
  });
  servidor.listen(0);
  await once(servidor, 'listening');
  return { recibidos, url: `http://127.0.0.1:${servidor.address().port}`, cerrar: () => new Promise((resolve) => servidor.close(resolve)) };
}

const SERVIDOR = 2;
const CLIENTE = 3;
const aplanarAtributos = (lista = []) => Object.fromEntries(lista.map(({ key, value }) => [key, Object.values(value)[0]]));
const spansDe = (recibidos) => recibidos.traces.flatMap(({ cuerpo }) => cuerpo.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans)));

test('con el SDK activo, un pedido deja spans de http, express, pg y fetch, métricas y el log con el mismo trace_id', async () => {
  const receptor = await levantarReceptorOtlp();

  const { codigo, lineas } = await ejecutarNode(APP_OBSERVADA, {
    OTEL_SDK_DISABLED: 'false',
    OTEL_SERVICE_NAME: 'prueba',
    OTEL_EXPORTER_OTLP_ENDPOINT: receptor.url,
    OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Basic%20${CREDENCIAL_CODIFICADA}`,
  }, ['--import', INSTRUMENTACION]);
  await receptor.cerrar();

  assert.equal(codigo, 0);
  const spans = spansDe(receptor.recibidos);
  const servidor = spans.find((span) => span.kind === SERVIDOR && span.name === 'GET /viajes/:id');
  assert.ok(servidor, 'falta el span HTTP del pedido');
  const delPedido = spans.filter((span) => span.traceId === servidor.traceId);
  const atributos = (span) => aplanarAtributos(span.attributes);
  assert.ok(delPedido.some((span) => atributos(span)['db.system.name'] === 'postgresql'), 'falta el span de pg');
  assert.ok(delPedido.some((span) => span.kind === CLIENTE && atributos(span)['url.full']?.endsWith('/eco')), 'falta el span del fetch saliente');
  assert.ok(delPedido.some((span) => span.name === 'request handler - /viajes/:id'), 'falta el span de express');
  assert.ok(receptor.recibidos.traces.every(({ autorizacion }) => autorizacion === `Basic ${CREDENCIAL_CODIFICADA}`));

  const lineaEnSalida = lineas.find((linea) => linea.mensaje === 'Dentro del pedido');
  assert.equal(lineaEnSalida.trace_id, servidor.traceId);
  assert.equal(lineaEnSalida.servicio, 'prueba');
  assert.match(lineaEnSalida.span_id, /^[0-9a-f]{16}$/);
  assert.ok(lineaEnSalida.idPedido);

  const registros = receptor.recibidos.logs.flatMap(({ cuerpo }) => cuerpo.resourceLogs.flatMap((r) => r.scopeLogs.flatMap((s) => s.logRecords)));
  const dentro = registros.find((registro) => registro.body.stringValue === 'Dentro del pedido');
  assert.equal(dentro.traceId, servidor.traceId);
  assert.equal(aplanarAtributos(dentro.attributes).servicio, 'prueba');

  const metricas = receptor.recibidos.metrics.map(({ texto }) => texto).join('');
  for (const nombre of ['pedidos_http_total', 'pedidos_http_duracion_ms', 'proceso_memoria_bytes', 'proceso_cpu_porcentaje']) assert.ok(metricas.includes(nombre), nombre);
});

test('con OTEL_SDK_DISABLED=true no abre ninguna conexión de exportación', async () => {
  const receptor = await levantarReceptorOtlp();

  const { codigo } = await ejecutarNode(APP_OBSERVADA, {
    OTEL_SDK_DISABLED: 'true',
    OTEL_EXPORTER_OTLP_ENDPOINT: receptor.url,
  }, ['--import', INSTRUMENTACION]);
  await receptor.cerrar();

  assert.equal(codigo, 0);
  assert.deepEqual(receptor.recibidos, { traces: [], metrics: [], logs: [] });
});

test('con el SDK activo y sin endpoint el servicio no arranca y nombra la variable', async () => {
  const { codigo, lineas } = await ejecutarNode(APP_OBSERVADA, { OTEL_SDK_DISABLED: 'false', OTEL_EXPORTER_OTLP_ENDPOINT: '' }, ['--import', INSTRUMENTACION]);

  assert.equal(codigo, 1);
  assert.ok(lineas.some((linea) => linea.variable === 'OTEL_EXPORTER_OTLP_ENDPOINT'));
});

test('el middleware suma al counter y al histograma con la ruta como patrón y cuenta los 5xx como errores', async () => {
  const exportador = new InMemoryMetricExporter(1);
  const lector = new PeriodicExportingMetricReader({ exporter: exportador, exportIntervalMillis: 3_600_000 });
  const meter = new MeterProvider({ readers: [lector] }).getMeter('prueba');
  const express = (await import('express')).default;
  const app = express();
  app.use(crearRegistroDePedidos({ info: () => {} }, { metricas: crearMetricasHttp({ servicio: 'prueba', meter }) }));
  app.get('/viajes/:id', (req, res) => res.json({}));
  app.get('/roto', (req, res) => res.status(500).end());
  const { url, cerrar } = await levantar(app);

  await fetch(`${url}/viajes/uno`);
  await fetch(`${url}/viajes/dos`);
  await fetch(`${url}/roto`);
  await fetch(`${url}/no-existe`);
  await cerrar();
  await lector.forceFlush();

  const medidas = new Map(exportador.getMetrics().flatMap((r) => r.scopeMetrics.flatMap((s) => s.metrics)).map((m) => [m.descriptor.name, m.dataPoints]));
  const porRuta = (puntos) => Object.fromEntries(puntos.map((punto) => [`${punto.attributes.ruta} ${punto.attributes.estado}`, punto.value]));
  assert.deepEqual(porRuta(medidas.get('pedidos_http_total')), { '/viajes/:id 200': 2, '/roto 500': 1, 'sin_ruta 404': 1 });
  assert.deepEqual(porRuta(medidas.get('errores_http_total')), { '/roto 500': 1 });
  assert.equal(medidas.get('pedidos_http_duracion_ms').reduce((suma, punto) => suma + punto.value.count, 0), 4);
  assert.equal(medidas.get('pedidos_http_total')[0].attributes.servicio, 'prueba');
});

test('el nombre del servicio sale de OTEL_SERVICE_NAME o de la carpeta del servicio', () => {
  assert.equal(nombreDelServicio({ OTEL_SERVICE_NAME: 'trips' }, 'x.js'), 'trips');
  assert.equal(nombreDelServicio({}, '/app/services/location/src/servidor.js'), 'location');
  assert.equal(nombreDelServicio({}, '/app/otra/cosa.js'), undefined);
});
