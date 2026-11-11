import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSIONES = ['.vue', '.js', '.css', '.html'];
const CARPETAS_IGNORADAS = ['node_modules', 'dist', 'tests'];

async function listar(carpeta) {
  const entradas = await readdir(carpeta, { withFileTypes: true });
  const archivos = await Promise.all(entradas.map((entrada) => {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) return CARPETAS_IGNORADAS.includes(entrada.name) ? [] : listar(ruta);
    return EXTENSIONES.some((extension) => entrada.name.endsWith(extension)) ? [ruta] : [];
  }));
  return archivos.flat();
}

async function fuentes() {
  const archivos = await listar(RAIZ);
  return Promise.all(archivos.map(async (ruta) => ({ ruta, texto: await readFile(ruta, 'utf8') })));
}

describe('el código fuente de frontend/ cumple las reglas de seguridad', () => {
  it('nunca inserta texto de la API como HTML', async () => {
    for (const { ruta, texto } of await fuentes()) {
      assert.doesNotMatch(texto, /v-html|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, ruta);
    }
  });

  it('no llama a /metricas ni a /interno ni lleva claves del servidor', async () => {
    for (const { ruta, texto } of await fuentes()) {
      assert.doesNotMatch(texto, /\/metricas|\/interno|X-Internal-Key|INTERNAL_API_KEY|JWT_SECRET/, ruta);
    }
  });

  it('no pide nada a internet salvo las teselas del mapa: sin CDN ni fuentes externas', async () => {
    const permitidas = ['https://tile.openstreetmap.org', 'https://www.openstreetmap.org/copyright'];
    for (const { ruta, texto } of await fuentes()) {
      const externas = texto.match(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
      assert.deepEqual(externas.filter((direccion) => !permitidas.some((permitida) => permitida.startsWith(direccion))), [], ruta);
    }
  });

  it('las contraseñas de prueba no están escritas en el código', async () => {
    for (const { ruta, texto } of await fuentes()) {
      assert.doesNotMatch(texto, /(Admin|Operador|Pasajero|Chofer)-20\d\d-Rumbo/, ruta);
    }
  });

  it('los imports relativos llevan extensión', async () => {
    const codigo = (await fuentes()).filter(({ ruta }) => ruta.endsWith('.js') || ruta.endsWith('.vue'));
    for (const { ruta, texto } of codigo) {
      for (const [, destino] of texto.matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
        assert.match(destino, /\.(js|vue)$/, `${ruta}: ${destino}`);
      }
    }
  });
});
