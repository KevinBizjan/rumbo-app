/**
 * @typedef {import('../chofer.js').Chofer} Chofer
 */

/**
 * Persistencia del perfil operativo de los choferes. Comparten id con el usuario de identity.
 * @typedef {object} RepositorioChoferes
 * @property {(usuarioId: string) => Promise<Chofer | null>} buscarPorId  Lectura sin bloqueo.
 * @property {(usuarioId: string) => Promise<Chofer | null>} bloquearPorId
 *   Dentro de una UnidadDeTrabajo retiene la fila hasta que termina la transacción.
 * @property {(usuarioIds: string[]) => Promise<Chofer[]>} buscarDisponibles
 *   Los choferes habilitados que se declararon disponibles entre los ids dados. Lectura sin bloqueo.
 * @property {(filtro: { habilitado: boolean | null }) => Promise<Chofer[]>} listar
 *   Todos los choferes, o solo los habilitados o no habilitados según `habilitado`, ordenados por nombre y luego
 *   por id. Lectura sin bloqueo.
 * @property {(perfil: { usuarioId: string, nombre: string, patente: string, modelo: string, ahora: Date }) => Promise<Chofer>} guardarPerfil
 *   Crea el chofer (habilitado y disponible en false) o actualiza solo nombre, patente y modelo. Nunca toca
 *   habilitado ni disponible, así guardar el perfil no pisa una habilitación concedida entre medio.
 * @property {(chofer: Chofer) => Promise<Chofer>} guardar
 *   Escribe solo habilitado y disponible de un chofer que existe; el perfil lo escribe únicamente guardarPerfil.
 *   Con columnas disjuntas, un escritor no puede pisar lo del otro. Se usa tras bloquearPorId.
 *   Si no existe lanza NO_ENCONTRADO.
 */

export {};
