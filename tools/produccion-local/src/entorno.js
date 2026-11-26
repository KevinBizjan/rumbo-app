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

// Toda la carga sale de una sola IP: con el límite de login por defecto, el setup de K6 se cortaría.
const LOGIN_LIMITE_DE_CARGA = '5000';
// Tiene que coincidir con CHOFERES_CARRERA de k6/config.js: la oleada ofrece el viaje a todos los choferes que compiten.
export const CHOFERES_EN_CARRERA = 10;

export function fijarValoresDeCarga(entorno, { puerto, choferesEnCarrera = CHOFERES_EN_CARRERA }) {
  const fijos = {
    PUERTO_HTTP: String(puerto),
    CORS_ORIGENES: `http://localhost:${puerto}`,
    URL_TESELAS: '',
    LOGIN_LIMITE: LOGIN_LIMITE_DE_CARGA,
    OLEADA_TAMANO: String(choferesEnCarrera),
  };
  const lineas = entorno.split(/\r?\n/).filter((linea, posicion, todas) => linea !== '' || posicion < todas.length - 1);
  const fijadas = lineas.map((linea) => fijarValor(linea, fijos));
  const agregadas = Object.keys(fijos).filter((nombre) => !lineas.some((linea) => linea.startsWith(`${nombre}=`)));
  return [...fijadas, ...agregadas.map((nombre) => `${nombre}=${fijos[nombre]}`), ''].join('\n');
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
