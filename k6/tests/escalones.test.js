import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { escalonEnCurso, escenarioDeTasa, umbralesDeTasa } from '../lib/escalones.js';

const ESCALONES = [
  { tasa: 25, duracionS: 40 },
  { tasa: 50, duracionS: 40 },
  { tasa: 100, duracionS: 30 },
];
const VUS = { iniciales: 10, maximos: 100 };

describe('escenarioDeTasa', () => {
  it('con ramping-arrival-rate arma una subida corta y una meseta por escalón, que suman la duración pedida', () => {
    const escenario = escenarioDeTasa({ ejecutor: 'ramping-arrival-rate', escalones: ESCALONES, vus: VUS }, 'estimar');
    assert.equal(escenario.executor, 'ramping-arrival-rate');
    assert.equal(escenario.startRate, 25);
    assert.equal(escenario.exec, 'estimar');
    assert.equal(escenario.preAllocatedVUs, 10);
    assert.equal(escenario.maxVUs, 100);
    assert.deepEqual(escenario.stages.map((etapa) => etapa.target), [25, 25, 50, 50, 100, 100]);
    const segundos = escenario.stages.reduce((total, etapa) => total + Number.parseInt(etapa.duration, 10), 0);
    assert.equal(segundos, 110);
  });

  it('con constant-arrival-rate usa la tasa y la duración del único escalón', () => {
    const escenario = escenarioDeTasa({ ejecutor: 'constant-arrival-rate', escalones: [{ tasa: 50, duracionS: 120 }], vus: VUS }, 'estimar');
    assert.equal(escenario.executor, 'constant-arrival-rate');
    assert.equal(escenario.rate, 50);
    assert.equal(escenario.duration, '120s');
    assert.equal(escenario.timeUnit, '1s');
  });
});

describe('escalonEnCurso', () => {
  it('devuelve la etiqueta del escalón según el tiempo transcurrido desde el inicio del escenario', () => {
    assert.equal(escalonEnCurso(ESCALONES, 0).etiqueta, '25');
    assert.equal(escalonEnCurso(ESCALONES, 39_999).etiqueta, '25');
    assert.equal(escalonEnCurso(ESCALONES, 40_000).etiqueta, '50');
    assert.equal(escalonEnCurso(ESCALONES, 85_000).etiqueta, '100');
  });

  it('informa cuántos segundos avanzó dentro del escalón', () => {
    assert.equal(escalonEnCurso(ESCALONES, 10_000).avanceS, 10);
    assert.equal(escalonEnCurso(ESCALONES, 55_000).avanceS, 15);
  });

  it('pasado el final queda en el último escalón', () => {
    const { etiqueta, avanceS } = escalonEnCurso(ESCALONES, 200_000);
    assert.equal(etiqueta, '100');
    assert.ok(avanceS >= 30);
  });
});

describe('umbralesDeTasa', () => {
  const LIMITES = { p95Ms: 1000, erroresMax: 0.05 };

  it('define por escalón el p95 y los errores, y deja listas las métricas de la tabla', () => {
    const umbrales = umbralesDeTasa(ESCALONES, LIMITES, false);
    assert.deepEqual(umbrales['http_req_duration{escalon:50}'], [{ threshold: 'p(95)<1000' }]);
    assert.deepEqual(umbrales['errores{escalon:50}'], [{ threshold: 'rate<0.05' }]);
    for (const metrica of ['http_reqs', 'limitadas', 'avance_escalon']) {
      assert.ok(umbrales[`${metrica}{escalon:100}`], `falta ${metrica}`);
    }
  });

  it('con abortar corta la prueba cuando un escalón supera el umbral, esperando antes de evaluar', () => {
    const umbrales = umbralesDeTasa(ESCALONES, LIMITES, true);
    assert.deepEqual(umbrales['http_req_duration{escalon:25}'], [{ threshold: 'p(95)<1000', abortOnFail: true, delayAbortEval: '10s' }]);
    assert.deepEqual(umbrales['errores{escalon:25}'], [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '10s' }]);
    assert.equal(umbrales.dropped_iterations[0].abortOnFail, true);
  });

  it('sin abortar no limita las iteraciones descartadas', () => {
    assert.equal(umbralesDeTasa(ESCALONES, LIMITES, false).dropped_iterations, undefined);
  });
});
