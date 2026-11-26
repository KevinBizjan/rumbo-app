import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, test } from 'node:test';
import {
  CENTRO, claveInterna, crearCliente, desplazar, levantarLocation, MODOS, tokenDe, USUARIOS,
} from '../ayudas.js';

for (const modo of MODOS) {
  describe(`modo ${modo}`, () => {
    const SIMULTANEOS = 50;
    let location;
    let cliente;

    beforeEach(async () => {
      location = await levantarLocation({ variables: { UBICACIONES_MODO: modo } });
      await location.vaciar();
      cliente = crearCliente(location.url);
    });

    afterEach(() => location.cerrar());

    async function contar(tabla, choferId) {
      await location.sincronizar();
      const filtro = choferId ? ' WHERE chofer_id = $1' : '';
      const { rows: [{ cantidad }] } = await location.base.query(
        `SELECT count(*)::int AS cantidad FROM ${tabla}${filtro}`,
        choferId ? [choferId] : [],
      );
      return cantidad;
    }

    test('50 pedidos simultáneos del mismo chofer dejan una sola posición y un solo punto de historial', async () => {
      const token = tokenDe(USUARIOS.choferA);

      const respuestas = await Promise.all(
        Array.from({ length: SIMULTANEOS }, (_, i) => cliente.pedir('POST', '/ubicaciones', {
          token,
          cuerpo: desplazar(CENTRO, { norteM: i * 10 }),
        })),
      );

      assert.ok(respuestas.every((respuesta) => respuesta.estado === 202));
      assert.equal(await contar('ultima_ubicacion', USUARIOS.choferA.id), 1);
      assert.equal(await contar('historial_ubicaciones', USUARIOS.choferA.id), 1);
    });

    test('50 choferes que publican a la vez quedan todos con su posición, su punto y como candidatos', async () => {
      const choferes = Array.from({ length: SIMULTANEOS }, () => ({ id: randomUUID(), rol: 'chofer' }));

      const respuestas = await Promise.all(
        choferes.map((chofer, i) => cliente.pedir('POST', '/ubicaciones', {
          token: tokenDe(chofer),
          cuerpo: desplazar(CENTRO, { esteM: i * 20 }),
        })),
      );
      const candidatos = await cliente.pedir('GET', `/interno/candidatos?lat=${CENTRO.lat}&lng=${CENTRO.lng}&radioM=5000&limite=100`, {
        encabezados: claveInterna(),
      });

      assert.ok(respuestas.every((respuesta) => respuesta.estado === 202));
      assert.equal(await contar('ultima_ubicacion'), SIMULTANEOS);
      assert.equal(await contar('historial_ubicaciones'), SIMULTANEOS);
      assert.deepEqual(
        candidatos.cuerpo.candidatos.map((candidato) => candidato.choferId).sort(),
        choferes.map((chofer) => chofer.id).sort(),
      );
    });
  });
}
