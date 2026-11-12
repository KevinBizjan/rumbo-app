# Despliegue

Cómo publicar Rumbo en un servidor, actualizarlo, volver atrás y respaldarlo. La decisión está en el [ADR 0021](adr/0021-despliegue-con-compose-caddy-y-cd-por-ssh.md). Todo lo del despliegue vive en [`despliegue/`](../despliegue).

## Qué se despliega

```
Internet ──► Caddy (único puerto público)
              ├─ /                     → frontend (nginx con el front construido)
              ├─ /api/identity/*       → identity:3001
              ├─ /api/trips/*          → trips:3002   (SSE sin buffer)
              ├─ /api/location/*       → location:3003
              └─ /api/*/metricas, /api/*/interno → 404 (nunca salen)
red interna: postgres (identity_db, trips_db, location_db) · redis (con clave)
```

Dos imágenes: `rumbo-backend` (los tres servicios, cada uno con su `command`) y `rumbo-frontend`. Se publican en `ghcr.io/<dueño>/` con el commit como tag.

## Requisitos del servidor

Linux con Docker y el plugin de Compose, y los puertos 80 y 443 abiertos. Con un dominio apuntando al servidor, Caddy consigue el certificado solo; sin dominio sirve HTTP.

## Primera vez

1. Crear la carpeta y copiar `despliegue/` (el CD lo hace solo; a mano, con `scp -r despliegue usuario@servidor:rumbo`).
2. En el servidor: `cp .env.produccion.example .env` y completar. Cada `GENERAR` se reemplaza por un valor propio:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Variables que importan: `REGISTRO` (de dónde se bajan las imágenes), `DIRECCION_PUBLICA` (`:80` o el dominio), `CORS_ORIGENES` (el origen público tal como lo escribe el navegador), `MODO_DEMO` y `URL_TESELAS` (servidor de las teselas del mapa de calles; por defecto OpenStreetMap, vacía lo apaga y queda el plano sin calles).
3. Publicar la primera versión; `--datos-de-prueba` carga los usuarios de prueba (solo en un servidor de demostración):

   ```bash
   ./actualizar.sh <tag> --datos-de-prueba
   ```

## Actualizar y volver atrás

```bash
./actualizar.sh <tag>
```

Baja las imágenes, migra las tres bases con la versión nueva, reemplaza los servicios esperando que queden sanos y comprueba `/ready`. Si algo falla, deja el `TAG` anterior y vuelve a levantarlo. Para volver a mano a una versión: `./actualizar.sh <tag anterior>`. Hay unos segundos de corte mientras se reemplazan los contenedores.

## Despliegue continuo (GitHub Actions)

`.github/workflows/cd.yml` corre cuando el CI de `main` termina en verde, o a mano en Actions > CD > Run workflow.

| Paso | Qué hace |
|---|---|
| `imagenes` | Construye y sube las dos imágenes con el commit como tag |
| `desplegar` | Copia `despliegue/` al servidor por SSH y corre `actualizar.sh`. Solo si `DESPLIEGUE_AUTOMATICO` vale `true` (el manual siempre corre) |
| `humo` | Corre `npm run humo` contra la URL pública |

Configuración en Settings > Secrets and variables > Actions:

| Nombre | Tipo | Para qué |
|---|---|---|
| `SSH_HOST`, `SSH_USUARIO`, `SSH_CLAVE_PRIVADA` | secreto | Conexión al servidor |
| `SSH_KNOWN_HOSTS` | secreto | Huella del servidor: `ssh-keyscan -p <puerto> <host>` desde tu máquina |
| `SSH_PUERTO` | secreto (opcional) | Por defecto 22 |
| `GHCR_USUARIO`, `GHCR_TOKEN` | secreto (opcional) | Para que el servidor baje imágenes privadas. Alternativa: hacer públicos los paquetes |
| `HUMO_USUARIO`, `HUMO_CLAVE` | secreto (opcional) | Usuario con el que `humo` prueba el login |
| `URL_PUBLICA` | variable | Dirección pública, por ejemplo `https://rumbo.ejemplo.com` |
| `DESPLIEGUE_AUTOMATICO` | variable | `true` para desplegar solo en cada merge a `main` |
| `CARPETA_DESPLIEGUE` | variable (opcional) | Carpeta en el servidor; por defecto `rumbo` |
| `MODO_DEMO` | variable (opcional) | `true` si el servidor muestra las demos: `humo` deja de exigir que estén apagadas |

El CI además construye las imágenes de producción, levanta el stack con secretos descartables y corre `humo` y las pruebas end-to-end de Playwright (`docs/pruebas-e2e.md`) en cada pull request; para esas pruebas el `.env` descartable lleva `LOGIN_LIMITE=100` y `URL_TESELAS=` vacía.

## Comprobación de humo

```bash
npm run humo -- --url https://rumbo.ejemplo.com --usuario pasajero1@rumbo.test --clave <clave> --sin-demo
```

Comprueba el front, `/health` y `/ready` de los tres servicios, que `metricas` e `interno` no salgan por el proxy, las cabeceras de seguridad y un login real seguido de una consulta a otro servicio. Termina con código distinto de 0 si algo falla. Sin `--usuario` omite el login; sin `--sin-demo` no exige que las demos estén apagadas.

