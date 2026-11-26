import { crearRepositorioChoferesPg } from './repositorio-choferes-pg.js';
import { crearRepositorioOfertasPg } from './repositorio-ofertas-pg.js';
import { crearRepositorioViajesPg } from './repositorio-viajes-pg.js';

export function crearUowPg(pool, { sinBloqueo = false } = {}) {
  return {
    async ejecutar(trabajo) {
      const cliente = await pool.connect();
      let rollbackFallo = false;
      try {
        await cliente.query('BEGIN');
        const resultado = await trabajo({
          viajes: crearRepositorioViajesPg(cliente, { sinBloqueo }),
          choferes: crearRepositorioChoferesPg(cliente),
          ofertas: crearRepositorioOfertasPg(cliente),
        });
        await cliente.query('COMMIT');
        return resultado;
      } catch (error) {
        rollbackFallo = !(await cliente.query('ROLLBACK').then(() => true, () => false));
        throw error;
      } finally {
        // Una conexión que no pudo hacer ROLLBACK queda en estado dudoso: se descarta en vez de volver al pool.
        cliente.release(rollbackFallo);
      }
    },
  };
}
