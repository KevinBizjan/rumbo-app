import assert from 'node:assert/strict';
import { register } from 'node:module';
import { describe, it, mock } from 'node:test';
import { crearServidorFalso, instalarK6Falso } from './apoyo/k6-falso.js';

register('./apoyo/cargador.js', import.meta.url);
const k6 = instalarK6Falso();

globalThis.__ENV = { PERFIL: 'demo', DESTINO: 'desarrollo' };
const aceptaciones = await import('../escenarios/aceptaciones.js');
const estimaciones = await import('../escenarios/estimaciones.js');
const ubicaciones = await import('../escenarios/ubicaciones.js');
globalThis.__ENV = { PERFIL: 'estres', DESTINO: 'produccion' };
const estimacionesDeEstres = await import('../escenarios/estimaciones.js?estres');
const ubicacionesDeEstres = await import('../escenarios/ubicaciones.js?estres');

function iterar(servidor, funcion, datos, veces) {
  k6.servidor = servidor;
  for (let iteracion = 0; iteracion < veces; iteracion++) {
    k6.exec.scenario.iterationInTest = iteracion;
    funcion(datos);
  }
}

const agregados = (nombre) => k6.metricas[nombre].agregados;
const aceptadas = (servidor) => servidor.llamadas.filter(({ ruta }) => ruta.endsWith('/aceptar'));

describe('aceptaciones', () => {
  it('corre en una sola VU y corta la prueba apenas una carrera deja de tener un solo ganador', () => {
    const { scenarios, thresholds } = aceptaciones.options;
    assert.equal(scenarios.aceptaciones.executor, 'per-vu-iterations');
    assert.equal(scenarios.aceptaciones.vus, 1);
    assert.equal(scenarios.aceptaciones.iterations, 10);
    assert.deepEqual(thresholds.carrera_valida, [{ threshold: 'rate==1', abortOnFail: true }]);
  });

  it('el setup inicia sesión de los diez choferes que compiten y de los pasajeros', () => {
    k6.servidor = crearServidorFalso();
    const { choferes, pasajeros } = aceptaciones.setup();
    assert.equal(choferes.length, 10);
    assert.equal(pasajeros.length, 20);
    assert.match(choferes[0].id, /^00000000-0000-4000-8c03-/);
  });

  it('con un solo ganador y nueve que reciben 409 la carrera es válida, el viaje queda asignado al ganador y se cancela', () => {
    k6.reiniciar();
    const servidor = crearServidorFalso();
    k6.servidor = servidor;
    const datos = aceptaciones.setup();
    iterar(servidor, aceptaciones.competir, datos, 3);
    assert.deepEqual(agregados('carrera_valida').map(({ valor }) => valor), [true, true, true]);
    assert.equal(agregados('carrera_duracion').length, 3);
    assert.deepEqual([...servidor.viajes.values()].map(({ estado }) => estado), ['cancelado_pasajero', 'cancelado_pasajero', 'cancelado_pasajero']);
    assert.equal(aceptadas(servidor).length, 30);
  });

  it('renueva las ubicaciones de los diez choferes una vez, no en cada carrera', () => {
    const servidor = crearServidorFalso();
    k6.servidor = servidor;
    const datos = aceptaciones.setup();
    iterar(servidor, aceptaciones.competir, datos, 4);
    assert.ok(servidor.llamadas.filter(({ ruta }) => ruta === '/ubicaciones').length <= 10);
  });

  it('si dos choferes ganan el mismo viaje la carrera es inválida y lo informa', () => {
    const informe = mock.method(console, 'error', () => {});
    k6.reiniciar();
    const servidor = crearServidorFalso({ dobleGanador: true });
    iterar(servidor, aceptaciones.competir, (k6.servidor = servidor, aceptaciones.setup()), 1);
    assert.deepEqual(agregados('carrera_valida').map(({ valor }) => valor), [false]);
    assert.match(informe.mock.calls[0].arguments[0], /ganadoras 2/);
    informe.mock.restore();
  });

  it('si el viaje no llega a tener ofertas no acepta nada y la carrera no vale', () => {
    const informe = mock.method(console, 'error', () => {});
    k6.reiniciar();
    const servidor = crearServidorFalso({ estadoAlSolicitar: 'sin_choferes_disponibles' });
    iterar(servidor, aceptaciones.competir, (k6.servidor = servidor, aceptaciones.setup()), 1);
    assert.deepEqual(agregados('carrera_valida').map(({ valor }) => valor), [false]);
    assert.equal(aceptadas(servidor).length, 0);
    informe.mock.restore();
  });

  it('cada aceptación sale con su propia clave de idempotencia y el token de un chofer distinto', () => {
    const servidor = crearServidorFalso();
    iterar(servidor, aceptaciones.competir, (k6.servidor = servidor, aceptaciones.setup()), 1);
    const cabeceras = aceptadas(servidor).map((llamada) => llamada.cabeceras);
    assert.equal(new Set(cabeceras.map((c) => c['Idempotency-Key'])).size, 10);
    assert.equal(new Set(cabeceras.map((c) => c.Authorization)).size, 10);
  });
});

