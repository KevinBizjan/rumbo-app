import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import {
  AHORA, CENTRO, claveInterna, crearCliente, desplazar, levantarLocation, MODOS, tokenDe, USUARIOS,
} from '../ayudas.js';

for (const modo of MODOS) {
  describe(`modo ${modo}`, () => {
    const { choferA, choferB } = USUARIOS;
    const MS_POR_DIA = 86_400_000;
    let location;
    let cliente;

    // Una app por test: el reloj manual y el muestreo del historial no pueden arrastrarse de un test al siguiente.
    beforeEach(async () => {
      location = await levantarLocation({ variables: { UBICACIONES_MODO: modo } });
      await location.vaciar();
      cliente = crearCliente(location.url);
    });

    afterEach(() => location.cerrar());

    function publicar(usuario, punto) {
      return cliente.pedir('POST', '/ubicaciones', { token: tokenDe(usuario), cuerpo: punto });
    }

    function candidatos({ desde = CENTRO, radioM = 5000, limite = 10 } = {}) {
      const consulta = new URLSearchParams({ lat: desde.lat, lng: desde.lng, radioM, limite });
      return cliente.pedir('GET', `/interno/candidatos?${consulta}`, { encabezados: claveInterna() });
    }

    function recorrido(choferId, { desde = AHORA, hasta = new Date(location.reloj.ahora().getTime() + 1000) } = {}) {
      const consulta = new URLSearchParams({ choferId, desde: desde.toISOString(), hasta: hasta.toISOString() });
      return cliente.pedir('GET', `/interno/recorrido?${consulta}`, { encabezados: claveInterna() });
    }

    async function contar(tabla) {
      await location.sincronizar();
      const { rows: [{ cantidad }] } = await location.base.query(`SELECT count(*)::int AS cantidad FROM ${tabla}`);
      return cantidad;
    }

    test('un chofer publica su ubicación y aparece entre los candidatos y en la tabla', async () => {
      const punto = desplazar(CENTRO, { esteM: 250 });

      const publicada = await publicar(choferA, punto);
      const respuesta = await candidatos();

      assert.equal(publicada.estado, 202);
      assert.equal(publicada.texto, '');
      assert.equal(respuesta.estado, 200);
      assert.deepEqual(respuesta.cuerpo.candidatos.map((candidato) => candidato.choferId), [choferA.id]);
      assert.ok(Math.abs(respuesta.cuerpo.candidatos[0].distanciaM - 250) <= 1);
      await location.sincronizar();
      const { rows } = await location.base.query('SELECT chofer_id, lat, lng, registrado_en FROM ultima_ubicacion');
      assert.deepEqual(rows, [{ chofer_id: choferA.id, ...punto, registrado_en: AHORA }]);
    });

    test('los candidatos salen del más cercano al más lejano y respetan el radio y el límite', async () => {
      await publicar(choferA, desplazar(CENTRO, { esteM: 900 }));
      await publicar(choferB, desplazar(CENTRO, { esteM: 100 }));

      const todos = await candidatos();
      const unico = await candidatos({ limite: 1 });
      const cerca = await candidatos({ radioM: 500 });

      assert.deepEqual(todos.cuerpo.candidatos.map((candidato) => candidato.choferId), [choferB.id, choferA.id]);
      assert.deepEqual(unico.cuerpo.candidatos.map((candidato) => candidato.choferId), [choferB.id]);
      assert.deepEqual(cerca.cuerpo.candidatos.map((candidato) => candidato.choferId), [choferB.id]);
      assert.ok(todos.cuerpo.candidatos.every((candidato) => Number.isInteger(candidato.distanciaM)));
    });

    test('la última posición del chofer se reemplaza y queda una sola fila', async () => {
      const nueva = desplazar(CENTRO, { norteM: 700 });
      await publicar(choferA, CENTRO);
      location.reloj.avanzar(2000);
      await publicar(choferA, nueva);

      const respuesta = await cliente.pedir('GET', `/interno/choferes/${choferA.id}/posicion`, { encabezados: claveInterna() });

      assert.equal(await contar('ultima_ubicacion'), 1);
      assert.deepEqual(respuesta.cuerpo, { ...nueva, actualizadoEn: location.reloj.ahora().toISOString() });
    });

    test('una posición vencida deja de ser candidata y su consulta responde 404', async () => {
      await publicar(choferA, CENTRO);
      location.reloj.avanzar(15_000);
      assert.equal((await candidatos()).cuerpo.candidatos.length, 1);

      location.reloj.avanzar(1);

      assert.deepEqual((await candidatos()).cuerpo.candidatos, []);
      const posicion = await cliente.pedir('GET', `/interno/choferes/${choferA.id}/posicion`, { encabezados: claveInterna() });
      assert.equal(posicion.estado, 404);
      assert.equal(posicion.cuerpo.error.codigo, 'NO_ENCONTRADO');
    });

    test('un chofer sin ubicación responde 404 en la posición y distancia cero en el recorrido', async () => {
      const posicion = await cliente.pedir('GET', `/interno/choferes/${choferB.id}/posicion`, { encabezados: claveInterna() });
      const vacio = await recorrido(choferB.id);

      assert.equal(posicion.estado, 404);
      assert.deepEqual(vacio.cuerpo, { distanciaM: 0, puntos: [] });
    });

    test('el historial guarda un punto cada 5 s como mínimo y el recorrido suma lo recorrido', async () => {
      const puntos = [0, 400, 1000, 1500, 2100].map((norteM) => desplazar(CENTRO, { norteM }));
      for (const punto of puntos) {
        await publicar(choferA, punto);
        location.reloj.avanzar(2000);
      }

      const respuesta = await recorrido(choferA.id);

      assert.equal(await contar('historial_ubicaciones'), 2);
      assert.deepEqual(respuesta.cuerpo.puntos.map((punto) => punto.registradoEn), [
        AHORA.toISOString(),
        new Date(AHORA.getTime() + 6000).toISOString(),
      ]);
      assert.equal(respuesta.cuerpo.distanciaM, 1500);
      assert.deepEqual(respuesta.cuerpo.puntos[1], { ...puntos[3], registradoEn: new Date(AHORA.getTime() + 6000).toISOString() });
    });

    test('el recorrido solo trae los puntos del chofer y del intervalo pedido', async () => {
      await publicar(choferA, desplazar(CENTRO, { norteM: 0 }));
      await publicar(choferB, desplazar(CENTRO, { norteM: 5000 }));
      location.reloj.avanzar(6000);
      await publicar(choferA, desplazar(CENTRO, { norteM: 800 }));
      location.reloj.avanzar(6000);
      await publicar(choferA, desplazar(CENTRO, { norteM: 2000 }));

      const completo = await recorrido(choferA.id);
      const ultimo = await recorrido(choferA.id, { desde: new Date(AHORA.getTime() + 6000), hasta: new Date(AHORA.getTime() + 12_000) });

      assert.equal(completo.cuerpo.puntos.length, 3);
      assert.equal(completo.cuerpo.distanciaM, 2000);
      assert.equal(ultimo.cuerpo.puntos.length, 2);
      assert.equal(ultimo.cuerpo.distanciaM, 1200);
    });

    test('la purga borra el historial de más de siete días y deja la última posición', async () => {
      await publicar(choferA, CENTRO);
      location.reloj.avanzar(7 * MS_POR_DIA + 1000);
      await publicar(choferA, desplazar(CENTRO, { norteM: 300 }));

      await location.purga.ejecutar();

      assert.equal(await contar('historial_ubicaciones'), 1);
      await location.sincronizar();
      const { rows: [fila] } = await location.base.query('SELECT registrado_en FROM historial_ubicaciones');
      assert.deepEqual(fila.registrado_en, location.reloj.ahora());
      assert.equal(await contar('ultima_ubicacion'), 1);
    });
  });
}
