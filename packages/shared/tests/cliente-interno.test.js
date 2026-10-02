import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import express from 'express';
import { requerirClaveInterna } from '../src/auth.js';
import { crearClienteInterno } from '../src/cliente-interno.js';
import { contextoDePedido, obtenerContexto } from '../src/contexto.js';
import { crearManejadorDeErrores } from '../src/errores.js';
import { crearLoggerDePrueba, levantar } from './ayudas.js';

const CLAVE = randomBytes(16).toString('hex');
let urlLocation;
let cerrarLocation;
let urlTrips;
let cerrarTrips;

before(async () => {
  const location = express();
  location.use(contextoDePedido);
  location.use(express.json());
  location.use('/interno', requerirClaveInterna(CLAVE));
  location.post('/interno/eco', (req, res) => {
    res.json({ recibido: req.body, idPedidoOrigen: obtenerContexto().idPedidoOrigen });
  });
  location.get('/interno/lento', async (req, res) => {
    await esperar(500);
    res.json({ tarde: true });
  });
  location.use(crearManejadorDeErrores({ mapa: {}, logger: crearLoggerDePrueba().logger }));
  ({ url: urlLocation, cerrar: cerrarLocation } = await levantar(location));

  const pedirALocation = crearClienteInterno({ urlBase: urlLocation, claveInterna: CLAVE, timeoutMs: 5000 });
  const trips = express();
  trips.use(contextoDePedido);
  trips.get('/viajes', async (req, res) => {
    res.json({ idPedido: obtenerContexto().idPedido, location: await pedirALocation('/interno/eco', { metodo: 'POST', cuerpo: { lat: -27.45 } }) });
  });
  ({ url: urlTrips, cerrar: cerrarTrips } = await levantar(trips));
});

after(async () => {
  await cerrarTrips();
  await cerrarLocation();
});

test('manda la clave interna, el cuerpo y el X-Request-Id del pedido en curso', async () => {
  const { idPedido, location } = await (await fetch(`${urlTrips}/viajes`)).json();

  assert.deepEqual(location, { estado: 200, cuerpo: { recibido: { lat: -27.45 }, idPedidoOrigen: idPedido } });
});

test('con otra clave el servicio llamado responde 401', async () => {
  const pedirConOtraClave = crearClienteInterno({ urlBase: urlLocation, claveInterna: 'otra-clave', timeoutMs: 1000 });

  const { estado, cuerpo } = await pedirConOtraClave('/interno/eco', { metodo: 'POST', cuerpo: {} });

  assert.equal(estado, 401);
  assert.equal(cuerpo.error.codigo, 'NO_AUTENTICADO');
});

test('si el servicio no responde a tiempo rechaza con TimeoutError', async () => {
  const pedir = crearClienteInterno({ urlBase: urlLocation, claveInterna: CLAVE, timeoutMs: 100 });

  await assert.rejects(pedir('/interno/lento'), { name: 'TimeoutError' });
});
