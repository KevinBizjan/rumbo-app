import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as esperar } from 'node:timers/promises';
import { cargarConfig } from '@rumbo/shared/config.js';
import { prepararBaseDeTest } from '@rumbo/shared/db.js';
import { crearLogger } from '@rumbo/shared/logger.js';
import { Oferta } from '../src/dominio/oferta.js';
import { Viaje } from '../src/dominio/viaje.js';
import { carpetaMigraciones, componer } from '../src/composicion.js';
import { esquemaConfig } from '../src/config.js';
import { crearRepositorioChoferesPg } from '../src/infra/db/repositorio-choferes-pg.js';
import { crearRepositorioOfertasPg } from '../src/infra/db/repositorio-ofertas-pg.js';
import { crearRepositorioParametrosPg } from '../src/infra/db/repositorio-parametros-pg.js';
import { crearRepositorioViajesPg } from '../src/infra/db/repositorio-viajes-pg.js';
import { crearRepositorioZonasPg } from '../src/infra/db/repositorio-zonas-pg.js';
import { crearClienteUbicacionesMemoria } from '../src/infra/memoria/cliente-ubicaciones-memoria.js';

export const CENTRO = { lat: -27.4512, lng: -58.9867 };
export const CERCA = { lat: -27.4612, lng: -58.9767 };
export const LEJOS = { lat: -26.0, lng: -58.9867 };
export const MUY_LEJOS_DEL_CENTRO = { lat: -27.1, lng: -58.9867 };

export const USUARIOS = {
  pasajeroA: { id: '00000000-0000-4000-8000-000000000011', rol: 'pasajero' },
  pasajeroB: { id: '00000000-0000-4000-8000-000000000012', rol: 'pasajero' },
  choferA: { id: '00000000-0000-4000-8000-000000000021', rol: 'chofer' },
  choferB: { id: '00000000-0000-4000-8000-000000000022', rol: 'chofer' },
  operador: { id: '00000000-0000-4000-8000-000000000002', rol: 'operador' },
  admin: { id: '00000000-0000-4000-8000-000000000001', rol: 'administrador' },
};

const TARIFA = { baseCent: 150000, porKmCent: 90000, porMinCent: 15000, minimaCent: 200000, distanciaMaxM: 50000 };
const ZONA = { id: '00000000-0000-4000-8000-000000000101', nombre: 'Resistencia', centro: CENTRO, radioM: 15000, activa: true };
const TABLAS = 'cobros, notificaciones, ofertas, viajes, choferes, zonas, parametros_tarifa, idempotencia';

export function firmarToken({ id, rol }, { secreto = process.env.JWT_SECRET, expiraEnS = 300 } = {}) {
  const codificar = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  const cabecera = codificar({ alg: 'HS256', typ: 'JWT' });
  const carga = codificar({ sub: id, rol, iat: ahora, exp: ahora + expiraEnS });
  const firma = createHmac('sha256', secreto).update(`${cabecera}.${carga}`).digest('base64url');
  return `${cabecera}.${carga}.${firma}`;
}

export function tokenDe(usuario) {
  return firmarToken(usuario);
}

export async function levantarTrips({ externos = {}, variables = {} } = {}) {
  const config = cargarConfig(esquemaConfig, {
    ...process.env,
    TRIPS_DATABASE_URL: process.env.TRIPS_TEST_DATABASE_URL,
    ...variables,
  });
  const base = await prepararBaseDeTest(config.urlBase, carpetaMigraciones);
  const lineasDeLog = [];
  const logger = crearLogger({ nivel: 'debug', escribir: (linea) => lineasDeLog.push(linea) });
  // Por defecto las ubicaciones son un falso: los tests de trips no dependen de que location esté corriendo.
  const { app, workers, storeIdempotencia, alCerrar } = componer({
    config,
    logger,
    externos: { ubicaciones: crearClienteUbicacionesMemoria(), ...externos },
  });
  const servidor = app.listen(0);
  await once(servidor, 'listening');

  return {
    url: `http://localhost:${servidor.address().port}`,
    base,
    config,
    lineasDeLog,
    workers,
    storeIdempotencia,
    async vaciar() {
      await base.query(`TRUNCATE ${TABLAS}`);
      lineasDeLog.length = 0;
    },
    async reiniciar() {
      await base.query(`TRUNCATE ${TABLAS}`);
      await crearRepositorioParametrosPg(base).guardar(TARIFA);
      await crearRepositorioZonasPg(base).guardar(ZONA);
      lineasDeLog.length = 0;
    },
    async cerrar() {
      await new Promise((resolve) => servidor.close(resolve));
      await alCerrar();
      await base.end();
    },
  };
}

export function crearCliente(url) {
  return {
    // Cada POST lleva una Idempotency-Key nueva salvo que el test pase la suya o pida `sinClave`.
    async pedir(metodo, ruta, { token, cuerpo, encabezados = {}, sinClave = false } = {}) {
      const enviaCuerpo = cuerpo !== undefined;
      const respuesta = await fetch(`${url}${ruta}`, {
        method: metodo,
        headers: {
          ...(enviaCuerpo && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(metodo === 'POST' && !sinClave && { 'Idempotency-Key': randomUUID() }),
          ...encabezados,
        },
        body: !enviaCuerpo ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
      });
      const texto = await respuesta.text();
      return { estado: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null, texto, encabezados: respuesta.headers };
    },
  };
}

export async function sembrarChofer(base, { id, habilitado = true, disponible = false } = {}) {
  const choferes = crearRepositorioChoferesPg(base);
  const perfil = await choferes.guardarPerfil({ usuarioId: id, nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios', ahora: new Date() });
  perfil.habilitado = habilitado;
  perfil.disponible = disponible;
  return choferes.guardar(perfil);
}

export async function sembrarViaje(base, { pasajeroId = USUARIOS.pasajeroA.id, choferId = null, hasta = 'solicitado' } = {}) {
  const ahora = new Date();
  const viaje = Viaje.solicitar({
    pasajeroId,
    origen: CENTRO,
    destino: CERCA,
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
    ahora,
  });
  const avances = ['asignado', 'chofer_en_camino', 'en_curso'];
  const nivel = avances.indexOf(hasta);
  if (nivel >= 0) viaje.asignar({ chofer: { usuarioId: choferId, habilitado: true }, margenMin: 10, ahora });
  if (nivel >= 1) viaje.marcarEnCamino({ ahora });
  if (nivel >= 2) viaje.iniciar({ ahora });
  return crearRepositorioViajesPg(base).crear(viaje);
}

export function ubicarChofer(ubicaciones, choferId, distancia = 1) {
  ubicaciones.fijarPosicion(choferId, { lat: CENTRO.lat + distancia * 0.001, lng: CENTRO.lng, actualizadoEn: new Date() });
}

export async function sembrarOferta(base, { viajeId, choferId, orden = 1, oleada = 1, estado = 'pendiente', venceEn } = {}) {
  const ahora = new Date();
  const oferta = new Oferta({
    id: randomUUID(),
    viajeId,
    choferId,
    orden,
    oleada,
    estado,
    venceEn: venceEn === undefined ? new Date(ahora.getTime() + 60_000) : venceEn,
    creadoEn: ahora,
    respondidaEn: null,
  });
  await crearRepositorioOfertasPg(base).crear(oferta);
  return oferta;
}

export async function esperarHasta(condicion, { limiteMs = 5000, cadaMs = 10 } = {}) {
  const limite = Date.now() + limiteMs;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error('La condición no se cumplió a tiempo');
    await esperar(cadaMs);
  }
}
