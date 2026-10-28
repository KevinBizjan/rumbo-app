import { puntoAleatorio } from './geografia.js';
import { dormir, repetir } from './espera.js';

const RADIO_VARIACION_M = 50;
const DEMORA_ACEPTAR_MS = { minimo: 500, maximo: 1500 };
const DEMORA_ENTRE_PASOS_MS = 400;
const PASOS_DEL_VIAJE = ['en-camino', 'iniciar'];

// Un chofer simulado hace lo que haría la app: publica su ubicación, mira sus ofertas, acepta y recorre el viaje.
export function crearChofer({ id, token, posicion, urls, pedir, registro, intervaloMs, senal, azar = Math.random }) {
  let ocupado = false;

  const publicarUbicacion = async () => {
    const cuerpo = puntoAleatorio(posicion, RADIO_VARIACION_M, azar);
    await pedir('ubicacion', { url: `${urls.location}/ubicaciones`, metodo: 'POST', token, cuerpo });
  };

  const mirarOfertas = async () => {
    if (ocupado) return;
    const { estado, cuerpo } = await pedir('ofertas', { url: `${urls.trips}/choferes/yo/ofertas`, token });
    if (estado !== 200 || cuerpo.items.length === 0) return;
    ocupado = true;
    try {
      await atender(cuerpo.items[0].viajeId);
    } finally {
      ocupado = false;
    }
  };

  async function atender(viajeId) {
    const demora = DEMORA_ACEPTAR_MS.minimo + azar() * (DEMORA_ACEPTAR_MS.maximo - DEMORA_ACEPTAR_MS.minimo);
    await dormir(demora, senal);
    const aceptada = await accionDelViaje('aceptar', viajeId);
    if (aceptada.estado !== 200) return;
    registro.contar('viajes_aceptados');
    for (const paso of PASOS_DEL_VIAJE) {
      await dormir(DEMORA_ENTRE_PASOS_MS, senal);
      await accionDelViaje(paso, viajeId);
    }
    await dormir(DEMORA_ENTRE_PASOS_MS, senal);
    const finalizada = await accionDelViaje('finalizar', viajeId);
    if (finalizada.estado === 200) registro.contar('viajes_finalizados');
  }

  const accionDelViaje = (accion, viajeId) => pedir(accion, {
    url: `${urls.trips}/viajes/${viajeId}/${accion}`,
    metodo: 'POST',
    token,
    conClave: accion === 'aceptar' || accion === 'finalizar',
  });

  return {
    id,
    correr: () => Promise.all([
      repetir({ cadaMs: intervaloMs, accion: publicarUbicacion, senal, azar }),
      repetir({ cadaMs: intervaloMs, accion: mirarOfertas, senal, azar }),
    ]),
  };
}
