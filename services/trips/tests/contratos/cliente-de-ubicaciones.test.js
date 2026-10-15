import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import { afterEach, describe, test } from 'node:test';
import { cargarConfig } from '@rumbo/shared/config.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { componer as componerLocation } from '../../../location/src/composicion.js';
import { esquemaConfig as esquemaConfigLocation } from '../../../location/src/config.js';
import { crearRelojManual } from '../../../location/src/infra/memoria/reloj-manual.js';
import { distanciaEnMetros } from '../../src/dominio/distancia.js';
import { crearClienteUbicacionesHttp } from '../../src/infra/externos/cliente-ubicaciones-http.js';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { tokenDe } from '../ayudas.js';

const CENTRO = { lat: -27.4512, lng: -58.9867 };
const INICIO = new Date('2026-10-15T12:00:00.000Z');
const METROS_POR_GRADO = (6_371_000 * Math.PI) / 180;
const CHOFER_A = '00000000-0000-4000-8000-000000000021';
const CHOFER_B = '00000000-0000-4000-8000-000000000022';
const CHOFER_C = '00000000-0000-4000-8000-000000000023';

const alNorte = (metros) => ({ lat: CENTRO.lat + metros / METROS_POR_GRADO, lng: CENTRO.lng });
const ids = (candidatos) => candidatos.map((candidato) => candidato.choferId);
const recursos = [];

afterEach(async () => {
  while (recursos.length > 0) await recursos.pop()();
});

function capturarLogs() {
  const lineas = [];
  return { lineas, logger: crearLogger({ nivel: 'debug', escribir: (linea) => lineas.push(linea) }) };
}

function escenarioEnMemoria() {
  const memoria = crearClienteUbicacionesMemoria();
  return {
    cliente: memoria,
    async publicarPosicion(choferId, punto) {
      memoria.fijarPosicion(choferId, { ...punto, actualizadoEn: new Date() });
    },
    async cargarRecorrido(choferId, puntos) {
      const metros = puntos.slice(1).reduce((total, punto, i) => total + distanciaEnMetros(puntos[i], punto), 0);
      memoria.fijarRecorrido(choferId, Math.round(metros));
      return { desde: INICIO, hasta: new Date(INICIO.getTime() + 3_600_000) };
    },
    async caer() {
      memoria.caer();
    },
  };
}

async function escenarioContraLocation() {
  const config = cargarConfig(esquemaConfigLocation, {
    ...process.env,
    LOCATION_DATABASE_URL: process.env.LOCATION_TEST_DATABASE_URL,
    UBICACIONES_MODO: 'memoria',
  });
  const reloj = crearRelojManual(INICIO);
  const { app, alCerrar } = componerLocation({
    config,
    logger: crearLogger({ nivel: 'error', escribir: () => {} }),
    externos: { reloj },
  });
  const servidor = app.listen(0);
  await once(servidor, 'listening');
  let cerrado = false;
  const cerrarServidor = async () => {
    if (cerrado) return;
    cerrado = true;
    await new Promise((resolve) => servidor.close(resolve));
  };
  recursos.push(cerrarServidor, alCerrar);

  const urlBase = `http://localhost:${servidor.address().port}`;
  const publicar = (choferId, punto) => fetch(`${urlBase}/ubicaciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenDe({ id: choferId, rol: 'chofer' })}` },
    body: JSON.stringify(punto),
  });

  return {
    cliente: crearClienteUbicacionesHttp({
      urlBase,
      claveInterna: process.env.INTERNAL_API_KEY,
      timeoutMs: 1500,
      logger: crearLogger({ nivel: 'error', escribir: () => {} }),
    }),
    async publicarPosicion(choferId, punto) {
      assert.equal((await publicar(choferId, punto)).status, 202);
    },
    async cargarRecorrido(choferId, puntos) {
      const desde = reloj.ahora();
      for (const punto of puntos) {
        assert.equal((await publicar(choferId, punto)).status, 202);
        reloj.avanzar(6000);
      }
      return { desde, hasta: reloj.ahora() };
    },
    async caer() {
      await cerrarServidor();
    },
  };
}

const escenarios = [
  ['memoria', async () => escenarioEnMemoria()],
  ['location real por HTTP', escenarioContraLocation],
];

