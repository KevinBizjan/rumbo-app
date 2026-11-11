import { URL_BASE } from './datos.js';

export default async function comprobarQueElStackResponde() {
  const respuesta = await fetch(`${URL_BASE}/api/trips/ready`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (respuesta?.ok) return;
  throw new Error(`El stack no responde en ${URL_BASE}. Levantalo con "npm run produccion:local" o indicá otra dirección con E2E_URL.`);
}
