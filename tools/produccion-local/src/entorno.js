const MARCADOR_DE_SECRETO = /GENERAR/g;

export function armarEntorno({ plantilla, generarSecreto, puerto }) {
  const fijos = {
    REGISTRO: 'local',
    TAG: 'local',
    PUERTO_HTTP: String(puerto),
    PUERTO_HTTPS: '8443',
    MODO_DEMO: 'true',
    CORS_ORIGENES: `http://localhost:${puerto}`,
  };
  return plantilla
    .replace(MARCADOR_DE_SECRETO, () => generarSecreto())
    .split(/\r?\n/)
    .map((linea) => fijarValor(linea, fijos))
    .join('\n');
}

function fijarValor(linea, fijos) {
  const [nombre] = linea.split('=', 1);
  return Object.hasOwn(fijos, nombre) ? `${nombre}=${fijos[nombre]}` : linea;
}

export function leerValor(entorno, nombre) {
  const coincidencia = entorno.match(new RegExp(`^${nombre}=(.*)$`, 'm'));
  return coincidencia ? coincidencia[1].trim() : '';
}

export function dominioDeNgrok(texto) {
  return /^[a-z0-9][a-z0-9.-]*\.ngrok[a-z-]*\.(app|dev|io)$/i.test(texto);
}