describe('estimaciones y ubicaciones', () => {
  it('el perfil estres usa ramping-arrival-rate y corta la prueba cuando un escalón se degrada', () => {
    for (const { options } of [estimacionesDeEstres, ubicacionesDeEstres]) {
      const [escenario] = Object.values(options.scenarios);
      assert.equal(escenario.executor, 'ramping-arrival-rate');
      assert.equal(options.thresholds['http_req_duration{escalon:400}'][0].abortOnFail, true);
      assert.equal(options.thresholds['errores{escalon:25}'][0].delayAbortEval, '10s');
    }
  });

  it('el perfil demo no corta la prueba', () => {
    assert.equal(estimaciones.options.thresholds['http_req_duration{escalon:5}'][0].abortOnFail, undefined);
    assert.equal(ubicaciones.options.scenarios.ubicaciones.executor, 'constant-arrival-rate');
  });

  it('el setup deja un token por usuario preparado y cada pedido sale con un usuario distinto', () => {
    const servidor = crearServidorFalso();
    k6.servidor = servidor;
    const tokens = estimaciones.setup();
    assert.equal(tokens.length, 10);
    iterar(servidor, estimaciones.estimar, tokens, 4);
    const usadas = servidor.llamadas.filter(({ ruta }) => ruta === '/viajes/estimacion').map(({ cabeceras }) => cabeceras.Authorization);
    assert.equal(new Set(usadas).size, 4);
  });

  it('un 429 se cuenta aparte y no es un error; un 500 sí lo es', () => {
    k6.reiniciar();
    iterar(crearServidorFalso({ estadoDeEstimacion: 429 }), estimaciones.estimar, ['t:carga-pasajero-0001@rumbo.test'], 2);
    assert.equal(agregados('limitadas').length, 2);
    assert.deepEqual(agregados('errores').map(({ valor }) => valor), [false, false]);
    k6.reiniciar();
    iterar(crearServidorFalso({ estadoDeEstimacion: 500 }), estimaciones.estimar, ['t:carga-pasajero-0001@rumbo.test'], 1);
    assert.deepEqual(agregados('errores').map(({ valor }) => valor), [true]);
    assert.equal(agregados('limitadas').length, 0);
  });

  it('las métricas llevan la etiqueta del escalón en curso', () => {
    k6.reiniciar();
    k6.exec.scenario.startTime = Date.now();
    iterar(crearServidorFalso(), ubicaciones.informarUbicacion, ['t:carga-chofer-0001@rumbo.test'], 1);
    assert.deepEqual(agregados('errores')[0].etiquetas, { escalon: '5' });
  });

  it('el setup falla diciendo qué hacer cuando el login responde 429', () => {
    k6.servidor = crearServidorFalso({ estadoDeLogin: 429 });
    assert.throws(() => ubicaciones.setup(), /LOGIN_LIMITE/);
  });
});
