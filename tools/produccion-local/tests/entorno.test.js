import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { armarEntorno, dominioDeNgrok, fijarValoresDeCarga, leerValor } from '../src/entorno.js';

const PLANTILLA = [
  '# comentario con GENERAR no es un valor, pero se reemplaza igual',
  'REGISTRO=ghcr.io/kevinbizjan',
  'TAG=latest',
  'PUERTO_HTTP=80',
  'PUERTO_HTTPS=443',
  'MODO_DEMO=false',
  'JWT_SECRET=GENERAR',
  'POSTGRES_PASSWORD=GENERAR',
  'CORS_ORIGENES=http://localhost',
  'LOG_LEVEL=info',
].join('\n');

function secretosSucesivos() {
  let contador = 0;
  return () => `secreto${++contador}`;
}

const armar = (opciones = {}) => armarEntorno({ plantilla: PLANTILLA, generarSecreto: secretosSucesivos(), puerto: 8080, ...opciones });
const valorDe = (texto, nombre) => texto.split('\n').find((linea) => linea.startsWith(`${nombre}=`))?.slice(nombre.length + 1);

describe('armarEntorno', () => {
  it('fija el registro local, el puerto, el modo demo y el origen permitido', () => {
    const entorno = armar({ puerto: 9090 });
    assert.equal(valorDe(entorno, 'REGISTRO'), 'local');
    assert.equal(valorDe(entorno, 'TAG'), 'local');
    assert.equal(valorDe(entorno, 'PUERTO_HTTP'), '9090');
    assert.equal(valorDe(entorno, 'MODO_DEMO'), 'true');
    assert.equal(valorDe(entorno, 'CORS_ORIGENES'), 'http://localhost:9090');
  });

  it('cada secreto es distinto y no queda ningún marcador', () => {
    const entorno = armar();
    assert.notEqual(valorDe(entorno, 'JWT_SECRET'), valorDe(entorno, 'POSTGRES_PASSWORD'));
    assert.ok(!entorno.includes('GENERAR'));
  });

  it('deja intactos los valores que no son del despliegue local', () => {
    assert.equal(valorDe(armar(), 'LOG_LEVEL'), 'info');
  });

  it('acepta una plantilla con saltos de línea de Windows y no deja retornos de carro', () => {
    const entorno = armar({ plantilla: PLANTILLA.replaceAll('\n', '\r\n') });
    assert.ok(!entorno.includes('\r'));
    assert.equal(valorDe(entorno, 'LOG_LEVEL'), 'info');
  });
});

describe('fijarValoresDeCarga', () => {
  const ENTORNO = [
    'PUERTO_HTTP=8080',
    'CORS_ORIGENES=http://localhost:8080',
    'URL_TESELAS=https://tile.openstreetmap.org',
    'JWT_SECRET=secreto1',
    'LOGIN_LIMITE=5',
    'OLEADA_TAMANO=3',
  ].join('\n');

  const fijar = (entorno = ENTORNO, opciones = {}) => fijarValoresDeCarga(entorno, { puerto: 8088, choferesEnCarrera: 10, ...opciones });

  it('sube el límite de login, vacía las teselas y iguala la oleada a los choferes de la carrera', () => {
    const entorno = fijar();
    assert.notEqual(leerValor(entorno, 'LOGIN_LIMITE'), '5');
    assert.ok(Number(leerValor(entorno, 'LOGIN_LIMITE')) >= 1000);
    assert.equal(leerValor(entorno, 'URL_TESELAS'), '');
    assert.equal(leerValor(entorno, 'OLEADA_TAMANO'), '10');
  });

  it('mueve el puerto y el origen permitido al puerto pedido', () => {
    const entorno = fijar(ENTORNO, { puerto: 8088 });
    assert.equal(leerValor(entorno, 'PUERTO_HTTP'), '8088');
    assert.equal(leerValor(entorno, 'CORS_ORIGENES'), 'http://localhost:8088');
  });

  it('conserva los secretos y agrega las variables que el archivo no tenía', () => {
    const entorno = fijar('JWT_SECRET=secreto1\nPUERTO_HTTP=8080');
    assert.equal(leerValor(entorno, 'JWT_SECRET'), 'secreto1');
    assert.equal(leerValor(entorno, 'OLEADA_TAMANO'), '10');
    assert.equal(leerValor(entorno, 'URL_TESELAS'), '');
  });

  it('es idempotente y no deja retornos de carro de un archivo de Windows', () => {
    const una = fijar(ENTORNO.replaceAll('\n', '\r\n'));
    assert.ok(!una.includes('\r'));
    assert.equal(fijar(una), una);
  });
});

describe('leerValor', () => {
  it('devuelve el valor de la variable, vacío si no está o no tiene valor', () => {
    const texto = 'NGROK_AUTHTOKEN=abc123\r\nNGROK_DOMINIO=\r\nOTRA=1';
    assert.equal(leerValor(texto, 'NGROK_AUTHTOKEN'), 'abc123');
    assert.equal(leerValor(texto, 'NGROK_DOMINIO'), '');
    assert.equal(leerValor(texto, 'INEXISTENTE'), '');
  });
});

describe('dominioDeNgrok', () => {
  it('acepta un dominio de ngrok y rechaza direcciones con esquema, rutas u otros dominios', () => {
    assert.equal(dominioDeNgrok('rumbo-demo.ngrok-free.app'), true);
    assert.equal(dominioDeNgrok('https://rumbo-demo.ngrok-free.app'), false);
    assert.equal(dominioDeNgrok('rumbo-demo.ngrok-free.app/ruta'), false);
    assert.equal(dominioDeNgrok('rumbo.ejemplo.com'), false);
    assert.equal(dominioDeNgrok(''), false);
  });
});
