import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import {
  armarGrupos, ARCHIVOS_CARRERA, ARCHIVOS_TAREA_PESADA, METRICAS_CARRERA, METRICAS_TAREA_PESADA, valorEn,
} from '../js/mediciones-datos.js';

const CARPETA = new URL('../../docs/mediciones-datos/', import.meta.url);

async function cargar(archivos) {
  return Promise.all(archivos.map(async ({ archivo, etiqueta, clase }) => ({
    etiqueta,
    clase,
    corridas: JSON.parse(await readFile(new URL(archivo, CARPETA), 'utf8')),
  })));
}

describe('datos de las mediciones', () => {
  it('valorEn recorre una ruta con puntos', () => {
    assert.equal(valorEn({ a: { b: { c: 7 } } }, 'a.b.c'), 7);
    assert.equal(valorEn({ a: 1 }, 'a.b.c'), undefined);
  });

  it('cada metrica de la tarea pesada existe en las tres corridas de cada escenario', async () => {
    const conjuntos = await cargar(ARCHIVOS_TAREA_PESADA);
    for (const metrica of METRICAS_TAREA_PESADA) {
      const grupos = armarGrupos(conjuntos, metrica.ruta);
      for (const grupo of grupos) {
        assert.equal(grupo.valores.length, 3, `${metrica.ruta} en ${grupo.etiqueta}`);
        assert.ok(grupo.valores.every((valor) => typeof valor === 'number'), `${metrica.ruta} en ${grupo.etiqueta}`);
      }
    }
  });

  it('cada metrica de la carrera existe en las tres corridas de cada escenario', async () => {
    const conjuntos = await cargar(ARCHIVOS_CARRERA);
    for (const metrica of METRICAS_CARRERA) {
      for (const grupo of armarGrupos(conjuntos, metrica.ruta)) {
        assert.equal(grupo.valores.length, 3, `${metrica.ruta} en ${grupo.etiqueta}`);
        assert.ok(grupo.valores.every((valor) => typeof valor === 'number'), `${metrica.ruta} en ${grupo.etiqueta}`);
      }
    }
  });
});
