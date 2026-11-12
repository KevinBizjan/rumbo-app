const RAMPA_S = 2;
const ESPERA_PARA_CORTAR = '10s';

export function escenarioDeTasa({ ejecutor, escalones, vus }, funcion) {
  const base = { exec: funcion, executor: ejecutor, timeUnit: '1s', preAllocatedVUs: vus.iniciales, maxVUs: vus.maximos };
  if (ejecutor === 'ramping-arrival-rate') return { ...base, startRate: escalones[0].tasa, stages: etapasDe(escalones) };
  const [{ tasa, duracionS }] = escalones;
  return { ...base, rate: tasa, duration: `${duracionS}s` };
}

function etapasDe(escalones) {
  return escalones.flatMap(({ tasa, duracionS }) => [
    { target: tasa, duration: `${RAMPA_S}s` },
    { target: tasa, duration: `${duracionS - RAMPA_S}s` },
  ]);
}

export function escalonEnCurso(escalones, transcurridoMs) {
  const transcurridoS = transcurridoMs / 1000;
  let inicioS = 0;
  for (const { tasa, duracionS } of escalones) {
    if (transcurridoS < inicioS + duracionS) return { etiqueta: String(tasa), avanceS: transcurridoS - inicioS };
    inicioS += duracionS;
  }
  const ultimo = escalones.at(-1);
  return { etiqueta: String(ultimo.tasa), avanceS: transcurridoS - (inicioS - ultimo.duracionS) };
}

// Las métricas sin límite real (http_reqs, limitadas, avance_escalon) solo existen en el resumen si algún umbral las nombra.
export function umbralesDeTasa(escalones, { p95Ms, erroresMax }, abortar) {
  const cortar = abortar ? { abortOnFail: true, delayAbortEval: ESPERA_PARA_CORTAR } : {};
  const umbrales = {};
  for (const { tasa } of escalones) {
    const escalon = `{escalon:${tasa}}`;
    umbrales[`http_req_duration${escalon}`] = [{ threshold: `p(95)<${p95Ms}`, ...cortar }];
    umbrales[`errores${escalon}`] = [{ threshold: `rate<${erroresMax}`, ...cortar }];
    umbrales[`http_reqs${escalon}`] = ['count>=0'];
    umbrales[`limitadas${escalon}`] = ['count>=0'];
    umbrales[`avance_escalon${escalon}`] = ['max>=0'];
  }
  if (abortar) umbrales.dropped_iterations = [{ threshold: 'count<100', ...cortar }];
  return umbrales;
}
