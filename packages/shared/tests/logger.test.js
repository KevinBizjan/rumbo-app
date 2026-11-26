import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearLogger } from '../src/logger.js';
import { crearLoggerDePrueba } from './ayudas.js';

test('cada línea es JSON con tiempo, nivel, mensaje y los campos propios', () => {
  const { logger, lineas } = crearLoggerDePrueba();

  logger.info('Viaje asignado', { viajeId: 'v1' });

  const [linea] = lineas;
  assert.equal(linea.nivel, 'info');
  assert.equal(linea.mensaje, 'Viaje asignado');
  assert.equal(linea.viajeId, 'v1');
  assert.ok(!Number.isNaN(Date.parse(linea.tiempo)));
});

test('oculta password, token y authorization en cualquier nivel del objeto', () => {
  const { logger, lineas } = crearLoggerDePrueba();

  logger.warn('Intento de login', {
    password: 'Secreta-123',
    cuerpo: { passwordHash: '$argon2id$x', token: 'eyJ.x.y' },
    encabezados: { Authorization: 'Bearer eyJ.x.y' },
  });

  const texto = JSON.stringify(lineas[0]);
  assert.ok(!texto.includes('Secreta-123') && !texto.includes('argon2id') && !texto.includes('eyJ'));
  assert.equal(lineas[0].encabezados.Authorization, '[OCULTO]');
});

test('oculta también la clave interna, los secretos y las cookies, con cualquier mayúscula', () => {
  const { logger, lineas } = crearLoggerDePrueba();

  logger.info('Pedido', {
    encabezados: { 'X-Internal-Key': 'clave-interna-de-prueba', Cookie: 'sesion=abc' },
    config: { JWT_SECRET: 'secreto-de-prueba', claveInterna: 'otra-clave' },
  });

  const texto = JSON.stringify(lineas[0]);
  for (const secreto of ['clave-interna-de-prueba', 'sesion=abc', 'secreto-de-prueba', 'otra-clave']) assert.ok(!texto.includes(secreto), secreto);
});

test('no escribe líneas por debajo del nivel configurado', () => {
  const lineas = [];
  const logger = crearLogger({ nivel: 'warn', escribir: (linea) => lineas.push(linea) });

  logger.info('no se ve');
  logger.error('se ve');

  assert.equal(lineas.length, 1);
});
