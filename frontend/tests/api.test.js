import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { ErrorApi, mensajeAmable, mensajeDeError, nuevaClave, pedir, pedirDetallado, registrarAlVencerLaSesion } from '../src/lib/api.js';

const fetchOriginal = globalThis.fetch;

function responder(estado, cuerpo, encabezados = {}) {
  let recibido = null;
  globalThis.fetch = async (url, opciones) => {
    recibido = { url, opciones };
    return new Response(cuerpo === null ? null : JSON.stringify(cuerpo), { status: estado, headers: encabezados });
  };
  return () => recibido;
}

afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

describe('nuevaClave', () => {
  it('es un uuid v4 distinto cada vez, válido como Idempotency-Key', () => {
    const clave = nuevaClave();
    assert.match(clave, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.notEqual(clave, nuevaClave());
  });
});

describe('pedir', () => {
  it('manda token, clave de idempotencia y cuerpo JSON', async () => {
    const recibido = responder(201, { id: 'v1' });
    const datos = await pedir('trips', 'POST', '/viajes', { token: 'abc', clave: 'clave-12345', cuerpo: { a: 1 } });
    assert.deepEqual(datos, { id: 'v1' });
    const { url, opciones } = recibido();
    assert.match(url, /:3002\/viajes$/);
    assert.equal(opciones.headers.Authorization, 'Bearer abc');
    assert.equal(opciones.headers['Idempotency-Key'], 'clave-12345');
    assert.equal(opciones.headers['Content-Type'], 'application/json');
    assert.equal(opciones.body, '{"a":1}');
  });

  it('sin cuerpo no manda Content-Type', async () => {
    const recibido = responder(200, { items: [] });
    await pedir('trips', 'GET', '/viajes', { token: 'abc' });
    assert.equal(recibido().opciones.headers['Content-Type'], undefined);
    assert.equal(recibido().opciones.body, undefined);
  });

  it('una respuesta 204 sin cuerpo devuelve null', async () => {
    responder(204, null);
    assert.equal(await pedir('trips', 'PUT', '/x'), null);
  });

  it('traduce el error de la API a ErrorApi con código, correlación y Retry-After', async () => {
    responder(429, { error: { codigo: 'LIMITE_EXCEDIDO', mensaje: 'Demasiados pedidos', idCorrelacion: 'c-1' } }, { 'Retry-After': '30' });
    await assert.rejects(pedir('identity', 'POST', '/auth/login'), (error) => {
      assert.ok(error instanceof ErrorApi);
      assert.equal(error.estado, 429);
      assert.equal(error.codigo, 'LIMITE_EXCEDIDO');
      assert.equal(error.idCorrelacion, 'c-1');
      assert.equal(error.retryAfter, '30');
      return true;
    });
  });

  it('si no hay conexión lanza SIN_CONEXION', async () => {
    globalThis.fetch = async () => { throw new TypeError('fallo de red'); };
    await assert.rejects(pedir('trips', 'GET', '/viajes'), { codigo: 'SIN_CONEXION', estado: 0 });
  });
});

describe('mensajeDeError', () => {
  it('arma un texto con código, estado, detalles y espera', () => {
    const error = new ErrorApi({ estado: 429, codigo: 'LIMITE_EXCEDIDO', mensaje: 'Demasiados', detalles: [{ campo: 'email', mensaje: 'inválido' }], retryAfter: '5' });
    assert.equal(mensajeDeError(error), 'LIMITE_EXCEDIDO (429): Demasiados [email: inválido] Reintentá en 5 s.');
  });

  it('un error que no es de la API usa su mensaje', () => {
    assert.equal(mensajeDeError(new Error('falló')), 'falló');
  });
});

describe('sesión vencida', () => {
  afterEach(() => registrarAlVencerLaSesion(() => undefined));

  it('un 401 en un pedido con token es una sesión vencida: avisa al manejador y no habla de la contraseña', async () => {
    let avisos = 0;
    registrarAlVencerLaSesion(() => { avisos += 1; });
    responder(401, { error: { codigo: 'NO_AUTENTICADO', mensaje: 'Token vencido' } });

    const error = await pedir('trips', 'GET', '/viajes', { token: 'vencido' }).catch((falla) => falla);

    assert.equal(error.codigo, 'SESION_VENCIDA');
    assert.equal(avisos, 1);
    assert.equal(mensajeAmable(error), 'Tu sesión venció. Entrá de nuevo.');
  });

  it('un 401 sin token (el login con una contraseña incorrecta) no cierra la sesión y conserva su código', async () => {
    let avisos = 0;
    registrarAlVencerLaSesion(() => { avisos += 1; });
    responder(401, { error: { codigo: 'NO_AUTENTICADO', mensaje: 'Credenciales inválidas' } });

    const error = await pedir('identity', 'POST', '/auth/login', { cuerpo: { email: 'a@b.test', password: 'x' } }).catch((falla) => falla);

    assert.equal(error.codigo, 'NO_AUTENTICADO');
    assert.equal(avisos, 0);
    assert.equal(mensajeAmable(error), 'El correo o la contraseña no son correctos.');
  });

  it('un 403 con token no se toma por sesión vencida', async () => {
    let avisos = 0;
    registrarAlVencerLaSesion(() => { avisos += 1; });
    responder(403, { error: { codigo: 'PROHIBIDO', mensaje: 'Rol no permitido' } });

    const error = await pedir('trips', 'GET', '/operador/viajes', { token: 'valido' }).catch((falla) => falla);

    assert.equal(error.codigo, 'PROHIBIDO');
    assert.equal(avisos, 0);
  });
});

describe('mensajeAmable', () => {
  it('traduce los códigos que el usuario puede provocar a una frase clara', () => {
    const codigos = ['FUERA_DE_ZONA', 'VIAJE_EXCEDE_MAXIMO', 'ORIGEN_IGUAL_DESTINO', 'LIMITE_EXCEDIDO', 'SIN_CONEXION', 'NO_AUTENTICADO'];
    for (const codigo of codigos) {
      const texto = mensajeAmable(new ErrorApi({ estado: 422, codigo, mensaje: 'texto técnico' }));
      assert.doesNotMatch(texto, /[A-Z]{4,}_[A-Z]/, codigo);
      assert.doesNotMatch(texto, /\(\d{3}\)/, codigo);
    }
  });

  it('un error 4xx sin traducción muestra el texto de la API y no el código', () => {
    const error = new ErrorApi({ estado: 422, codigo: 'PROGRAMACION_INVALIDA', mensaje: 'La hora tiene que ser dentro de una hora o más' });
    assert.equal(mensajeAmable(error), 'La hora tiene que ser dentro de una hora o más.');
  });

  it('un error 4xx con detalles los agrega y con espera la indica', () => {
    const error = new ErrorApi({ estado: 400, codigo: 'VALIDACION_FALLIDA', mensaje: 'Datos inválidos', detalles: [{ campo: 'nombre', mensaje: 'es obligatorio' }], retryAfter: '3' });
    assert.equal(mensajeAmable(error), 'Datos inválidos: es obligatorio. Reintentá en 3 s.');
  });

  it('un error 5xx no filtra detalles internos y deja una referencia para buscar en el log', () => {
    const error = new ErrorApi({ estado: 500, codigo: 'ERROR_INTERNO', mensaje: 'falló la base', idCorrelacion: 'abcdef12-3456' });
    const texto = mensajeAmable(error);
    assert.doesNotMatch(texto, /base|ERROR_INTERNO/);
    assert.match(texto, /referencia abcdef12/);
  });

  it('un error que no es de la API usa su mensaje', () => {
    assert.equal(mensajeAmable(new Error('falló')), 'falló');
  });
});

describe('pedirDetallado', () => {
  it('devuelve el estado y el cuerpo de un error sin lanzar', async () => {
    responder(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'no existe', idCorrelacion: 'c-9' } });
    const resultado = await pedirDetallado('trips', 'GET', '/viajes/x');
    assert.equal(resultado.estado, 404);
    assert.equal(resultado.datos.error.codigo, 'NO_ENCONTRADO');
    assert.equal(resultado.idCorrelacion, 'c-9');
    assert.ok(resultado.ms >= 0);
  });

  it('un éxito devuelve el estado real, como 201', async () => {
    responder(201, { id: 'v1' });
    assert.equal((await pedirDetallado('trips', 'POST', '/viajes')).estado, 201);
  });

  it('sin conexión devuelve estado 0 en lugar de lanzar', async () => {
    globalThis.fetch = async () => { throw new TypeError('fallo de red'); };
    assert.equal((await pedirDetallado('trips', 'GET', '/viajes')).estado, 0);
  });
});
