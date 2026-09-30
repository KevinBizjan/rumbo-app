# Entorno de ataque (hoja para el grupo atacante)

Se completa en la semana 10 (`docs/modulos/cierre.md` C1) y se entrega junto con `docs/api.md` al grupo 1 y a la cátedra. Es lo único que se publica: el resto del repositorio no se comparte.

## Acceso

| Dato | Valor |
|---|---|
| Período | semana 11: del AAAA-MM-DD al AAAA-MM-DD |
| Host | `<host o IP>` |
| identity | `http://<host>:3001` |
| trips | `http://<host>:3002` |
| location | `http://<host>:3003` |
| Front mínimo | `http://<host>:8080` |
| Commit congelado | tag `congelado` (`<hash>`) |
| Contacto por caídas | `<nombre y medio de contacto>` |

Contrato de la API, formato de error y códigos: `docs/api.md` (adjunto).

## Usuarios de prueba

| Email | Rol | Contraseña |
|---|---|---|
| `admin@rumbo.test` | administrador | `Admin-2026-Rumbo` |
| `operador@rumbo.test` | operador | `Operador-2026-Rumbo` |
| `pasajero1@rumbo.test`, `pasajero2@rumbo.test` | pasajero | `Pasajero-2026-Rumbo` |
| `chofer1@rumbo.test` … `chofer4@rumbo.test` | chofer habilitado | `Chofer-2026-Rumbo` |
| `chofer5@rumbo.test` | chofer no habilitado | `Chofer-2026-Rumbo` |

El registro está abierto para pasajeros y choferes. Un chofer nuevo queda sin habilitar hasta que el administrador lo habilita.

## Datos útiles

- Las operaciones marcadas en `docs/api.md` exigen la cabecera `Idempotency-Key`.
- Zona de operación cargada: Resistencia, Chaco. Punto de referencia `lat -27.4512, lng -58.9867`.
- Un chofer recibe ofertas si está habilitado, disponible y envió su ubicación en los últimos segundos (`POST /ubicaciones`).

## Alcance

- En alcance: los cuatro puertos de la tabla, con los usuarios de prueba o con usuarios registrados por ustedes.
- Fuera de alcance: la máquina, la base de datos, el repositorio, nuestras cuentas y cualquier otro sistema de la red.
- Sin ataques de volumen. Si algo se cae o se pierden datos, avisen al contacto y a la cátedra.
