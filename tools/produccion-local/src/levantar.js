import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { armarEntorno, dominioDeNgrok, fijarValoresDeCarga, leerValor } from './entorno.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CARPETA = join(RAIZ, 'despliegue');
const ARCHIVO_ENTORNO = join(CARPETA, '.env');
const ARCHIVOS_COMPOSE = ['-f', join(CARPETA, 'docker-compose.yml'), '-f', join(CARPETA, 'docker-compose.build.yml')];
const ARCHIVO_COMPOSE_CARGA = join(CARPETA, 'docker-compose.carga.yml');
// Tiene que coincidir con CHOFERES_CARRERA de k6/config.js: la oleada ofrece el viaje a todos los choferes que compiten.
const CHOFERES_EN_CARRERA = 10;
const USUARIO_DE_PRUEBA ={ email: 'pasajero1@rumbo.test', clave: 'Pasajero-2026-Rumbo' };

const OPCIONES = {
  puerto: { type: 'string', default: '8080' },
  bajar: { type: 'boolean', default: false },
  borrar: { type: 'boolean', default: false },
  tunel: { type: 'boolean', default: false },
  carga: { type: 'boolean', default: false },
};
const ESPERA_DEL_TUNEL_MS = 2000;
const INTENTOS_DEL_TUNEL = 15;

const escribir = (texto) => process.stdout.write(`${texto}\n`);

function ejecutar(comando, argumentos) {
  return new Promise((resolver) => {
    const proceso = spawn(comando, argumentos, { cwd: RAIZ, stdio: 'inherit' });
    proceso.on('error', () => resolver(1));
    proceso.on('close', (codigo) => resolver(codigo ?? 1));
  });
}

const crearCompose = (carga) => (...argumentos) => {
  const archivos = carga ? [...ARCHIVOS_COMPOSE, '-f', ARCHIVO_COMPOSE_CARGA] : ARCHIVOS_COMPOSE;
  return ejecutar('docker', ['compose', ...archivos, ...argumentos]);
};

async function paso(titulo, ejecucion) {
  escribir(`\n-> ${titulo}`);
  if ((await ejecucion()) === 0) return;
  escribir(`[falla] ${titulo}`);
  process.exit(1);
}

function leerPuerto(texto) {
  const puerto = Number(texto);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535 || puerto === 8443) {
    throw new Error('--puerto tiene que ser un número entre 1 y 65535 (8443 está reservado)');
  }
  return puerto;
}

async function prepararEntorno(puerto) {
  if (existsSync(ARCHIVO_ENTORNO)) {
    escribir('Se conserva despliegue/.env (los secretos tienen que coincidir con los datos que ya guardó la base).');
    return;
  }
  const plantilla = await readFile(join(CARPETA, '.env.produccion.example'), 'utf8');
  const entorno = armarEntorno({ plantilla, generarSecreto: () => randomBytes(24).toString('hex'), puerto });
  await writeFile(ARCHIVO_ENTORNO, entorno);
  escribir('Se creó despliegue/.env con secretos nuevos.');
}

async function aplicarValoresDeCarga(puerto) {
  const entorno = await readFile(ARCHIVO_ENTORNO, 'utf8');
  await writeFile(ARCHIVO_ENTORNO, fijarValoresDeCarga(entorno, { puerto, choferesEnCarrera: CHOFERES_EN_CARRERA }));
  escribir(`Se fijaron en despliegue/.env los valores de la carga: puerto ${puerto}, LOGIN_LIMITE alto, URL_TESELAS vacía y OLEADA_TAMANO=${CHOFERES_EN_CARRERA}.`);
}

async function puertoConfigurado() {
  const entorno = await readFile(ARCHIVO_ENTORNO, 'utf8');
  return Number(entorno.match(/^PUERTO_HTTP=(\d+)$/m)[1]);
}

async function apagar(borrarDatos) {
  const compose = crearCompose(false);
  await paso('Apagando el stack', () => compose('--profile', 'tunel', 'down', ...(borrarDatos ? ['-v'] : [])));
  if (borrarDatos) await rm(ARCHIVO_ENTORNO, { force: true });
  escribir(borrarDatos ? 'Apagado y sin datos.' : 'Apagado. Los datos se conservan.');
}

