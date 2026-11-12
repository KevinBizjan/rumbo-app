export const CHOFERES_CARRERA = 10;
export const PASAJEROS_CARRERA = 20;
export const USUARIOS_PREPARADOS = 3200;

const DESTINOS = ['desarrollo', 'produccion'];
const PERFILES = ['demo', 'carga', 'estres'];

const URLS_DE_DESARROLLO = {
  identity: 'http://localhost:3001',
  trips: 'http://localhost:3002',
  location: 'http://localhost:3003',
};
const URL_DE_PRODUCCION = 'http://localhost:8088';
const POSTGRES_DE_CARGA = '127.0.0.1:5433';

// Cada usuario atiende menos de 1 pedido por segundo: los límites de trips y location son de 60 por minuto por usuario.
const PERFILES_DE_TASA = {
  demo: {
    ejecutor: 'constant-arrival-rate',
    escalones: [{ tasa: 5, duracionS: 20 }],
    usuarios: 10,
    vus: { iniciales: 5, maximos: 30 },
    umbrales: { p95Ms: 800, erroresMax: 0.01 },
  },
  carga: {
    ejecutor: 'constant-arrival-rate',
    escalones: [{ tasa: 50, duracionS: 120 }],
    usuarios: 100,
    vus: { iniciales: 20, maximos: 150 },
    umbrales: { p95Ms: 400, erroresMax: 0.01 },
  },
  estres: {
    ejecutor: 'ramping-arrival-rate',
    escalones: [25, 50, 100, 200, 400, 800, 1600, 3200].map((tasa) => ({ tasa, duracionS: 40 })),
    usuarios: USUARIOS_PREPARADOS,
    vus: { iniciales: 400, maximos: 800 },
    umbrales: { p95Ms: 1000, erroresMax: 0.05 },
  },
};

const PERFILES_DE_CARRERA = {
  demo: { carreras: 10 },
  carga: { carreras: 100 },
};

export function leerConfig(entorno) {
  const destino = elegir(entorno, 'DESTINO', DESTINOS, 'desarrollo');
  const perfil = elegir(entorno, 'PERFIL', PERFILES, 'demo');
  return {
    destino,
    perfil,
    urls: urlsDelDestino(destino, entorno),
    tasa: PERFILES_DE_TASA[perfil],
    carrera: PERFILES_DE_CARRERA[perfil] ?? PERFILES_DE_CARRERA.carga,
  };
}

export function urlsDeBase(destino, entorno) {
  if (destino === 'produccion') {
    const usuario = encodeURIComponent(exigir(entorno, 'POSTGRES_USER'));
    const clave = encodeURIComponent(exigir(entorno, 'POSTGRES_PASSWORD'));
    const base = `postgres://${usuario}:${clave}@${POSTGRES_DE_CARGA}`;
    return { identity: `${base}/identity_db`, trips: `${base}/trips_db` };
  }
  return {
    identity: entorno.IDENTITY_DATABASE_URL ?? 'postgres://rumbo:rumbo@localhost:5432/identity_db',
    trips: entorno.TRIPS_DATABASE_URL ?? 'postgres://rumbo:rumbo@localhost:5432/trips_db',
  };
}

function elegir(entorno, nombre, validos, porDefecto) {
  const valor = entorno[nombre] ?? porDefecto;
  if (!validos.includes(valor)) throw new Error(`${nombre} tiene que ser ${validos.join(' o ')} y vale "${valor}"`);
  return valor;
}

function exigir(entorno, nombre) {
  if (!entorno[nombre]) throw new Error(`Falta la variable ${nombre}`);
  return entorno[nombre];
}

function urlsDelDestino(destino, entorno) {
  if (destino === 'produccion') {
    const base = (entorno.URL_PRODUCCION ?? URL_DE_PRODUCCION).replace(/\/+$/, '');
    return { identity: `${base}/api/identity`, trips: `${base}/api/trips`, location: `${base}/api/location` };
  }
  return {
    identity: entorno.URL_IDENTITY ?? URLS_DE_DESARROLLO.identity,
    trips: entorno.URL_TRIPS ?? URLS_DE_DESARROLLO.trips,
    location: entorno.URL_LOCATION ?? URLS_DE_DESARROLLO.location,
  };
}
