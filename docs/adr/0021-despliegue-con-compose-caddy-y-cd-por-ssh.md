# ADR 0021 — Desplegamos con Docker Compose, Caddy y un CD por SSH

- **Estado:** propuesto
- **Fecha:** 2026-11-04
- **Participaron:** Kevin (propuesta); la revisa Diego en el pull request

## Contexto

Hasta ahora el sistema corre en `localhost` con el `docker-compose.yml` de la raíz: publica todos los puertos (3001, 3002, 3003, Postgres, Redis), construye las imágenes desde el código y usa las claves de `.env.example`. Para presentarlo en un servidor hace falta algo distinto: una sola entrada pública, las bases y los endpoints de servicio a servicio fuera de alcance, secretos propios, HTTPS si hay dominio, un camino repetible para publicar una versión y volver atrás, y respaldos.

Restricciones: el stack es fijo (Compose, sin Kubernetes ni plataformas gestionadas que el equipo no pueda explicar), el front hace las llamadas a la API por rutas relativas (sin CORS) y el seguimiento en vivo usa SSE, que no tolera un proxy que acumule la respuesta.

## Opciones consideradas

### Opción A — Compose de producción aparte, Caddy como única entrada, imágenes en GHCR y CD por SSH
- Ventajas:
  - Un `despliegue/docker-compose.yml` que el equipo ya sabe leer; solo `proxy` publica puertos.
  - Caddy consigue y renueva el certificado solo cuando se le da un dominio, y con `:80` sirve HTTP en una red de laboratorio sin tocar nada más.
  - Una imagen por versión (`rumbo-backend` para los tres servicios y `rumbo-frontend`), etiquetada con el commit: volver atrás es volver al tag anterior.
  - El pipeline son tres comandos de `ssh` y un script de shell que el equipo puede leer entero.
- Desventajas:
  - Hay que tener un servidor con Docker y confiar en una clave SSH guardada como secreto del repositorio.
  - Un solo servidor: no hay alta disponibilidad (el sistema ya declara `trips` en una sola instancia).

### Opción B — Nginx como proxy y certificados con certbot
- Ventajas:
  - El front ya se sirve con nginx.
- Desventajas:
  - El certificado y su renovación son otro componente (cron, volumen, recarga). Caddy lo resuelve con tres líneas.

### Opción C — Plataforma gestionada (Render, Railway, Fly.io)
- Ventajas:
  - Sin servidor propio que mantener.
- Desventajas:
  - Cada servicio, base y Redis se configura en una consola ajena: no queda en el repositorio, no se puede reproducir en una máquina limpia ni explicar línea por línea, y los planes gratuitos duermen los servicios.

## Decisión

Opción A.

- **Entrada única.** Caddy publica `/` (nginx con el front construido) y `/api/identity|trips|location/*`, quitando el prefijo. `/api/*/metricas` y `/api/*/interno` responden 404 aunque lleven la clave interna: son de servicio a servicio. El seguimiento SSE va con `flush_interval -1`.
- **Redes y secretos.** Postgres y Redis solo existen en la red interna; Redis exige clave. Los secretos viven en `despliegue/.env` en el servidor, que no se versiona (`despliegue/.env.produccion.example` es la plantilla).
- **Configuración del front en tiempo de ejecución.** La imagen del front es única para cualquier entorno: nginx genera `config-entorno.js` al arrancar con `MODO_DEMO` y `URL_GRAFANA`. Las URLs de la API se compilan como rutas relativas.
- **`PROXIES_CONFIABLES`.** Detrás de Caddy, `req.ip` sería siempre la IP del proxy y todos los usuarios compartirían el cupo de intentos de login por IP. Con `PROXIES_CONFIABLES=1` los servicios toman la IP real de `X-Forwarded-For`; con `0` (el valor por defecto, para localhost) esa cabecera se ignora y no se puede falsificar para saltarse el límite.
- **Publicar una versión.** `despliegue/actualizar.sh <tag>` baja las imágenes, migra las tres bases con la versión nueva, recién entonces reemplaza los servicios con `up --wait` y comprueba `/ready`. Si cualquier paso falla, vuelve al tag anterior. Las migraciones solo agregan, así que la versión anterior sigue funcionando con el esquema nuevo.
- **CD.** `.github/workflows/cd.yml`: cuando el CI de `main` termina en verde construye y sube las dos imágenes a GHCR con el commit como tag. El despliegue por SSH corre solo si la variable del repositorio `DESPLIEGUE_AUTOMATICO` vale `true` y siempre se puede lanzar a mano (Run workflow). Termina con `npm run humo` contra la URL pública.
- **Comprobación de humo** (`tools/humo`): sin dependencias, comprueba front, `/health` y `/ready` de los tres servicios, que `metricas` e `interno` no salgan por el proxy, cabeceras de seguridad y un login real contra una ruta de otro servicio.
- **CI.** Un job nuevo construye las imágenes de producción, levanta el stack con un `.env` de secretos descartables, migra, carga el seed y corre `humo`. Un error en el Dockerfile, el Caddyfile o el compose rompe el CI antes de llegar al servidor.
- **Notebook y túnel.** `npm run produccion:local` levanta el mismo stack en cualquier máquina con Docker (Node puro, sin bash) y, con `--tunel`, lo publica con ngrok en un dominio fijo gratuito. Se descartó el túnel rápido de Cloudflare porque no soporta SSE. Caddy confía en los rangos privados de la red de Docker y reenvía `{client_ip}` como `X-Forwarded-For`, de modo que el límite de login es por visitante también detrás del túnel; en un servidor con IP pública el visitante no está en un rango privado y su cabecera se ignora.
- **Respaldos.** `respaldar.sh` hace `pg_dump` de las tres bases y conserva 14 días; `restaurar.sh` las recupera.

## Consecuencias

- Cualquier persona con un servidor con Docker puede levantar el sistema con una carpeta, un `.env` y un comando.
- El tag desplegado es un commit: se sabe qué código corre y se puede volver a cualquiera del que haya imagen.
- Una cuenta con la clave SSH y los secretos del repositorio puede desplegar en el servidor: los secretos solo los administra quien tiene permiso de administración.
- Las imágenes de GHCR de un repositorio público nacen privadas: hay que hacerlas públicas o cargar `GHCR_USUARIO` y `GHCR_TOKEN` para que el servidor pueda bajarlas.
- Con un solo servidor, `actualizar.sh` reemplaza los contenedores y hay unos segundos de corte. No hay despliegue sin corte.
- Los respaldos viven en el mismo servidor salvo que se copien afuera.

## Qué nos haría cambiar de decisión

Necesitar más de un servidor o varias instancias de `trips`, caso en el que se evalúa un orquestador. O que mantener el servidor propio cueste más al equipo que una plataforma gestionada.
