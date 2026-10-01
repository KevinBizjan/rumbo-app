import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import express from 'express';
import { crearServidor, registrarStream } from '../src/servidor.js';
import { crearLoggerDePrueba, ejecutarNode } from './ayudas.js';

function crearServidorDePrueba({ app, alCerrar = async () => {}, timeoutMs = 5000 }) {
  const { logger, lineas } = crearLoggerDePrueba();
  const salidas = [];
  const servidor = crearServidor({ app, puerto: 0, alCerrar, timeoutMs, logger, salir: (codigo) => salidas.push(codigo) });
  return { servidor, lineas, salidas };
}

test('detener() deja terminar un pedido lento, cierra un stream abierto y recién después llama a alCerrar', async () => {
  const eventos = [];
  let avisarLlegada;
  const llegoElLento = new Promise((resolve) => { avisarLlegada = resolve; });
  const app = express();
  app.get('/lento', async (req, res) => {
    avisarLlegada();
    await esperar(200);
    eventos.push('lento respondido');
    res.json({ terminado: true });
  });
  app.get('/stream', (req, res) => {
    registrarStream(res);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(': abierto\n\n');
  });
  const { servidor, salidas } = crearServidorDePrueba({ app, alCerrar: async () => eventos.push('alCerrar') });
  const url = `http://localhost:${await servidor.iniciar()}`;
  const lector = (await fetch(`${url}/stream`, { signal: AbortSignal.timeout(2000) })).body.getReader();
  await lector.read();
  const pedidoLento = fetch(`${url}/lento`);
  await llegoElLento;

  const inicioDelApagado = performance.now();
  const detenido = servidor.detener();

  assert.equal(app.locals.apagando, true);
  const respuesta = await pedidoLento;
  assert.equal(respuesta.status, 200);
  assert.deepEqual(await respuesta.json(), { terminado: true });
  assert.equal((await lector.read()).done, true);
  await detenido;
  assert.ok(performance.now() - inicioDelApagado < 2000, 'el apagado no debe esperar el keep-alive de las conexiones');
  assert.deepEqual(eventos, ['lento respondido', 'alCerrar']);
  assert.deepEqual(salidas, [0]);
  await assert.rejects(fetch(`${url}/lento`));
});

test('si el apagado supera el tiempo límite sale igual con código 1 y lo registra', async () => {
  const { servidor, lineas, salidas } = crearServidorDePrueba({
    app: express(),
    alCerrar: () => new Promise(() => {}),
    timeoutMs: 100,
  });
  await servidor.iniciar();

  servidor.detener();
  await esperar(300);

  assert.deepEqual(salidas, [1]);
  assert.ok(lineas.some((linea) => linea.mensaje === 'El apagado superó el tiempo límite'));
});

test('SIGTERM solo invoca detener()', async () => {
  const { servidor, salidas } = crearServidorDePrueba({ app: express() });
  await servidor.iniciar();

  process.emit('SIGTERM');
  await servidor.detener();

  assert.deepEqual(salidas, [0]);
  assert.equal(process.listenerCount('SIGTERM'), 0);
});

test('una promesa rechazada sin capturar se registra y dispara detener() con código 1', async () => {
  const { codigo, lineas } = await ejecutarNode(path.join(import.meta.dirname, 'fixtures', 'rechazo-sin-capturar.js'));
  const mensajes = lineas.map((linea) => linea.mensaje);

  assert.equal(codigo, 1);
  const lineaDelError = lineas.find((linea) => linea.mensaje === 'Promesa rechazada sin capturar');
  assert.equal(lineaDelError.nivel, 'error');
  assert.equal(lineaDelError.error.mensaje, 'rechazo de prueba');
  assert.deepEqual(mensajes.slice(mensajes.indexOf('Promesa rechazada sin capturar')), [
    'Promesa rechazada sin capturar',
    'Apagado iniciado',
    'alCerrar ejecutado',
    'Proceso terminado',
  ]);
  assert.equal(lineas.at(-1).codigo, 1);
});