## Respaldos

```bash
./respaldar.sh
./restaurar.sh respaldos/<carpeta> trips_db
```

`respaldar.sh` hace `pg_dump` de las tres bases en `respaldos/AAAA-MM-DD-HHMM/` y borra las de más de 14 días. Para que corra cada noche: `0 3 * * * cd ~/rumbo && ./respaldar.sh >> respaldos/respaldar.log 2>&1`. Los respaldos quedan en el mismo servidor: conviene copiarlos afuera. `restaurar.sh` reemplaza la base: parar antes el servicio que la usa.

## Publicar desde una notebook

Sin servidor: el mismo stack de producción corre en cualquier notebook con Docker, y un túnel de ngrok le da una dirección pública con HTTPS mientras la notebook esté encendida. Sirve para la presentación y funciona igual en otra notebook (hace falta el repositorio, Docker y, la primera vez, internet para bajar las imágenes base).

```bash
npm ci
npm run produccion:local
```

Arma `despliegue/.env` con secretos nuevos (si ya existe lo conserva), construye las imágenes, migra, carga los usuarios de prueba, levanta todo y corre la comprobación de humo. Queda en `http://localhost:8080` (`-- --puerto 8088` para otro puerto) con las demos encendidas. Las imágenes construidas quedan en caché: para presentar sin internet, correrlo una vez antes.

```bash
npm run produccion:bajar                # apaga y conserva los datos
npm run produccion:local -- --borrar    # apaga, borra los datos y el .env
```

### Con una dirección pública (ngrok)

1. Crear una cuenta gratuita en ngrok.com. En el panel, *Domains*: reclamar el dominio gratuito (tiene la forma `algo.ngrok-free.app`) y copiar el *authtoken*.
2. Agregar al final de `despliegue/.env` (el archivo no se versiona; el token no se pega en ningún otro lado):

   ```
   NGROK_AUTHTOKEN=<tu token>
   NGROK_DOMINIO=algo.ngrok-free.app
   ```
3. `npm run produccion:tunel`. Al final imprime la dirección pública y le pasa la comprobación de humo.

Detalles a conocer:

- Se usa ngrok y no el túnel rápido de Cloudflare porque este último no soporta SSE (según su documentación) y el seguimiento en vivo del viaje depende de SSE.
- En el plan gratuito, la primera visita desde un navegador muestra una pantalla de aviso de ngrok con un botón para continuar; las llamadas de la app no se ven afectadas.
- Caddy toma la IP real del visitante del `X-Forwarded-For` del túnel, así que el límite de intentos de login es por visitante y no compartido por todos.
- La dirección solo responde mientras la notebook y Docker estén encendidos.
- `produccion:tunel` y `produccion:bajar` existen porque en PowerShell `npm run ... -- --opcion` puede perder la opción; en otras terminales `npm run produccion:local -- --tunel` es equivalente.

## Stack de producción para pruebas de carga (K6)

```bash
npm run produccion:carga
```

Es `produccion:local` más lo que necesita K6 ([`docs/pruebas-de-carga.md`](pruebas-de-carga.md)). Queda en `http://localhost:8088` y hace dos cosas de más:

1. **Suma `despliegue/docker-compose.carga.yml`**, que publica Postgres en `127.0.0.1:5433` (nunca en `0.0.0.0`). El Postgres de producción vive en la red interna y no se publica al host; `k6/preparar.js` necesita llegar a las bases para dejar los datos de la carga, y por eso este archivo existe. **No se usa en el despliegue real** (`actualizar.sh` no lo conoce) **ni en el CI del stack de producción**: es solo para una notebook.
2. **Fija en `despliegue/.env`** (existente o nuevo; los secretos no se tocan) los valores que la carga necesita:

   | Variable | Valor | Por qué |
   |---|---|---|
   | `PUERTO_HTTP`, `CORS_ORIGENES` | `8088` | Es el destino `produccion` de K6 |
   | `LOGIN_LIMITE` | `1000` | El login limita por IP y toda la carga sale de una sola IP: con el valor de producción (5 por minuto) el `setup` de K6 recibiría 429 |
   | `URL_TESELAS` | vacía | El front no baja teselas de internet durante la prueba |
   | `OLEADA_TAMANO` | `10` | Igual a los choferes que compiten en el escenario 3 (`CHOFERES_CARRERA` en `k6/config.js`): la oleada le ofrece el viaje a los diez a la vez |

Esos valores quedan en el `.env`: si después se corre `produccion:local` sobre el mismo stack (por ejemplo para Playwright), conviene saber que la oleada es de 10 y el límite de login es alto. `npm run produccion:local -- --borrar` borra datos y `.env` y deja todo como en producción. `npm run produccion:bajar` apaga el stack igual que siempre.

## Probar el stack de producción a mano

```bash
docker compose -f despliegue/docker-compose.yml -f despliegue/docker-compose.build.yml build
```

Con `despliegue/.env` armado (`REGISTRO=local`, `TAG=local`, `PUERTO_HTTP=8088`), se levantan `postgres` y `redis`, se corren las migraciones y el seed como en `actualizar.sh`, y después `docker compose up -d --wait`. `npm run produccion:local` hace todo eso, y el CI lo hace en cada pull request.