for (const [nombre, crear] of escenarios) {
  describe(`ClienteDeUbicaciones (${nombre})`, () => {
    test('devuelve los candidatos del más cercano al más lejano con la distancia en metros enteros', async () => {
      const escenario = await crear();
      await escenario.publicarPosicion(CHOFER_A, alNorte(900));
      await escenario.publicarPosicion(CHOFER_B, alNorte(150));

      const candidatos = await escenario.cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 10 });

      assert.deepEqual(ids(candidatos), [CHOFER_B, CHOFER_A]);
      assert.deepEqual(candidatos.map((candidato) => candidato.distanciaM), [150, 900]);
    });

    test('respeta el radio y el límite', async () => {
      const escenario = await crear();
      await escenario.publicarPosicion(CHOFER_A, alNorte(100));
      await escenario.publicarPosicion(CHOFER_B, alNorte(200));
      await escenario.publicarPosicion(CHOFER_C, alNorte(9000));

      const conLimite = await escenario.cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 1 });
      const conRadio = await escenario.cliente.buscarCandidatos({ ...CENTRO, radioM: 150, limite: 10 });

      assert.deepEqual(ids(conLimite), [CHOFER_A]);
      assert.deepEqual(ids(conRadio), [CHOFER_A]);
    });

    test('sin choferes devuelve una lista vacía', async () => {
      const escenario = await crear();

      assert.deepEqual(await escenario.cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 10 }), []);
    });

    test('devuelve la posición del chofer con su hora y null si no tiene', async () => {
      const escenario = await crear();
      await escenario.publicarPosicion(CHOFER_A, alNorte(300));

      const posicion = await escenario.cliente.obtenerPosicion(CHOFER_A);

      assert.deepEqual({ lat: posicion.lat, lng: posicion.lng }, alNorte(300));
      assert.ok(posicion.actualizadoEn instanceof Date && !Number.isNaN(posicion.actualizadoEn.getTime()));
      assert.equal(await escenario.cliente.obtenerPosicion(CHOFER_B), null);
    });

    test('devuelve la distancia recorrida por el chofer en el intervalo', async () => {
      const escenario = await crear();
      const puntos = [0, 400, 1100, 2000].map(alNorte);
      const { desde, hasta } = await escenario.cargarRecorrido(CHOFER_A, puntos);

      const recorrido = await escenario.cliente.obtenerRecorrido({ choferId: CHOFER_A, desde, hasta });

      assert.ok(Math.abs(recorrido.distanciaM - 2000) <= 1, `distanciaM ${recorrido.distanciaM}`);
    });

    test('si location no responde no lanza: lista vacía y null', async () => {
      const escenario = await crear();
      await escenario.publicarPosicion(CHOFER_A, alNorte(100));
      const intervalo = { desde: INICIO, hasta: new Date(INICIO.getTime() + 60_000) };

      await escenario.caer();

      assert.deepEqual(await escenario.cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 10 }), []);
      assert.equal(await escenario.cliente.obtenerPosicion(CHOFER_A), null);
      assert.equal(await escenario.cliente.obtenerRecorrido({ choferId: CHOFER_A, ...intervalo }), null);
    });
  });
}

describe('cliente-ubicaciones-http ante un location que falla', () => {
  async function levantarFalso(manejador) {
    const pedidos = [];
    const servidor = http.createServer((req, res) => {
      pedidos.push({ url: req.url, encabezados: req.headers });
      manejador(req, res);
    });
    servidor.listen(0);
    await once(servidor, 'listening');
    recursos.push(async () => {
      servidor.closeAllConnections();
      await new Promise((resolve) => servidor.close(resolve));
    });
    return { urlBase: `http://localhost:${servidor.address().port}`, pedidos };
  }

  function crearCliente(urlBase, { timeoutMs = 500, claveInterna = process.env.INTERNAL_API_KEY } = {}) {
    const { lineas, logger } = capturarLogs();
    return { lineas, cliente: crearClienteUbicacionesHttp({ urlBase, claveInterna, timeoutMs, logger }) };
  }

  test('un location que no contesta vence por timeout y devuelve sin datos', async () => {
    const { urlBase } = await levantarFalso(() => {});
    const { cliente, lineas } = crearCliente(urlBase, { timeoutMs: 100 });
    const inicio = Date.now();

    const candidatos = await cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 5 });

    assert.deepEqual(candidatos, []);
    assert.ok(Date.now() - inicio < 2000);
    assert.ok(lineas.some((linea) => linea.includes('location no respondió')));
  });

  test('un estado 500 o 401 devuelve sin datos y se registra', async () => {
    for (const estado of [500, 401]) {
      const { urlBase } = await levantarFalso((req, res) => {
        res.writeHead(estado, { 'Content-Type': 'application/json' }).end('{"error":{"codigo":"X"}}');
      });
      const { cliente, lineas } = crearCliente(urlBase);

      assert.deepEqual(await cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 5 }), []);
      assert.equal(await cliente.obtenerPosicion(CHOFER_A), null);
      assert.equal(await cliente.obtenerRecorrido({ choferId: CHOFER_A, desde: INICIO, hasta: INICIO }), null);
      assert.equal(lineas.filter((linea) => linea.includes(`"estado":${estado}`)).length, 3);
    }
  });

  test('una respuesta con otra forma se trata como sin datos', async () => {
    const { urlBase } = await levantarFalso((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"candidatos":"todos","lat":"x","distanciaM":"lejos"}');
    });
    const { cliente } = crearCliente(urlBase);

    assert.deepEqual(await cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 5 }), []);
    assert.equal(await cliente.obtenerPosicion(CHOFER_A), null);
    assert.equal(await cliente.obtenerRecorrido({ choferId: CHOFER_A, desde: INICIO, hasta: INICIO }), null);
  });

  test('un chofer sin posición (404) no se registra como error', async () => {
    const { urlBase } = await levantarFalso((req, res) => {
      res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":{"codigo":"NO_ENCONTRADO"}}');
    });
    const { cliente, lineas } = crearCliente(urlBase);

    assert.equal(await cliente.obtenerPosicion(randomUUID()), null);
    assert.deepEqual(lineas, []);
  });

  test('envía la clave interna y no la deja en los logs', async () => {
    const { urlBase, pedidos } = await levantarFalso((req, res) => {
      res.writeHead(500).end();
    });
    const { cliente, lineas } = crearCliente(urlBase);

    await cliente.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 5 });

    assert.equal(pedidos[0].encabezados['x-internal-key'], process.env.INTERNAL_API_KEY);
    assert.ok(lineas.length > 0);
    assert.ok(lineas.every((linea) => !linea.includes(process.env.INTERNAL_API_KEY)));
  });
});
