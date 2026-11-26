import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jwtVerify } from 'jose';
import { z } from 'zod';
import { firmarToken, idDeChofer, idDePasajero, patronPasajero } from '../src/identidades.js';

const SECRETO = 'un-secreto-de-prueba-de-al-menos-32-caracteres';
const PREFIJO_PASAJERO = patronPasajero.replace('%', '');

test('los ids de choferes y pasajeros son uuid válidos para los servicios, distintos y reconocibles', () => {
  const ids = [idDeChofer(1), idDeChofer(500), idDePasajero(1), idDePasajero(500)];

  for (const id of ids) assert.equal(z.uuid().safeParse(id).success, true, id);
  assert.equal(new Set(ids).size, 4);
  assert.ok(idDePasajero(7).startsWith(PREFIJO_PASAJERO));
  assert.ok(!idDeChofer(7).startsWith(PREFIJO_PASAJERO));
});

test('el token lleva el id como sub, el rol y un vencimiento, y se verifica con la clave del servicio', async () => {
  const id = idDeChofer(3);

  const token = await firmarToken({ id, rol: 'chofer' }, { secreto: SECRETO, validezS: 300 });
  const { payload, protectedHeader } = await jwtVerify(token, new TextEncoder().encode(SECRETO), { algorithms: ['HS256'] });

  assert.equal(protectedHeader.alg, 'HS256');
  assert.equal(payload.sub, id);
  assert.equal(payload.rol, 'chofer');
  assert.equal(payload.exp - payload.iat, 300);
});