async function dominioDelTunel() {
  const entorno = await readFile(ARCHIVO_ENTORNO, 'utf8');
  const dominio = leerValor(entorno, 'NGROK_DOMINIO');
  if (leerValor(entorno, 'NGROK_AUTHTOKEN') && dominioDeNgrok(dominio)) return dominio;
  escribir('Para --tunel completá en despliegue/.env NGROK_AUTHTOKEN y NGROK_DOMINIO (por ejemplo algo.ngrok-free.app).');
  escribir('Los dos salen de la cuenta gratuita de ngrok: ver docs/despliegue.md, sección "Publicar desde una notebook".');
  process.exit(1);
}

async function esperarAlTunel(url) {
  for (let intento = 0; intento < INTENTOS_DEL_TUNEL; intento++) {
    const respuesta = await fetch(`${url}/api/identity/health`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (respuesta?.ok) return;
    await new Promise((resolver) => setTimeout(resolver, ESPERA_DEL_TUNEL_MS));
  }
  escribir('[falla] El túnel no respondió: revisá el token y el dominio con  docker compose -f despliegue/docker-compose.yml --profile tunel logs tunel');
  process.exit(1);
}

function comprobar(url) {
  return ejecutar('node', ['tools/humo/src/humo.js', '--url', url, '--usuario', USUARIO_DE_PRUEBA.email, '--clave', USUARIO_DE_PRUEBA.clave]);
}

async function publicarConTunel(dominio, compose) {
  const url = `https://${dominio}`;
  await paso('Abriendo el túnel de ngrok', () => compose('--profile', 'tunel', 'up', '-d', 'tunel'));
  await esperarAlTunel(url);
  await paso('Comprobando la dirección pública', () => comprobar(url));
  escribir(`\nDirección pública: ${url}`);
}

async function levantar({ puerto, tunel, carga }) {
  const compose = crearCompose(carga);
  await prepararEntorno(puerto);
  if (carga) await aplicarValoresDeCarga(puerto);
  const dominio = tunel ? await dominioDelTunel() : null;
  await paso('Construyendo las imágenes (la primera vez tarda unos minutos)', () => compose('build'));
  await paso('Levantando Postgres y Redis', () => compose('up', '-d', '--wait', 'postgres', 'redis'));
  for (const servicio of ['identity', 'trips', 'location']) {
    await paso(`Migrando ${servicio}`, () => compose('run', '--rm', '--no-deps', servicio, 'node', `services/${servicio}/scripts/migrar.js`));
  }
  for (const servicio of ['identity', 'trips']) {
    await paso(`Cargando los datos de prueba de ${servicio}`, () => compose('run', '--rm', '--no-deps', servicio, 'node', `services/${servicio}/scripts/seed.js`));
  }
  await paso('Levantando todos los servicios', () => compose('up', '-d', '--wait'));
  const url = `http://localhost:${await puertoConfigurado()}`;
  await paso('Comprobando el despliegue', () => comprobar(url));
  escribir(`\nListo: ${url}`);
  if (carga) escribir('Postgres quedó publicado solo en 127.0.0.1:5433 para preparar los datos de K6 (docs/pruebas-de-carga.md).');
  if (dominio) await publicarConTunel(dominio, compose);
  escribir('Los usuarios de prueba están en el README. Para apagar: npm run produccion:bajar');
}

let argumentos;
try {
  const { values } = parseArgs({ args: process.argv.slice(2), options: OPCIONES, strict: true });
  argumentos = { puerto: leerPuerto(values.puerto), bajar: values.bajar, borrar: values.borrar, tunel: values.tunel, carga: values.carga };
} catch (error) {
  escribir(error.message);
  escribir('Uso: npm run produccion:local [-- --puerto 8080] [-- --tunel] [-- --carga] | [-- --bajar] | [-- --borrar]');
  process.exit(1);
}

if (argumentos.bajar || argumentos.borrar) await apagar(argumentos.borrar);
else await levantar(argumentos);
