const FUENTES = {
  k6: 'export const check = (...argumentos) => globalThis.__k6.check(...argumentos);',
  'k6/http': 'export default globalThis.__k6.http;',
  'k6/execution': 'export default globalThis.__k6.exec;',
  'k6/metrics': 'export const { Rate, Counter, Trend } = globalThis.__k6;',
};
const PREFIJO = 'k6-falso:';

export async function resolve(especificador, contexto, siguiente) {
  if (Object.hasOwn(FUENTES, especificador)) return { url: `${PREFIJO}${especificador}`, shortCircuit: true };
  return siguiente(especificador, contexto);
}

export async function load(url, contexto, siguiente) {
  if (url.startsWith(PREFIJO)) return { format: 'module', source: FUENTES[url.slice(PREFIJO.length)], shortCircuit: true };
  return siguiente(url, contexto);
}
