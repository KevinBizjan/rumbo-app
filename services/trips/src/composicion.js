import path from 'node:path';
import { crearPool } from '@rumbo/shared/db.js';
import { crearStoreIdempotenciaPg } from '@rumbo/shared/idempotencia-pg.js';
import { crearContadoresDeCache } from '@rumbo/shared/observabilidad.js';
import { crearAceptarOferta } from './dominio/casos-de-uso/aceptar-oferta.js';
import { crearAgendarViaje } from './dominio/casos-de-uso/agendar-viaje.js';
import { crearAutorizarEventos } from './dominio/casos-de-uso/autorizar-eventos.js';
import { crearCambiarDisponibilidad } from './dominio/casos-de-uso/cambiar-disponibilidad.js';
import { crearCambiarHabilitacion } from './dominio/casos-de-uso/cambiar-habilitacion.js';
import { crearCancelarViaje } from './dominio/casos-de-uso/cancelar-viaje.js';
import { crearEstimarViaje } from './dominio/casos-de-uso/estimar-viaje.js';
import { crearFinalizarViaje } from './dominio/casos-de-uso/finalizar-viaje.js';
import { crearGuardarPerfilChofer } from './dominio/casos-de-uso/guardar-perfil-chofer.js';
import { crearGuardarTarifa } from './dominio/casos-de-uso/guardar-tarifa.js';
import { crearGuardarZona } from './dominio/casos-de-uso/guardar-zona.js';
import { crearIniciarBusqueda } from './dominio/casos-de-uso/iniciar-busqueda.js';
import { crearIniciarBusquedaProgramados } from './dominio/casos-de-uso/iniciar-busqueda-programados.js';
import { crearIniciarViaje } from './dominio/casos-de-uso/iniciar-viaje.js';
import { crearListarChoferes } from './dominio/casos-de-uso/listar-choferes.js';
import { crearListarChoferesCercanos } from './dominio/casos-de-uso/listar-choferes-cercanos.js';
import { crearListarMisViajes } from './dominio/casos-de-uso/listar-mis-viajes.js';
import { crearListarNotificaciones } from './dominio/casos-de-uso/listar-notificaciones.js';
import { crearListarOfertasDelChofer } from './dominio/casos-de-uso/listar-ofertas-del-chofer.js';
import { crearListarViajesDelOperador } from './dominio/casos-de-uso/listar-viajes-del-operador.js';
import { crearListarViajesEnCurso } from './dominio/casos-de-uso/listar-viajes-en-curso.js';
import { crearListarZonas } from './dominio/casos-de-uso/listar-zonas.js';
import { crearListarZonasActivas } from './dominio/casos-de-uso/listar-zonas-activas.js';
import { crearMarcarEnCamino } from './dominio/casos-de-uso/marcar-en-camino.js';
import { crearObtenerPerfilChofer } from './dominio/casos-de-uso/obtener-perfil-chofer.js';
import { crearObtenerSeguimiento } from './dominio/casos-de-uso/obtener-seguimiento.js';
import { crearObtenerTarifa } from './dominio/casos-de-uso/obtener-tarifa.js';
import { crearObtenerViaje } from './dominio/casos-de-uso/obtener-viaje.js';
import { crearProcesarOfertasVencidas } from './dominio/casos-de-uso/procesar-ofertas-vencidas.js';
import { crearSolicitarViaje } from './dominio/casos-de-uso/solicitar-viaje.js';
import { crearRepositorioChoferesPg } from './infra/db/repositorio-choferes-pg.js';
import { crearRepositorioOfertasPg } from './infra/db/repositorio-ofertas-pg.js';
import { crearRepositorioParametrosPg } from './infra/db/repositorio-parametros-pg.js';
import { crearRepositorioViajesPg } from './infra/db/repositorio-viajes-pg.js';
import { crearRepositorioZonasPg } from './infra/db/repositorio-zonas-pg.js';
import { crearUowPg } from './infra/db/uow-pg.js';
import { crearWorkerOfertas } from './infra/db/worker-ofertas.js';
import { crearWorkerProgramados } from './infra/db/worker-programados.js';
import { crearClienteUbicacionesHttp } from './infra/externos/cliente-ubicaciones-http.js';
import { crearCobroSimulado } from './infra/externos/cobro-simulado.js';
import { crearEventosEmitter } from './infra/externos/eventos-emitter.js';
import { crearNotificadorPg } from './infra/externos/notificador-pg.js';
import { relojSistema } from './infra/externos/reloj-sistema.js';
import { crearRutaHaversine } from './infra/externos/ruta-haversine.js';
import { crearApp } from './infra/http/app.js';
import { crearCacheRedis } from './infra/redis/cache-redis.js';
import { crearRepositorioParametrosConCache } from './infra/redis/repositorio-parametros-cache.js';
import { crearRepositorioZonasConCache } from './infra/redis/repositorio-zonas-cache.js';

export const carpetaMigraciones = path.join(import.meta.dirname, 'infra', 'db', 'migraciones');

