/**
 * @typedef {import('../viaje.js').Viaje} Viaje
 *
 * @typedef {object} Cobro
 * @property {string} id  uuid
 * @property {string} viajeId
 * @property {number} montoCent  entero
 * @property {'aprobado' | 'rechazado'} estado
 * @property {string} referencia
 * @property {Date} creadoEn
 */

/**
 * Persistencia de los viajes y de su cobro (uno por viaje).
 * @typedef {object} RepositorioViajes
 * @property {(viaje: Viaje) => Promise<Viaje>} crear
 *   Inserta el viaje y devuelve lo guardado. Si el chofer ya tiene un viaje activo o una ventana
 *   solapada lanza ErrorDeDominio con codigo CHOFER_OCUPADO.
 * @property {(id: string) => Promise<Viaje | null>} buscarPorId  Lectura sin bloqueo.
 * @property {(id: string) => Promise<Viaje | null>} bloquearPorId
 *   Dentro de una UnidadDeTrabajo retiene la fila hasta que termina la transacción (SELECT ... FOR UPDATE).
 * @property {(viaje: Viaje) => Promise<Viaje>} guardar
 *   Actualiza el viaje solo si su `version` sigue siendo la guardada, la incrementa y devuelve lo guardado.
 *   Si el viaje cambió o no existe lanza VIAJE_NO_DISPONIBLE; si el chofer queda con dos viajes activos o
 *   con ventanas solapadas, CHOFER_OCUPADO.
 * @property {(consulta: { choferIds: string[], ventana: { inicio: Date, fin: Date }, incluirActivosAhora?: boolean }) => Promise<string[]>} buscarChoferesOcupados
 *   Ids, sin repetir, de los choferes con algún viaje activo (asignado, en camino o en curso) cuya ventana se solapa
 *   con `ventana`. Con `incluirActivosAhora` (por defecto true) cuentan además los que están ocupados en este momento
 *   (en camino, en curso o asignado inmediato) aunque su ventana no se solape: es lo que corresponde a un viaje
 *   inmediato. Un viaje programado lo pasa en false, así un chofer que termina antes de la hora pedida puede tomarlo.
 *   Lectura sin bloqueo: es una pista y la decisión se toma bajo bloqueo.
 * @property {(consulta: { ahora: Date, limite: number }) => Promise<Viaje[]>} bloquearProgramadosParaBuscar
 *   Viajes programados cuya `busquedaDesde` es `ahora` o anterior y todavía no tienen `busquedaIniciadaEn`, hasta
 *   `limite`, ordenados por id y bloqueados (FOR UPDATE SKIP LOCKED): los que otro tiene bloqueados se saltean.
 * @property {(consulta: { ahora: Date, limite: number }) => Promise<Viaje[]>} bloquearConOfertasVencidas
 *   Viajes solicitados o programados con alguna oferta pendiente cuyo vencimiento es `ahora` o anterior, hasta
 *   `limite`, ordenados por id y bloqueados (FOR UPDATE SKIP LOCKED): los que otro tiene bloqueados se saltean.
 * @property {(consulta: { usuarioId: string, rol: 'pasajero' | 'chofer', estado: string | null, limite: number, despuesDe: { creadoEn: Date, id: string } | null }) => Promise<Viaje[]>} listarDelUsuario
 *   Los viajes propios: los que pidió el pasajero o los que tiene asignados el chofer (no los que solo se le
 *   ofrecieron). Del más nuevo al más viejo (`creadoEn` y `id` descendentes), hasta `limite`, opcionalmente solo
 *   de un `estado`. `despuesDe` es el cursor: devuelve los que vienen estrictamente después de ese (creadoEn, id),
 *   así una página no se corre aunque entren viajes nuevos. Lectura sin bloqueo.
 * @property {(consulta: { estado: string | null, limite: number }) => Promise<Viaje[]>} listarNoTerminales
 *   Los viajes que todavía no llegaron a un estado terminal, opcionalmente de un `estado`, del más nuevo al más
 *   viejo y hasta `limite`. Lectura sin bloqueo.
 * @property {(cobro: Cobro) => Promise<void>} registrarCobro  Falla si el viaje ya tiene un cobro.
 * @property {(viajeId: string) => Promise<Cobro | null>} buscarCobro
 */

export {};
