import http from 'k6/http';
import { CLAVE_DE_CARGA, emailDeUsuario, idDeUsuario } from './identidades.js';

const LOGINS_POR_TANDA = 50;

function pedidoDeLogin(urlIdentity, tipo, numero) {
  const cuerpo = JSON.stringify({ email: emailDeUsuario(tipo, numero), password: CLAVE_DE_CARGA });
  return ['POST', `${urlIdentity}/auth/login`, cuerpo, { headers: { 'Content-Type': 'application/json' }, tags: { fase: 'setup' } }];
}

// Un login por usuario en el setup: el límite por IP (LOGIN_LIMITE) tiene que alcanzar para todos.
export function iniciarSesiones(urlIdentity, tipo, cantidad) {
  const sesiones = [];
  for (let desde = 1; desde <= cantidad; desde += LOGINS_POR_TANDA) {
    const hasta = Math.min(desde + LOGINS_POR_TANDA - 1, cantidad);
    const numeros = Array.from({ length: hasta - desde + 1 }, (_, posicion) => desde + posicion);
    const respuestas = http.batch(numeros.map((numero) => pedidoDeLogin(urlIdentity, tipo, numero)));
    respuestas.forEach((respuesta, posicion) => {
      if (respuesta.status !== 200) {
        throw new Error(`Login de ${emailDeUsuario(tipo, numeros[posicion])} respondió ${respuesta.status}: ${respuesta.body}. ¿Corriste node k6/preparar.js y subiste LOGIN_LIMITE?`);
      }
      sesiones.push({ id: idDeUsuario(tipo, numeros[posicion]), token: respuesta.json('token') });
    });
  }
  return sesiones;
}
