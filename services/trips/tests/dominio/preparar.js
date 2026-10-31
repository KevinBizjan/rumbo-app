import { crearAceptarOferta } from '../../src/dominio/casos-de-uso/aceptar-oferta.js';
import { crearAgendarViaje } from '../../src/dominio/casos-de-uso/agendar-viaje.js';
import { crearAutorizarEventos } from '../../src/dominio/casos-de-uso/autorizar-eventos.js';
import { crearCambiarDisponibilidad } from '../../src/dominio/casos-de-uso/cambiar-disponibilidad.js';
import { crearCambiarHabilitacion } from '../../src/dominio/casos-de-uso/cambiar-habilitacion.js';
import { crearCancelarViaje } from '../../src/dominio/casos-de-uso/cancelar-viaje.js';
import { crearEstimarViaje } from '../../src/dominio/casos-de-uso/estimar-viaje.js';
import { crearFinalizarViaje } from '../../src/dominio/casos-de-uso/finalizar-viaje.js';
import { crearGuardarPerfilChofer } from '../../src/dominio/casos-de-uso/guardar-perfil-chofer.js';
import { crearGuardarTarifa } from '../../src/dominio/casos-de-uso/guardar-tarifa.js';
import { crearGuardarZona } from '../../src/dominio/casos-de-uso/guardar-zona.js';
import { crearIniciarBusqueda } from '../../src/dominio/casos-de-uso/iniciar-busqueda.js';
import { crearIniciarBusquedaProgramados } from '../../src/dominio/casos-de-uso/iniciar-busqueda-programados.js';
import { crearIniciarViaje } from '../../src/dominio/casos-de-uso/iniciar-viaje.js';
import { crearListarChoferes } from '../../src/dominio/casos-de-uso/listar-choferes.js';
import { crearListarChoferesCercanos } from '../../src/dominio/casos-de-uso/listar-choferes-cercanos.js';
import { crearListarMisViajes } from '../../src/dominio/casos-de-uso/listar-mis-viajes.js';
import { crearListarNotificaciones } from '../../src/dominio/casos-de-uso/listar-notificaciones.js';
import { crearListarOfertasDelChofer } from '../../src/dominio/casos-de-uso/listar-ofertas-del-chofer.js';
import { crearListarViajesDelOperador } from '../../src/dominio/casos-de-uso/listar-viajes-del-operador.js';
import { crearListarViajesEnCurso } from '../../src/dominio/casos-de-uso/listar-viajes-en-curso.js';
import { crearListarZonas } from '../../src/dominio/casos-de-uso/listar-zonas.js';
import { crearListarZonasActivas } from '../../src/dominio/casos-de-uso/listar-zonas-activas.js';
import { crearMarcarEnCamino } from '../../src/dominio/casos-de-uso/marcar-en-camino.js';
import { crearObtenerPerfilChofer } from '../../src/dominio/casos-de-uso/obtener-perfil-chofer.js';
import { crearObtenerSeguimiento } from '../../src/dominio/casos-de-uso/obtener-seguimiento.js';
import { crearObtenerTarifa } from '../../src/dominio/casos-de-uso/obtener-tarifa.js';
import { crearObtenerViaje } from '../../src/dominio/casos-de-uso/obtener-viaje.js';
import { crearProcesarOfertasVencidas } from '../../src/dominio/casos-de-uso/procesar-ofertas-vencidas.js';
import { crearSolicitarViaje } from '../../src/dominio/casos-de-uso/solicitar-viaje.js';
import { Oferta } from '../../src/dominio/oferta.js';
import { Viaje } from '../../src/dominio/viaje.js';
import { crearClienteUbicacionesMemoria } from '../../src/infra/memoria/cliente-ubicaciones-memoria.js';
import { crearCobroMemoria } from '../../src/infra/memoria/cobro-memoria.js';
import { crearEventosMemoria } from '../../src/infra/memoria/eventos-memoria.js';
import { crearNotificadorMemoria } from '../../src/infra/memoria/notificador-memoria.js';
import { crearRelojManual } from '../../src/infra/memoria/reloj-manual.js';
import { crearRepositorioChoferesMemoria } from '../../src/infra/memoria/repositorio-choferes-memoria.js';
import { crearRepositorioOfertasMemoria } from '../../src/infra/memoria/repositorio-ofertas-memoria.js';
import { crearRepositorioParametrosMemoria } from '../../src/infra/memoria/repositorio-parametros-memoria.js';
import { crearRepositorioViajesMemoria } from '../../src/infra/memoria/repositorio-viajes-memoria.js';
import { crearRepositorioZonasMemoria } from '../../src/infra/memoria/repositorio-zonas-memoria.js';
import { crearRutaFija } from '../../src/infra/memoria/ruta-fija.js';
import { crearTablasMemoria } from '../../src/infra/memoria/tablas-memoria.js';
import { crearUowMemoria } from '../../src/infra/memoria/uow-memoria.js';

