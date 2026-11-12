import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { armarResumen, filasPorEscalon, lineasDeCarrera, tablaMarkdown, umbralesFallidos } from '../lib/resumen.js';

const ESCALONES = [
  { tasa: 25, duracionS: 40 },
  { tasa: 50, duracionS: 40 },
  { tasa: 100, duracionS: 40 },
];

function metricasDeEscalon(tasa, { pedidos, avance, p95, errores, limitadas }) {
  const etiqueta = `{escalon:${tasa}}`;
  return {
    [`http_reqs${etiqueta}`]: { type: 'counter', values: { count: pedidos } },
    [`avance_escalon${etiqueta}`]: { type: 'trend', values: { max: avance } },
    [`http_req_duration${etiqueta}`]: { type: 'trend', values: { 'p(95)': p95 } },
    [`errores${etiqueta}`]: { type: 'rate', values: { rate: errores } },
    [`limitadas${etiqueta}`]: { type: 'counter', values: { count: limitadas } },
  };
}

const METRICAS = {
  ...metricasDeEscalon(25, { pedidos: 1000, avance: 40, p95: 12.345, errores: 0, limitadas: 0 }),
  ...metricasDeEscalon(50, { pedidos: 1900, avance: 40, p95: 80.2, errores: 0.0125, limitadas: 3 }),
};

describe('filasPorEscalon', () => {
  it('arma una fila por escalón alcanzado con pedidos por segundo logrados, p95, porcentaje de errores y 429', () => {
    const filas = filasPorEscalon(METRICAS, ESCALONES);
    assert.equal(filas.length, 2);
    assert.deepEqual(filas[0], { objetivo: 25, logrado: 25, p95Ms: 12.345, erroresPct: 0, limitadas: 0 });
    assert.equal(filas[1].logrado, 47.5);
    assert.equal(filas[1].erroresPct, 1.25);
    assert.equal(filas[1].limitadas, 3);
  });

  it('omite los escalones que la prueba no llegó a correr porque se cortó antes', () => {
    assert.deepEqual(filasPorEscalon(METRICAS, ESCALONES).map((fila) => fila.objetivo), [25, 50]);
  });

  it('con un escalón cortado a mitad calcula el promedio sobre lo que avanzó y no sobre toda la duración', () => {
    const cortado = metricasDeEscalon(100, { pedidos: 500, avance: 5, p95: 2300, errores: 0.4, limitadas: 0 });
    assert.equal(filasPorEscalon(cortado, ESCALONES)[0].logrado, 100);
  });

  it('lee también el formato nuevo del resumen, con las estadísticas directo en la métrica', () => {
    const nuevo = { 'http_reqs{escalon:25}': { count: 200 }, 'avance_escalon{escalon:25}': { max: 40 }, 'http_req_duration{escalon:25}': { 'p(95)': 9 } };
    const [fila] = filasPorEscalon(nuevo, ESCALONES);
    assert.equal(fila.logrado, 5);
    assert.equal(fila.p95Ms, 9);
    assert.equal(fila.erroresPct, 0);
  });
});

describe('tablaMarkdown', () => {
  it('escribe la tabla con las columnas de la defensa y redondea', () => {
    const tabla = tablaMarkdown(filasPorEscalon(METRICAS, ESCALONES));
    const lineas = tabla.split('\n');
    assert.equal(lineas[0], '| Escalón (pedidos/s objetivo) | Pedidos/s logrados | p95 (ms) | Errores (%) | 429 |');
    assert.equal(lineas[2], '| 25 | 25.0 | 12 | 0.00 | 0 |');
    assert.equal(lineas[3], '| 50 | 47.5 | 80 | 1.25 | 3 |');
  });
});

describe('armarResumen', () => {
  const DATOS = { metrics: METRICAS };
  const OPCIONES = { escenario: 'estimaciones', perfil: 'estres', destino: 'produccion', escalones: ESCALONES };

  it('escribe en k6/resultados la tabla en Markdown y los datos completos, además de la consola', () => {
    const salida = armarResumen(DATOS, OPCIONES);
    assert.deepEqual(Object.keys(salida).sort(), ['k6/resultados/estimaciones-estres-produccion.json', 'k6/resultados/estimaciones-estres-produccion.md', 'stdout']);
    assert.ok(salida['k6/resultados/estimaciones-estres-produccion.md'].startsWith('# estimaciones - perfil estres - destino produccion'));
    assert.ok(salida['k6/resultados/estimaciones-estres-produccion.md'].includes('| 50 | 47.5 | 80 | 1.25 | 3 |'));
    assert.deepEqual(JSON.parse(salida['k6/resultados/estimaciones-estres-produccion.json']), DATOS);
  });

  it('no escribe los datos del setup, que son los tokens de los usuarios de prueba', () => {
    const salida = armarResumen({ ...DATOS, setup_data: ['token-secreto'] }, OPCIONES);
    assert.ok(!salida['k6/resultados/estimaciones-estres-produccion.json'].includes('token-secreto'));
  });

  it('informa los umbrales que fallaron y, si no hay, que se cumplieron todos', () => {
    assert.ok(armarResumen(DATOS, OPCIONES).stdout.includes('Todos los umbrales se cumplieron.'));
    const fallida = { metrics: { ...METRICAS, 'errores{escalon:50}': { thresholds: { 'rate<0.05': { ok: false } } } } };
    assert.ok(armarResumen(fallida, OPCIONES).stdout.includes('- errores{escalon:50}: rate<0.05'));
  });

  it('sin escalones no escribe tabla y muestra las líneas de la carrera', () => {
    const metricas = { carrera_valida: { values: { passes: 9, fails: 1 } }, carrera_duracion: { values: { 'p(95)': 41.6 } } };
    const { stdout } = armarResumen({ metrics: metricas }, { escenario: 'aceptaciones', perfil: 'demo', destino: 'desarrollo', extra: lineasDeCarrera(metricas) });
    assert.ok(!stdout.includes('| ---'));
    assert.ok(stdout.includes('Carreras: 10, con un solo ganador y el viaje asignado a él: 9'));
    assert.ok(stdout.includes('(p95): 42 ms'));
  });
});

describe('umbralesFallidos', () => {
  it('lista los umbrales que no se cumplieron con el formato de objeto', () => {
    const metricas = {
      http_req_duration: { thresholds: { 'p(95)<500': { ok: true } } },
      'errores{escalon:50}': { thresholds: { 'rate<0.05': { ok: false } } },
    };
    assert.deepEqual(umbralesFallidos(metricas), ['errores{escalon:50}: rate<0.05']);
  });

  it('lista los fallidos también cuando los umbrales vienen como arreglo', () => {
    const metricas = { carrera_valida: { thresholds: [{ source: 'rate==1', ok: false }, { source: 'rate>0', ok: true }] } };
    assert.deepEqual(umbralesFallidos(metricas), ['carrera_valida: rate==1']);
  });

  it('sin umbrales fallidos devuelve una lista vacía', () => {
    assert.deepEqual(umbralesFallidos({ http_reqs: { values: { count: 1 } } }), []);
  });
});
