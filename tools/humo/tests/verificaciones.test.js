import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crearVerificaciones, ejecutarVerificaciones, resumir } from '../src/verificaciones.js';

const ENCABEZADOS_SEGUROS = new Headers({ 'x-content-type-options': 'nosniff' });

function respuestaDe(estado, texto = '', encabezados = ENCABEZADOS_SEGUROS) {
  return { estado, texto, encabezados };
}

// Un despliegue sano: cada ruta responde lo que debe.
function pedirDeUnDespliegueSano(sobrescribir = {}) {
  const rutas = {
    '/': respuestaDe(200, '<div id="app"></div>'),
    '/config-entorno.js': respuestaDe(200, 'window.__RUMBO__ = { modoDemo: false, urlGrafana: "" };'),
    '/api/identity/auth/login': respuestaDe(200, JSON.stringify({ token: 'abc' })),
    '/api/trips/zonas': respuestaDe(200, JSON.stringify({ items: [{ id: 'z1' }] })),
    '/api/identity/metricas': respuestaDe(404),
    '/api/trips/metricas': respuestaDe(404),
    '/api/trips/interno/candidatos': respuestaDe(404),
    '/api/location/interno/candidatos': respuestaDe(404),
    ...sobrescribir,
  };
  return async (ruta) => rutas[ruta] ?? respuestaDe(200, 'ok');
}

const correr = (opciones, pedir) => ejecutarVerificaciones(crearVerificaciones(opciones), pedir);
const fallaron = (resultados) => resultados.filter((resultado) => !resultado.ok).map((resultado) => resultado.nombre);

describe('humo', () => {
  it('un despliegue sano pasa todas las comprobaciones', async () => {
    const resultados = await correr({ usuario: 'a@rumbo.test', clave: 'x', sinDemo: true }, pedirDeUnDespliegueSano());
    assert.deepEqual(fallaron(resultados), []);
    assert.equal(resumir(resultados).final, 'Todo responde.');
  });

  it('sin usuario no prueba el login', async () => {
    const resultados = await correr({}, pedirDeUnDespliegueSano());
    assert.ok(!resultados.some((resultado) => resultado.nombre.includes('Login')));
  });

  it('detecta un servicio que no está listo', async () => {
    const resultados = await correr({}, pedirDeUnDespliegueSano({ '/api/trips/ready': respuestaDe(503) }));
    assert.deepEqual(fallaron(resultados), ['trips /ready']);
  });

  it('detecta que el proxy publica /metricas o /interno', async () => {
    const resultados = await correr({}, pedirDeUnDespliegueSano({ '/api/trips/interno/candidatos': respuestaDe(401) }));
    assert.deepEqual(fallaron(resultados), ['El proxy no publica /api/trips/interno/candidatos']);
  });

  it('detecta que las demos están encendidas donde no deberían', async () => {
    const pedir = pedirDeUnDespliegueSano({ '/config-entorno.js': respuestaDe(200, 'window.__RUMBO__ = { modoDemo: true };') });
    assert.deepEqual(fallaron(await correr({ sinDemo: true }, pedir)), ['Configuración del front']);
    assert.deepEqual(fallaron(await correr({ sinDemo: false }, pedir)), []);
  });

  it('detecta que el front no es la app', async () => {
    const resultados = await correr({}, pedirDeUnDespliegueSano({ '/': respuestaDe(200, '<h1>nginx</h1>') }));
    assert.deepEqual(fallaron(resultados), ['El front carga']);
  });

  it('detecta una API que revela Express o no manda las cabeceras de seguridad', async () => {
    const revela = new Headers({ 'x-content-type-options': 'nosniff', 'x-powered-by': 'Express' });
    const reveladora = pedirDeUnDespliegueSano({ '/api/identity/health': respuestaDe(200, 'ok', revela) });
    const sinCabeceras = pedirDeUnDespliegueSano({ '/api/identity/health': respuestaDe(200, 'ok', new Headers()) });
    assert.deepEqual(fallaron(await correr({}, reveladora)), ['Cabeceras de seguridad de la API']);
    assert.deepEqual(fallaron(await correr({}, sinCabeceras)), ['Cabeceras de seguridad de la API']);
  });

  it('detecta un login que falla y una zona que trips no acepta con el token de identity', async () => {
    const credenciales = { usuario: 'a@rumbo.test', clave: 'x' };
    const sinLogin = await correr(credenciales, pedirDeUnDespliegueSano({ '/api/identity/auth/login': respuestaDe(401) }));
    assert.deepEqual(fallaron(sinLogin), ['Login y consulta entre servicios']);
    const sinAcuerdo = await correr(credenciales, pedirDeUnDespliegueSano({ '/api/trips/zonas': respuestaDe(401) }));
    assert.match(sinAcuerdo.find((resultado) => !resultado.ok).detalle, /token de identity/);
  });

  it('un servidor que no responde se informa como falla y no corta la ejecución', async () => {
    const resultados = await correr({}, async () => { throw new Error('connect ECONNREFUSED'); });
    assert.ok(resultados.every((resultado) => !resultado.ok));
    assert.match(resultados[0].detalle, /ECONNREFUSED/);
  });
});

describe('resumir', () => {
  it('cuenta las fallas y arma una línea por comprobación', () => {
    const resumen = resumir([{ nombre: 'a', ok: true, detalle: 'bien' }, { nombre: 'b', ok: false, detalle: 'mal' }]);
    assert.equal(resumen.fallas, 1);
    assert.deepEqual(resumen.lineas, ['[ok]    a: bien', '[falla] b: mal']);
    assert.equal(resumen.final, '1 comprobación(es) fallaron.');
  });
});
