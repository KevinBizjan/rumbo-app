import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const IMPORT_ESTATICO = /\b(?:import|export)\b[^'"();]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
const CARGA_DINAMICA = /\b(?:import|require)\s*\([^)]*\)/g;

export async function buscarImportsProhibidos(carpetaDominio) {
  const prohibidos = [];
  for (const archivo of await listarArchivosJs(carpetaDominio)) {
    const codigo = sinComentarios(await readFile(archivo, 'utf8'));
    const relativo = path.relative(carpetaDominio, archivo).split(path.sep).join('/');
    for (const [, desde, soloEfecto] of codigo.matchAll(IMPORT_ESTATICO)) {
      const importa = desde ?? soloEfecto;
      if (!esPermitido(importa, archivo, carpetaDominio)) prohibidos.push({ archivo: relativo, importa });
    }
    for (const [carga] of codigo.matchAll(CARGA_DINAMICA)) prohibidos.push({ archivo: relativo, importa: carga });
  }
  return prohibidos;
}

async function listarArchivosJs(carpeta) {
  const nombres = await readdir(carpeta, { recursive: true });
  return nombres.filter((nombre) => nombre.endsWith('.js')).sort().map((nombre) => path.join(carpeta, nombre));
}

// Los contratos JSDoc usan import('…') en comentarios para tipos; no cargan nada.
function sinComentarios(codigo) {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function esPermitido(importa, archivo, carpetaDominio) {
  if (importa === 'node:crypto') return true;
  if (!importa.startsWith('./') && !importa.startsWith('../')) return false;
  return path.resolve(path.dirname(archivo), importa).startsWith(carpetaDominio + path.sep);
}