export const AHORA = new Date('2026-10-01T12:00:00.000Z');
export const MARGEN_MIN = 10;
export const PROGRAMACION = { antelacionMin: 30, minAnticipacionMin: 60, inicioAnticipacionMin: 15 };
export const BUSQUEDA = { radioM: 5000, candidatosMax: 15, oleadaTamano: 3, ofertaTtlS: 20, margenMin: MARGEN_MIN };
export const TARIFA = { baseCent: 150000, porKmCent: 90000, porMinCent: 15000, minimaCent: 200000, distanciaMaxM: 50000 };
export const CENTRO = { lat: -27.4512, lng: -58.9867 };
export const CERCA = { lat: -27.4612, lng: -58.9767 };
export const LEJOS = { lat: -26.0, lng: -58.9867 };
export const ZONA = { id: 'zona-resistencia', nombre: 'Resistencia', centro: CENTRO, radioM: 15000, activa: true };
export const PASAJERO = { id: 'pasajero-1', rol: 'pasajero' };
export const OTRO_PASAJERO = { id: 'pasajero-2', rol: 'pasajero' };
export const CHOFER = { id: 'chofer-1', rol: 'chofer' };
export const OTRO_CHOFER = { id: 'chofer-2', rol: 'chofer' };
export const OPERADOR = { id: 'operador-1', rol: 'operador' };
export const ADMINISTRADOR = { id: 'admin-1', rol: 'administrador' };

export function prepararDominio({ ruta = crearRutaFija(), zonas = [ZONA], tarifa = TARIFA, busqueda = BUSQUEDA, programacion = PROGRAMACION } = {}) {
  const tablas = crearTablasMemoria();
  const viajes = crearRepositorioViajesMemoria(tablas);
  const choferes = crearRepositorioChoferesMemoria(tablas);
  const ofertas = crearRepositorioOfertasMemoria(tablas);
  const repositorioZonas = crearRepositorioZonasMemoria(zonas);
  const parametros = crearRepositorioParametrosMemoria(tarifa);
  const uow = crearUowMemoria(tablas);
  const reloj = crearRelojManual(AHORA);
  const ubicaciones = crearClienteUbicacionesMemoria();
  const pasarela = crearCobroMemoria();
  const notificador = crearNotificadorMemoria({ reloj });
  const eventos = crearEventosMemoria();
  const estimarViaje = crearEstimarViaje({ zonas: repositorioZonas, parametros, ruta });
  const iniciarBusqueda = crearIniciarBusqueda({ ubicaciones, choferes, viajes, busqueda });
  const listarViajesEnCurso = crearListarViajesEnCurso({ viajes });

  return {
    tablas, viajes, choferes, ofertas, zonas: repositorioZonas, parametros, uow, reloj, ubicaciones, pasarela, notificador, eventos,
    estimarViaje,
    iniciarBusqueda,
    solicitarViaje: crearSolicitarViaje({ estimarViaje, iniciarBusqueda, uow, reloj }),
    aceptarOferta: crearAceptarOferta({ uow, notificador, eventos, reloj, margenMin: busqueda.margenMin }),
    listarOfertasDelChofer: crearListarOfertasDelChofer({ ofertas, viajes, reloj }),
    procesarOfertasVencidas: crearProcesarOfertasVencidas({ uow, notificador, eventos, reloj, ofertaTtlS: busqueda.ofertaTtlS }),
    obtenerViaje: crearObtenerViaje({ viajes, ofertas, reloj }),
    cancelarViaje: crearCancelarViaje({ uow, notificador, eventos, reloj }),
    marcarEnCamino: crearMarcarEnCamino({ uow, eventos, reloj, inicioAnticipacionMin: programacion.inicioAnticipacionMin }),
    agendarViaje: crearAgendarViaje({ estimarViaje, uow, reloj, programacion }),
    iniciarBusquedaProgramados: crearIniciarBusquedaProgramados({ uow, iniciarBusqueda, notificador, eventos, reloj }),
    listarNotificaciones: crearListarNotificaciones({ notificador }),
    iniciarViaje: crearIniciarViaje({ uow, eventos, reloj }),
    finalizarViaje: crearFinalizarViaje({ viajes, parametros, ubicaciones, pasarela, uow, eventos, reloj }),
    guardarPerfilChofer: crearGuardarPerfilChofer({ choferes, reloj }),
    obtenerPerfilChofer: crearObtenerPerfilChofer({ choferes }),
    cambiarDisponibilidad: crearCambiarDisponibilidad({ uow }),
    listarChoferes: crearListarChoferes({ choferes }),
    listarChoferesCercanos: crearListarChoferesCercanos({ ubicaciones, choferes, viajes, reloj, busqueda }),
    cambiarHabilitacion: crearCambiarHabilitacion({ uow }),
    obtenerTarifa: crearObtenerTarifa({ parametros }),
    guardarTarifa: crearGuardarTarifa({ parametros }),
    listarZonas: crearListarZonas({ zonas: repositorioZonas }),
    listarZonasActivas: crearListarZonasActivas({ zonas: repositorioZonas }),
    guardarZona: crearGuardarZona({ zonas: repositorioZonas }),
    listarViajesEnCurso,
    listarViajesDelOperador: crearListarViajesDelOperador({ listarViajesEnCurso, choferes, ubicaciones }),
    listarMisViajes: crearListarMisViajes({ viajes }),
    obtenerSeguimiento: crearObtenerSeguimiento({ viajes, choferes, ubicaciones }),
    autorizarEventos: crearAutorizarEventos({ viajes }),
  };
}