// `externos` permite a los tests reemplazar la pasarela, las ubicaciones, el notificador, la caché o el reloj sin tocar el resto.
export function componer({ config, logger, externos = {} }) {
  const pool = crearPool({ url: config.urlBase, logger });
  const reloj = externos.reloj ?? relojSistema;
  const viajes = crearRepositorioViajesPg(pool);
  const choferes = crearRepositorioChoferesPg(pool);
  const ofertas = crearRepositorioOfertasPg(pool);
  const cache = externos.cache ?? (config.urlRedis ? crearCacheRedis({ url: config.urlRedis, logger }) : null);
  const opcionesDeCache = { cache, ttlS: config.cacheTtlS, contadores: crearContadoresDeCache({ servicio: 'trips' }), logger };
  const parametrosPg = crearRepositorioParametrosPg(pool);
  const zonasPg = crearRepositorioZonasPg(pool);
  const parametros = cache ? crearRepositorioParametrosConCache({ base: parametrosPg, ...opcionesDeCache }) : parametrosPg;
  const zonas = cache ? crearRepositorioZonasConCache({ base: zonasPg, ...opcionesDeCache }) : zonasPg;
  const sinBloqueo = config.bloqueoViajes === 'off';
  if (sinBloqueo) logger.warn('BLOQUEO_VIAJES=off: los viajes se asignan sin bloqueo. Solo para medir la carrera, nunca en producción');
  const uow = crearUowPg(pool, { sinBloqueo });
  const ruta = crearRutaHaversine();
  const pasarela = externos.pasarela ?? crearCobroSimulado({ demoraMs: config.cobroDemoraMs });
  const notificador = externos.notificador ?? crearNotificadorPg({ pool, logger });
  const eventos = crearEventosEmitter();
  const ubicaciones = externos.ubicaciones ?? crearClienteUbicacionesHttp({
    urlBase: config.urlUbicaciones,
    claveInterna: config.claveInterna,
    timeoutMs: config.timeoutUbicacionesMs,
    logger,
  });

  const estimarViaje = crearEstimarViaje({ zonas, parametros, ruta });
  const busqueda = {
    radioM: config.radioBusquedaM,
    candidatosMax: config.candidatosMax,
    oleadaTamano: config.oleadaTamano,
    ofertaTtlS: config.ofertaTtlS,
    margenMin: config.margenVentanaMin,
  };
  const iniciarBusqueda = crearIniciarBusqueda({ ubicaciones, choferes, viajes, busqueda });
  const listarViajesEnCurso = crearListarViajesEnCurso({ viajes });
  const casosDeUso = {
    estimarViaje,
    solicitarViaje: crearSolicitarViaje({ estimarViaje, iniciarBusqueda, uow, reloj }),
    agendarViaje: crearAgendarViaje({ estimarViaje, uow, reloj, programacion: config.programacion }),
    iniciarBusquedaProgramados: crearIniciarBusquedaProgramados({ uow, iniciarBusqueda, notificador, eventos, reloj }),
    procesarOfertasVencidas: crearProcesarOfertasVencidas({ uow, notificador, eventos, reloj, ofertaTtlS: config.ofertaTtlS }),
    listarNotificaciones: crearListarNotificaciones({ notificador }),
    aceptarOferta: crearAceptarOferta({ uow, notificador, eventos, reloj, margenMin: config.margenVentanaMin }),
    listarOfertasDelChofer: crearListarOfertasDelChofer({ ofertas, viajes, reloj }),
    obtenerViaje: crearObtenerViaje({ viajes, ofertas, reloj }),
    cancelarViaje: crearCancelarViaje({ uow, notificador, eventos, reloj }),
    marcarEnCamino: crearMarcarEnCamino({ uow, eventos, reloj, inicioAnticipacionMin: config.programacion.inicioAnticipacionMin }),
    iniciarViaje: crearIniciarViaje({ uow, eventos, reloj }),
    finalizarViaje: crearFinalizarViaje({ viajes, parametros: parametrosPg, ubicaciones, pasarela, uow, eventos, reloj }),
    guardarPerfilChofer: crearGuardarPerfilChofer({ choferes, reloj }),
    obtenerPerfilChofer: crearObtenerPerfilChofer({ choferes }),
    cambiarDisponibilidad: crearCambiarDisponibilidad({ uow }),
    listarChoferes: crearListarChoferes({ choferes }),
    listarChoferesCercanos: crearListarChoferesCercanos({ ubicaciones, choferes, viajes, reloj, busqueda }),
    cambiarHabilitacion: crearCambiarHabilitacion({ uow }),
    obtenerTarifa: crearObtenerTarifa({ parametros: parametrosPg }),
    guardarTarifa: crearGuardarTarifa({ parametros }),
    listarZonas: crearListarZonas({ zonas }),
    listarZonasActivas: crearListarZonasActivas({ zonas }),
    guardarZona: crearGuardarZona({ zonas }),
    listarViajesEnCurso,
    listarViajesDelOperador: crearListarViajesDelOperador({ listarViajesEnCurso, choferes, ubicaciones }),
    listarMisViajes: crearListarMisViajes({ viajes }),
    obtenerSeguimiento: crearObtenerSeguimiento({ viajes, choferes, ubicaciones }),
    autorizarEventos: crearAutorizarEventos({ viajes }),
  };
  const enVivo = {
    eventos,
    posicionDe: (choferId) => ubicaciones.obtenerPosicion(choferId),
    intervaloPosicionMs: config.seguimientoIntervaloS * 1000,
  };

  const storeIdempotencia = crearStoreIdempotenciaPg(pool);
  const workers = [
    crearWorkerOfertas({ procesar: casosDeUso.procesarOfertasVencidas, intervaloMs: config.workerIntervaloMs, logger }),
    crearWorkerProgramados({ procesar: casosDeUso.iniciarBusquedaProgramados, intervaloMs: config.workerIntervaloMs, logger }),
  ];

  const app = crearApp({ pool, carpetaMigraciones, casosDeUso, storeIdempotencia, enVivo, config, logger });
  return {
    app,
    casosDeUso,
    workers,
    storeIdempotencia,
    async alCerrar() {
      await Promise.all(workers.map((worker) => worker.detener()));
      await cache?.cerrar?.();
      await pool.end();
    },
  };
}
