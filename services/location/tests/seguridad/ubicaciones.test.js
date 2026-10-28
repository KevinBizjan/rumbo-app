import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, test } from 'node:test';
import {
  AHORA, CENTRO, claveInterna, crearCliente, firmarToken, levantarLocation, MODOS, tokenDe, USUARIOS,
} from '../ayudas.js';

for (const modo of MODOS) {
  describe(`modo ${modo}`, () => {
    const { choferA, choferB, pasajero, operador, admin } = USUARIOS;
    const PUNTO = { lat: -27.45, lng: -58.98 };
    const INTERVALO = `desde=${AHORA.toISOString()}&hasta=${new Date(AHORA.getTime() + 60_000).toISOString()}`;
    let location;
    let cliente;

    beforeEach(async () => {
      location = await levantarLocation({ variables: { UBICACIONES_MODO: modo } });
      await location.vaciar();
      cliente = crearCliente(location.url);
    });

    afterEach(() => location.cerrar());

    async function contar(tabla) {
      await location.sincronizar();
      const { rows: [{ cantidad }] } = await location.base.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
      return cantidad;
    }

    function choferNuevo() {
      return { id: randomUUID(), rol: 'chofer' };
    }

    function rutasInternas() {
      return [
        `/interno/candidatos?lat=${PUNTO.lat}&lng=${PUNTO.lng}&radioM=1000&limite=5`,
        `/interno/choferes/${choferA.id}/posicion`,
        `/interno/recorrido?choferId=${choferA.id}&${INTERVALO}`,
        '/interno/otra-ruta',
      ];
    }

    test('sin token o con un token mal formado responde 401 y no registra nada', async () => {
      for (const token of [undefined, 'basura', '']) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', {
          cuerpo: PUNTO,
          encabezados: token === undefined ? {} : { Authorization: `Bearer ${token}` },
        });
        assert.equal(respuesta.estado, 401, JSON.stringify(token));
        assert.equal(respuesta.cuerpo.error.codigo, 'NO_AUTENTICADO');
      }
      assert.equal(await contar('ultima_ubicacion'), 0);
    });

    test('un token alg none, vencido o firmado con otra clave se rechaza con 401', async () => {
      const codificar = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url');
      const exp = Math.floor(Date.now() / 1000) + 300;
      const tokens = {
        'alg none': `${codificar({ alg: 'none', typ: 'JWT' })}.${codificar({ sub: choferA.id, rol: 'chofer', exp })}.`,
        vencido: firmarToken(choferA, { expiraEnS: -60 }),
        'otra clave': firmarToken(choferA, { secreto: randomBytes(32).toString('hex') }),
        'rol inexistente': firmarToken({ id: choferA.id, rol: 'superusuario' }),
        'sub que no es uuid': firmarToken({ id: 'no-soy-un-uuid', rol: 'chofer' }),
      };

      for (const [caso, token] of Object.entries(tokens)) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', { token, cuerpo: PUNTO });
        assert.equal(respuesta.estado, 401, caso);
      }
      assert.equal(await contar('ultima_ubicacion'), 0);
    });

    test('un pasajero, un operador o un administrador no pueden publicar ubicaciones', async () => {
      for (const usuario of [pasajero, operador, admin]) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(usuario), cuerpo: PUNTO });
        assert.equal(respuesta.estado, 403, usuario.rol);
        assert.equal(respuesta.cuerpo.error.codigo, 'PROHIBIDO');
      }
      assert.equal(await contar('ultima_ubicacion'), 0);
      assert.equal(await contar('historial_ubicaciones'), 0);
    });

    test('el chofer sale siempre del token: un choferId en el cuerpo se rechaza y nada se registra a nombre de otro', async () => {
      const intento = await cliente.pedir('POST', '/ubicaciones', {
        token: tokenDe(choferA),
        cuerpo: { ...PUNTO, choferId: choferB.id },
      });
      const normal = await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferA), cuerpo: PUNTO });

      assert.equal(intento.estado, 400);
      assert.equal(intento.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
      assert.ok(intento.cuerpo.error.detalles.some((detalle) => detalle.campo === 'body.choferId'));
      assert.equal(normal.estado, 202);
      await location.sincronizar();
      const { rows } = await location.base.query('SELECT chofer_id FROM ultima_ubicacion');
      assert.deepEqual(rows, [{ chofer_id: choferA.id }]);
    });

    test('cualquier campo no declarado en el cuerpo responde 400', async () => {
      const extras = [{ registradoEn: AHORA.toISOString() }, { enHistorial: true }, { altitud: 3 }, { usuarioId: choferB.id }];

      for (const extra of extras) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferNuevo()), cuerpo: { ...PUNTO, ...extra } });
        assert.equal(respuesta.estado, 400, JSON.stringify(extra));
      }
      assert.equal(await contar('ultima_ubicacion'), 0);
    });

    test('una latitud o longitud fuera de rango, de otro tipo o ausente responde 400', async () => {
      const invalidos = [
        { lat: 91, lng: 0 },
        { lat: -91, lng: 0 },
        { lat: 0, lng: -181 },
        { lat: 0, lng: 180.0001 },
        { lat: '1', lng: 2 },
        { lat: null, lng: 2 },
        { lat: 1 },
        {},
        [],
        'texto',
      ];

      for (const cuerpo of invalidos) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferNuevo()), cuerpo });
        assert.equal(respuesta.estado, 400, JSON.stringify(cuerpo));
        assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
      }
      assert.equal(await contar('ultima_ubicacion'), 0);
    });

    test('los valores justo en el borde del rango se aceptan', async () => {
      for (const cuerpo of [{ lat: 90, lng: 180 }, { lat: -90, lng: -180 }]) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferNuevo()), cuerpo });
        assert.equal(respuesta.estado, 202, JSON.stringify(cuerpo));
      }
    });

    test('__proto__ y constructor.prototype se rechazan sin contaminar Object.prototype', async () => {
      const cargas = [
        '{"lat":-27.45,"lng":-58.98,"__proto__":{"esAdmin":true}}',
        '{"lat":-27.45,"lng":-58.98,"constructor":{"prototype":{"esAdmin":true}}}',
        '{"__proto__":{"lat":-27.45,"lng":-58.98}}',
        '{"lat":{"__proto__":{"esAdmin":true}},"lng":-58.98}',
      ];

      for (const cuerpo of cargas) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferNuevo()), cuerpo });
        assert.equal(respuesta.estado, 400, cuerpo);
      }

      assert.equal({}.esAdmin, undefined);
      assert.equal(Object.prototype.esAdmin, undefined);
      assert.equal(await contar('ultima_ubicacion'), 0);
    });

    test('un cuerpo de más de 100 kb responde 413', async () => {
      const respuesta = await cliente.pedir('POST', '/ubicaciones', {
        token: tokenDe(choferNuevo()),
        cuerpo: { ...PUNTO, relleno: 'x'.repeat(150_000) },
      });

      assert.equal(respuesta.estado, 413);
      assert.equal(respuesta.cuerpo.error.codigo, 'CUERPO_DEMASIADO_GRANDE');
    });

    test('las rutas internas sin clave, con una clave equivocada o con un JWT en su lugar responden 401', async () => {
      const sinClave = {};
      const equivocada = { 'X-Internal-Key': 'una-clave-interna-que-no-es-la-real' };
      const conJwt = { 'X-Internal-Key': tokenDe(choferA), Authorization: `Bearer ${tokenDe(operador)}` };

      for (const ruta of rutasInternas()) {
        for (const encabezados of [sinClave, equivocada, conJwt]) {
          const respuesta = await cliente.pedir('GET', ruta, { encabezados });
          assert.equal(respuesta.estado, 401, ruta);
          assert.equal(respuesta.cuerpo.error.codigo, 'NO_AUTENTICADO');
        }
      }
    });

    test('con la clave interna, la ruta interna inexistente responde 404 y las reales 200 o 404', async () => {
      const inexistente = await cliente.pedir('GET', '/interno/otra-ruta', { encabezados: claveInterna() });
      const candidatos = await cliente.pedir('GET', rutasInternas()[0], { encabezados: claveInterna() });
      const posicion = await cliente.pedir('GET', rutasInternas()[1], { encabezados: claveInterna() });

      assert.equal(inexistente.estado, 404);
      assert.equal(candidatos.estado, 200);
      assert.equal(posicion.estado, 404);
    });

    test('una inyección SQL en el choferId, la ruta o las coordenadas se rechaza por validación', async () => {
      const carga = "' OR '1'='1";
      const sql = encodeURIComponent("1; DROP TABLE ultima_ubicacion; --");
      const intentos = [
        `/interno/recorrido?choferId=${encodeURIComponent(carga)}&${INTERVALO}`,
        `/interno/recorrido?choferId=${encodeURIComponent(`${choferA.id}' OR '1'='1`)}&${INTERVALO}`,
        `/interno/choferes/${encodeURIComponent(carga)}/posicion`,
        `/interno/candidatos?lat=${sql}&lng=0&radioM=100&limite=1`,
        `/interno/candidatos?lat=0&lng=0&radioM=${sql}&limite=1`,
        `/interno/recorrido?choferId=${choferA.id}&desde=${sql}&hasta=${sql}`,
      ];

      for (const ruta of intentos) {
        const respuesta = await cliente.pedir('GET', ruta, { encabezados: claveInterna() });
        assert.equal(respuesta.estado, 400, ruta);
        assert.equal(respuesta.cuerpo.error.codigo, 'VALIDACION_FALLIDA');
      }

      await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferA), cuerpo: PUNTO });
      assert.equal(await contar('ultima_ubicacion'), 1);
    });

    test('los parámetros de búsqueda ausentes, fuera de rango o repetidos responden 400', async () => {
      const base = 'lat=-27.45&lng=-58.98&radioM=1000&limite=5';
      const invalidas = [
        'lng=-58.98&radioM=1000&limite=5',
        'lat=91&lng=0&radioM=1000&limite=5',
        'lat=0&lng=-181&radioM=1000&limite=5',
        'lat=abc&lng=0&radioM=1000&limite=5',
        'lat=&lng=0&radioM=1000&limite=5',
        'lat=0&lng=0&radioM=0&limite=5',
        'lat=0&lng=0&radioM=50001&limite=5',
        'lat=0&lng=0&radioM=1000.5&limite=5',
        'lat=0&lng=0&radioM=-5&limite=5',
        'lat=0&lng=0&radioM=1000&limite=0',
        'lat=0&lng=0&radioM=1000&limite=101',
        `${base}&lat=1`,
        `${base}&extra=1`,
        `${base}&__proto__=1`,
      ];

      for (const consulta of invalidas) {
        const respuesta = await cliente.pedir('GET', `/interno/candidatos?${consulta}`, { encabezados: claveInterna() });
        assert.equal(respuesta.estado, 400, consulta);
      }
    });

    test('los valores justo en el borde de radio y límite se aceptan', async () => {
      const respuesta = await cliente.pedir('GET', '/interno/candidatos?lat=0&lng=0&radioM=50000&limite=100', { encabezados: claveInterna() });

      assert.equal(respuesta.estado, 200);
      assert.deepEqual(respuesta.cuerpo, { candidatos: [] });
    });

    test('un recorrido con fechas mal formadas, invertidas o con campos extra responde 400', async () => {
      const hasta = new Date(AHORA.getTime() + 60_000).toISOString();
      const invalidas = [
        `choferId=${choferA.id}&desde=ayer&hasta=${hasta}`,
        `choferId=${choferA.id}&desde=2026-10-15&hasta=${hasta}`,
        `choferId=${choferA.id}&desde=${hasta}&hasta=${AHORA.toISOString()}`,
        `choferId=${choferA.id}&${INTERVALO}&extra=1`,
        `desde=${AHORA.toISOString()}&hasta=${hasta}`,
      ];

      for (const consulta of invalidas) {
        const respuesta = await cliente.pedir('GET', `/interno/recorrido?${consulta}`, { encabezados: claveInterna() });
        assert.equal(respuesta.estado, 400, consulta);
      }
    });

    test('el 61.º pedido de un chofer en un minuto responde 429 sin afectar a otro chofer', async () => {
      const saturado = tokenDe(choferNuevo());
      const otro = tokenDe(choferNuevo());

      for (let i = 0; i < 60; i++) {
        const respuesta = await cliente.pedir('POST', '/ubicaciones', { token: saturado, cuerpo: PUNTO });
        assert.equal(respuesta.estado, 202, `pedido ${i + 1}`);
      }
      const excedido = await cliente.pedir('POST', '/ubicaciones', { token: saturado, cuerpo: PUNTO });
      const independiente = await cliente.pedir('POST', '/ubicaciones', { token: otro, cuerpo: PUNTO });

      assert.equal(excedido.estado, 429);
      assert.equal(excedido.cuerpo.error.codigo, 'LIMITE_EXCEDIDO');
      assert.ok(excedido.encabezados.get('retry-after'));
      assert.ok(excedido.encabezados.get('ratelimit-limit'));
      assert.equal(independiente.estado, 202);
    });

    test('las respuestas de error no traen la pila ni rutas de archivos', async () => {
      const errores = [
        await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferNuevo()), cuerpo: { lat: 'x', lng: 1 } }),
        await cliente.pedir('GET', '/interno/candidatos?lat=1', { encabezados: claveInterna() }),
        await cliente.pedir('GET', `/interno/choferes/${choferB.id}/posicion`, { encabezados: claveInterna() }),
        await cliente.pedir('POST', '/ubicaciones', { cuerpo: PUNTO }),
      ];

      for (const respuesta of errores) {
        assert.deepEqual(Object.keys(respuesta.cuerpo), ['error']);
        assert.ok(!respuesta.texto.includes('stack'));
        assert.ok(!respuesta.texto.includes('node_modules'));
        assert.ok(!/\.js[:"]/.test(respuesta.texto));
      }
    });

    test('ni el token ni la clave interna aparecen en los logs', async () => {
      const token = tokenDe(choferA);
      await cliente.pedir('POST', '/ubicaciones', { token, cuerpo: PUNTO });
      await cliente.pedir('GET', rutasInternas()[0], { encabezados: claveInterna() });
      await cliente.pedir('GET', rutasInternas()[0], { encabezados: { 'X-Internal-Key': 'otra-clave-que-no-es-la-real' } });

      assert.ok(location.lineasDeLog.length > 0);
      for (const linea of location.lineasDeLog) {
        assert.ok(!linea.includes(token), linea);
        assert.ok(!linea.includes(process.env.INTERNAL_API_KEY), linea);
        assert.ok(!linea.includes('otra-clave-que-no-es-la-real'), linea);
      }
    });

    test('la posición pedida con la clave interna solo expone latitud, longitud y hora', async () => {
      await cliente.pedir('POST', '/ubicaciones', { token: tokenDe(choferA), cuerpo: CENTRO });

      const respuesta = await cliente.pedir('GET', `/interno/choferes/${choferA.id}/posicion`, { encabezados: claveInterna() });

      assert.deepEqual(Object.keys(respuesta.cuerpo).sort(), ['actualizadoEn', 'lat', 'lng']);
    });
  });
}
