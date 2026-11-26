import path from 'node:path';

export function nombreDelServicio(variables = process.env, entrada = process.argv[1]) {
  if (variables.OTEL_SERVICE_NAME) return variables.OTEL_SERVICE_NAME;
  const partes = path.resolve(entrada ?? '').split(path.sep);
  const posicion = partes.lastIndexOf('services');
  return posicion >= 0 ? partes[posicion + 1] : undefined;
}
