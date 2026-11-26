import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatosInvalidos } from '../../src/dominio/errores.js';
import { CENTRO, CHOFER_A, CHOFER_B, CHOFER_C, desplazar, prepararDominio } from './preparar.js';

async function registrar(dominio, choferId, desplazamiento) {
  await dominio.registrarUbicacion({ choferId, ...desplazar(CENTRO, desplazamiento) });
}

test('devuelve los candidatos del más cercano al más lejano con la distancia redondeada', async () => {
  const dominio = prepararDominio();
  await registrar(dominio, CHOFER_A, { esteM: 800 });
  await registrar(dominio, CHOFER_B, { esteM: 120 });

  const candidatos = await dominio.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 10 });

  assert.deepEqual(candidatos.map((candidato) => candidato.choferId), [CHOFER_B, CHOFER_A]);
  assert.deepEqual(candidatos.map((candidato) => candidato.distanciaM), [120, 800]);
  assert.ok(candidatos.every((candidato) => Number.isInteger(candidato.distanciaM)));
});

test('cada candidato trae la posición vigente del chofer', async () => {
  const dominio = prepararDominio();
  const posicion = desplazar(CENTRO, { esteM: 300 });
  await dominio.registrarUbicacion({ choferId: CHOFER_A, ...posicion });

  const [candidato] = await dominio.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 10 });

  assert.equal(candidato.lat, posicion.lat);
  assert.equal(candidato.lng, posicion.lng);
});

test('deja de devolver a un chofer cuando su posición vence', async () => {
  const dominio = prepararDominio({ ttlS: 15 });
  await registrar(dominio, CHOFER_A, { esteM: 100 });
  dominio.reloj.avanzar(10_000);
  await registrar(dominio, CHOFER_B, { esteM: 200 });

  dominio.reloj.avanzar(6_000);

  const candidatos = await dominio.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 10 });
  assert.deepEqual(candidatos.map((candidato) => candidato.choferId), [CHOFER_B]);
});

test('respeta el radio y el límite', async () => {
  const dominio = prepararDominio();
  await registrar(dominio, CHOFER_A, { esteM: 100 });
  await registrar(dominio, CHOFER_B, { esteM: 200 });
  await registrar(dominio, CHOFER_C, { esteM: 9000 });

  const conLimite = await dominio.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 1 });
  const conRadio = await dominio.buscarCandidatos({ ...CENTRO, radioM: 150, limite: 10 });

  assert.deepEqual(conLimite.map((candidato) => candidato.choferId), [CHOFER_A]);
  assert.deepEqual(conRadio.map((candidato) => candidato.choferId), [CHOFER_A]);
});

test('sin choferes cercanos devuelve una lista vacía', async () => {
  const dominio = prepararDominio();

  assert.deepEqual(await dominio.buscarCandidatos({ ...CENTRO, radioM: 5000, limite: 10 }), []);
});

test('rechaza una ubicación, un radio o un límite inválidos', async () => {
  const dominio = prepararDominio();
  const casos = [
    { lat: 91, lng: 0, radioM: 100, limite: 1 },
    { ...CENTRO, radioM: 0, limite: 1 },
    { ...CENTRO, radioM: -5, limite: 1 },
    { ...CENTRO, radioM: Infinity, limite: 1 },
    { ...CENTRO, radioM: 100, limite: 0 },
    { ...CENTRO, radioM: 100, limite: 1.5 },
  ];

  for (const caso of casos) {
    await assert.rejects(dominio.buscarCandidatos(caso), DatosInvalidos, JSON.stringify(caso));
  }
});
