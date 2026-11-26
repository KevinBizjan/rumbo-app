import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compararPorDistancia, distanciaEnMetros } from '../../src/dominio/distancia.js';
import { crearGrilla } from '../../src/dominio/grilla.js';
import { AHORA, CENTRO, desplazar } from './geografia.js';

const antes = (segundos) => new Date(AHORA.getTime() - segundos * 1000);
const ids = (candidatos) => candidatos.map((candidato) => candidato.choferId);

function grillaCon(choferes) {
  const grilla = crearGrilla({ celdaM: 1000, ttlS: 15 });
  for (const [choferId, punto, instante = AHORA] of choferes) grilla.actualizar(choferId, punto.lat, punto.lng, instante);
  return grilla;
}

function buscar(grilla, { desde = CENTRO, radioM = 5000, limite = 10, ahora = AHORA } = {}) {
  return grilla.buscarCercanos(desde.lat, desde.lng, radioM, limite, ahora);
}

function generadorDeAzar(semilla) {
  let estado = semilla;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function compararConFuerzaBruta({ cantidad, ladoM, semilla, consultas }) {
  const azar = generadorDeAzar(semilla);
  const grilla = crearGrilla({ celdaM: 1000, ttlS: 15 });
  const choferes = [];
  for (let i = 0; i < cantidad; i++) {
    const punto = desplazar(CENTRO, { norteM: (azar() - 0.5) * ladoM, esteM: (azar() - 0.5) * ladoM });
    const registradoEn = azar() < 0.2 ? antes(60) : AHORA;
    choferes.push({ choferId: `chofer-${i}`, ...punto, registradoEn });
    grilla.actualizar(`chofer-${i}`, punto.lat, punto.lng, registradoEn);
  }

  for (let i = 0; i < consultas; i++) {
    const origen = desplazar(CENTRO, { norteM: (azar() - 0.5) * ladoM, esteM: (azar() - 0.5) * ladoM });
    const radioM = 200 + azar() * 6000;
    const limite = 1 + Math.floor(azar() * 20);
    const esperado = choferes
      .filter((chofer) => chofer.registradoEn >= antes(15))
      .map((chofer) => ({ choferId: chofer.choferId, distanciaM: distanciaEnMetros(origen, chofer), lat: chofer.lat, lng: chofer.lng }))
      .filter((candidato) => candidato.distanciaM <= radioM)
      .sort(compararPorDistancia)
      .slice(0, limite);

    assert.deepEqual(grilla.buscarCercanos(origen.lat, origen.lng, radioM, limite, AHORA), esperado, `consulta ${i}`);
  }
}

test('devuelve primero a los más cercanos con su distancia', () => {
  const grilla = grillaCon([
    ['lejos', desplazar(CENTRO, { esteM: 300 })],
    ['cerca', desplazar(CENTRO, { esteM: 100 })],
    ['medio', desplazar(CENTRO, { norteM: 200 })],
  ]);

  const candidatos = buscar(grilla);

  assert.deepEqual(ids(candidatos), ['cerca', 'medio', 'lejos']);
  assert.ok(Math.abs(candidatos[0].distanciaM - 100) < 0.5);
});

test('no devuelve a los que están fuera del radio', () => {
  const grilla = grillaCon([
    ['dentro', desplazar(CENTRO, { esteM: 400 })],
    ['fuera', desplazar(CENTRO, { esteM: 600 })],
  ]);

  assert.deepEqual(ids(buscar(grilla, { radioM: 500 })), ['dentro']);
});

test('respeta el límite y se queda con los más cercanos', () => {
  const grilla = grillaCon([100, 200, 300, 400, 500].map((esteM) => [`a-${esteM}`, desplazar(CENTRO, { esteM })]));

  assert.deepEqual(ids(buscar(grilla, { limite: 2 })), ['a-100', 'a-200']);
});

test('encuentra a los choferes de las celdas vecinas que están dentro del radio', () => {
  const grilla = grillaCon([
    ['vecino', desplazar(CENTRO, { esteM: 1500 })],
    ['lejano', desplazar(CENTRO, { norteM: 2600 })],
  ]);

  assert.deepEqual(ids(buscar(grilla, { radioM: 2000 })), ['vecino']);
  assert.deepEqual(ids(buscar(grilla, { radioM: 3000 })), ['vecino', 'lejano']);
});

test('ignora las posiciones vencidas y respeta la que está justo en el TTL', () => {
  const grilla = grillaCon([
    ['justo', desplazar(CENTRO, { esteM: 100 }), antes(15)],
    ['vencido', desplazar(CENTRO, { esteM: 200 }), new Date(antes(15).getTime() - 1)],
  ]);

  assert.deepEqual(ids(buscar(grilla)), ['justo']);
});

test('un chofer que se mueve cambia de celda y aparece una sola vez', () => {
  const origen = desplazar(CENTRO, { esteM: 100 });
  const destino = desplazar(CENTRO, { esteM: 8000 });
  const grilla = grillaCon([['chofer', origen]]);

  grilla.actualizar('chofer', destino.lat, destino.lng, AHORA);

  assert.deepEqual(buscar(grilla, { radioM: 500 }), []);
  assert.deepEqual(ids(buscar(grilla, { desde: destino, radioM: 500 })), ['chofer']);
  assert.deepEqual(ids(buscar(grilla, { radioM: 20_000 })), ['chofer']);
});

test('un chofer que se mueve dentro de su celda mantiene la última posición', () => {
  const grilla = grillaCon([['chofer', desplazar(CENTRO, { esteM: 100 })]]);
  const nueva = desplazar(CENTRO, { esteM: 150 });

  grilla.actualizar('chofer', nueva.lat, nueva.lng, new Date(AHORA.getTime() + 2000));

  assert.deepEqual(grilla.posicionDe('chofer'), { ...nueva, registradoEn: new Date(AHORA.getTime() + 2000) });
  assert.equal(buscar(grilla).length, 1);
});

test('una posición más vieja no pisa a una más nueva', () => {
  const nueva = desplazar(CENTRO, { esteM: 100 });
  const vieja = desplazar(CENTRO, { esteM: 5000 });
  const grilla = grillaCon([['chofer', nueva, AHORA]]);

  grilla.actualizar('chofer', vieja.lat, vieja.lng, antes(10));

  assert.deepEqual(grilla.posicionDe('chofer'), { ...nueva, registradoEn: AHORA });
  assert.deepEqual(ids(buscar(grilla, { radioM: 500 })), ['chofer']);
});

test('posicionDe devuelve null para un chofer desconocido', () => {
  assert.equal(grillaCon([]).posicionDe('nadie'), null);
});

test('sin choferes no devuelve candidatos', () => {
  assert.deepEqual(buscar(grillaCon([])), []);
});

test('con muchos choferes coincide con la búsqueda por fuerza bruta', () => {
  compararConFuerzaBruta({ cantidad: 400, ladoM: 20_000, semilla: 7, consultas: 60 });
});

test('con pocos choferes y un radio grande coincide con la búsqueda por fuerza bruta', () => {
  compararConFuerzaBruta({ cantidad: 12, ladoM: 20_000, semilla: 11, consultas: 40 });
});

test('con choferes muy juntos y un límite chico coincide con la búsqueda por fuerza bruta', () => {
  compararConFuerzaBruta({ cantidad: 300, ladoM: 3_000, semilla: 3, consultas: 60 });
});
