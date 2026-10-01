import { crearLogger } from './logger.js';

export function cargarConfig(esquema, env) {
  const resultado = esquema.safeParse(env);
  if (resultado.success) return resultado.data;
  const logger = crearLogger();
  for (const problema of resultado.error.issues) {
    const variable = problema.path.join('.');
    logger.error('Variable de entorno faltante o inválida', {
      variable,
      detalle: env[variable] === undefined ? 'falta' : problema.message,
    });
  }
  process.exit(1);
}