export async function sembrarChofer({ choferes, reloj }, { id = CHOFER.id, habilitado = true } = {}) {
  const perfil = await choferes.guardarPerfil({ usuarioId: id, nombre: 'Ana', patente: 'AB123CD', modelo: 'Etios', ahora: reloj.ahora() });
  if (!habilitado) return perfil;
  perfil.habilitado = true;
  return choferes.guardar(perfil);
}

const AVANCES = ['asignado', 'chofer_en_camino', 'en_curso'];

export async function sembrarViaje(dominio, { pasajeroId = PASAJERO.id, choferId = CHOFER.id, estado = 'solicitado' } = {}) {
  const ahora = dominio.reloj.ahora();
  const viaje = Viaje.solicitar({
    pasajeroId,
    origen: CENTRO,
    destino: CERCA,
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
    ahora,
  });
  const hasta = AVANCES.indexOf(estado);
  if (hasta >= 0) viaje.asignar({ chofer: { usuarioId: choferId, habilitado: true }, margenMin: MARGEN_MIN, ahora });
  if (hasta >= 1) viaje.marcarEnCamino({ ahora });
  if (hasta >= 2) viaje.iniciar({ ahora });
  return dominio.viajes.crear(viaje);
}

export async function sembrarCandidato(dominio, id, { distancia = 1, habilitado = true, disponible = true } = {}) {
  const chofer = await sembrarChofer(dominio, { id, habilitado });
  chofer.disponible = disponible;
  await dominio.choferes.guardar(chofer);
  const posicion = { lat: CENTRO.lat + distancia * 0.001, lng: CENTRO.lng, actualizadoEn: dominio.reloj.ahora() };
  dominio.ubicaciones.fijarPosicion(id, posicion);
}

export async function sembrarOferta(dominio, viaje, choferId, { estado = 'pendiente', oleada = 1, orden = 1, venceEn } = {}) {
  const ahora = dominio.reloj.ahora();
  const oferta = new Oferta({
    id: `oferta-${viaje.id}-${choferId}`,
    viajeId: viaje.id,
    choferId,
    orden,
    oleada,
    estado,
    venceEn: venceEn === undefined ? new Date(ahora.getTime() + BUSQUEDA.ofertaTtlS * 1000) : venceEn,
    creadoEn: ahora,
    respondidaEn: null,
  });
  await dominio.ofertas.crear(oferta);
  return oferta;
}

// Un viaje programado para dentro de `minutosHasta` minutos, con la búsqueda por empezar `antelacionMin` antes.
export async function sembrarProgramado(dominio, {
  pasajeroId = PASAJERO.id, choferId = CHOFER.id, minutosHasta = 120, estado = 'programado', origen = CENTRO, destino = CERCA,
} = {}) {
  const ahora = dominio.reloj.ahora();
  const viaje = Viaje.agendar({
    pasajeroId,
    origen,
    destino,
    estimacion: { distanciaM: 1800, duracionS: 216, precioEstimadoCent: 366000 },
    programadoPara: new Date(ahora.getTime() + minutosHasta * 60_000),
    antelacionMin: PROGRAMACION.antelacionMin,
    ahora,
  });
  if (estado === 'asignado') viaje.asignar({ chofer: { usuarioId: choferId, habilitado: true }, margenMin: MARGEN_MIN, ahora });
  return dominio.viajes.crear(viaje);
}
