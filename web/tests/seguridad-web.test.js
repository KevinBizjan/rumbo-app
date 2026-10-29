import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSIONES = ['.html', '.js', '.css'];

async function listar(carpeta) {
  const entradas = await readdir(carpeta, { withFileTypes: true });
  const archivos = await Promise.all(entradas.map((entrada) => {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) return entrada.name === 'tests' || entrada.name === 'datos' ? [] : listar(ruta);
    return EXTENSIONES.some((extension) => entrada.name.endsWith(extension)) ? [ruta] : [];
  }));
  return archivos.flat();
}

async function contenidos() {
  const archivos = await listar(RAIZ);
  return Promise.all(archivos.map(async (ruta) => ({ ruta, texto: await readFile(ruta, 'utf8') })));
}

describe('web/ cumple las reglas de docs/front-demo.md', () => {
  it('nunca inserta texto de la API como HTML', async () => {
    for (const { ruta, texto } of await contenidos()) {
      assert.doesNotMatch(texto, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, ruta);
    }
  });

  it('no llama a /metricas ni a /interno ni lleva claves del servidor', async () => {
    for (const { ruta, texto } of await contenidos()) {
      assert.doesNotMatch(texto, /\/metricas|\/interno|X-Internal-Key|INTERNAL_API_KEY|JWT_SECRET/, ruta);
    }
  });

  it('no pide nada a internet: las unicas URL absolutas son las de config.js', async () => {
    for (const { ruta, texto } of await contenidos()) {
      if (ruta.endsWith('config.js')) continue;
      const externas = texto.match(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
      const permitidas = externas.filter((url) => url.includes('w3.org'));
      assert.deepEqual(externas, permitidas, ruta);
    }
  });

  it('cada pagina carga solo scripts y estilos locales que existen', async () => {
    const paginas = (await contenidos()).filter(({ ruta }) => ruta.endsWith('.html'));
    assert.ok(paginas.length >= 8);
    for (const { ruta, texto } of paginas) {
      const referencias = [...texto.matchAll(/(?:src|href)="([^"]+)"/g)].map((coincidencia) => coincidencia[1]);
      for (const referencia of referencias) {
        assert.doesNotMatch(referencia, /^(?:https?:)?\/\//, ruta);
        await readFile(join(dirname(ruta), referencia));
      }
    }
  });

  it('todos los imports relativos de js/ llevan extension y apuntan a un archivo real', async () => {
    const modulos = (await contenidos()).filter(({ ruta }) => ruta.endsWith('.js'));
    for (const { ruta, texto } of modulos) {
      const importados = [...texto.matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)].map((coincidencia) => coincidencia[1]);
      for (const importado of importados) {
        assert.match(importado, /\.js$/, ruta);
        await readFile(join(dirname(ruta), importado));
      }
    }
  });

  it('ni web/ ni demo/ llevan contraseñas escritas: las ponen el usuario o el .env', async () => {
    const carpetaDemo = join(RAIZ, '..', 'demo');
    const archivosDemo = (await readdir(carpetaDemo)).filter((nombre) => nombre.endsWith('.http'));
    const demo = await Promise.all(archivosDemo.map(async (nombre) => ({ ruta: nombre, texto: await readFile(join(carpetaDemo, nombre), 'utf8') })));
    const literal = /["']?password["']?\s*[:=]\s*["'][^"'{]+["']/i;
    for (const { ruta, texto } of [...(await contenidos()), ...demo]) {
      assert.doesNotMatch(texto, literal, ruta);
      assert.doesNotMatch(texto, /-20\d\d-Rumbo/, ruta);
    }
  });

  it('config.js no guarda secretos y solo apunta a los puertos de los servicios', async () => {
    const texto = await readFile(join(RAIZ, 'js', 'config.js'), 'utf8');
    assert.match(texto, /:3001/);
    assert.match(texto, /:3002/);
    assert.match(texto, /:3003/);
    assert.doesNotMatch(texto, /password|secret|token|key/i);
  });
});
