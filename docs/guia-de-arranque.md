# Guía de arranque para el corrector

Cómo levantar Rumbo en una máquina limpia y qué se debería ver en cada paso. Funciona igual en Windows, macOS y Linux: todos los scripts son de Node o de npm, y los únicos comandos que cambian según el sistema están indicados.

Hay dos caminos. El **camino 1** es la secuencia de corrección de la cátedra (tests y API). El **camino 2** levanta la aplicación completa con su interfaz, para probarla a mano; la guía de qué probar está en [`guia-de-pruebas.md`](guia-de-pruebas.md).

## Qué es Rumbo

Una plataforma de viajes. Un pasajero pide un viaje inmediato o lo agenda (variante B, viajes programados); el sistema se lo ofrece a varios choferes cercanos y el primero que acepta lo toma. Un viaje tiene un solo chofer y un chofer un solo viaje activo, aun con aceptaciones y cancelaciones simultáneas. El pasajero ve el estado y la posición del chofer en tiempo real (SSE) y, al terminar, el cobro (simulado). Son tres servicios independientes (`identity`, `trips`, `location`), cada uno con su base PostgreSQL, sobre arquitectura hexagonal. Detalle en [`arquitectura.md`](arquitectura.md).

## Antes de empezar

| Qué | Versión | Para qué |
|---|---|---|
| Git | cualquiera | Clonar el repositorio |
| Node.js | 22 o más | Scripts, tests y herramientas |
| Docker Desktop (con Compose) | actual, **encendido** | Postgres, Redis, los servicios y el front |

Puertos que tienen que estar libres: `3001`, `3002`, `3003`, `5432`, `6379` y `8080`. Hace falta internet la primera vez (imágenes base de Docker y dependencias de npm).

El estado que se corrige es el commit etiquetado `entrega-final`:

```
git clone <dirección del repositorio>
cd <carpeta del repositorio>
git checkout entrega-final
```

## Camino 1: secuencia de corrección (tests y API)

Es la secuencia del punto 2.4 del enunciado. Todos los comandos se ejecutan desde la raíz del repositorio.

**1. Archivo de entorno.** No hace falta editarlo.

```
Copy-Item .env.example .env        # Windows (PowerShell)
cp .env.example .env               # macOS / Linux
```

**2. Levantar la base, Redis y los tres servicios.**

```
docker compose up -d --build
```

La primera vez tarda unos minutos porque construye la imagen. Después, `docker compose ps` tiene que mostrar `postgres`, `redis`, `identity`, `trips`, `location` y `web` en estado `healthy`. Cada servicio expone `/health` (el proceso vive) y `/ready` (hay base y migraciones aplicadas):

```
http://localhost:3001/ready     identity
http://localhost:3002/ready     trips
http://localhost:3003/ready     location
```

**3. Instalar las dependencias.**

```
npm ci
```

Puede mostrar avisos `npm warn allow-scripts`: se pueden ignorar.

**4. Crear el esquema y cargar los datos de prueba.**

```
npm run setup
```

Crea las tablas de las tres bases y los usuarios de prueba (están en la sección [Usuarios de prueba](#usuarios-de-prueba)).

**5. Correr todos los tests.**

```
npm test
```

Un solo comando para los tres niveles: dominio (sin base ni servidor), integración (contra la base real) y seguridad y concurrencia. Tarda entre 4 y 5 minutos y tiene que terminar con `pass 1395` y `fail 0`. Para correr solo las carreras: `npm run test:concurrencia`.

**6. Probar la API.** La carpeta [`demo/`](../demo) tiene la colección de requests en archivos `.http`, en el orden del guion de la demo (ciclo completo, 50 aceptaciones, cancelación simultánea, oferta que vence, viaje ajeno, variante B, idempotencia, límite 429). Se usan con la extensión *REST Client* de VS Code: copiar `demo/.env.example` a `demo/.env` y completar las contraseñas con las de la tabla de abajo.

En este camino el front que se ve en `http://localhost:8080` es el **front mínimo de la demo**: sirve para probar los servicios, no es la aplicación completa. La interfaz completa (mapa con calles, comprobante, paneles de cada rol) se levanta con el camino 2, que tiene sus propios pasos más abajo.

## Camino 2: la aplicación completa en el navegador

Levanta el mismo stack que se usaría en producción: proxy Caddy como única entrada, el front construido (Vue 3 + Vite), los tres servicios, Postgres y Redis, con los usuarios de prueba y las demos encendidas.

Si ya hizo el camino 1, apagar antes ese compose para liberar el puerto 8080:

```
docker compose down
```

Después:

```
npm ci
npm run produccion:local
```

La primera vez construye las imágenes (varios minutos). Arma `despliegue/.env` con secretos nuevos, migra las bases, carga los usuarios de prueba, levanta todo y corre una comprobación de humo. Al final imprime que todo responde y queda disponible en:

```
http://localhost:8080
```

Para entrar: en la página de inicio, **Accesos rápidos (modo demo)**. Pide una vez por pestaña la contraseña del usuario (la de la tabla de abajo). Desde ahí, seguir con [`guia-de-pruebas.md`](guia-de-pruebas.md).

Para apagarlo: `npm run produccion:bajar` (conserva los datos) o `npm run produccion:local -- --borrar` (borra datos y el `.env` de `despliegue/`). Los datos del camino 1 se apagan con `docker compose down`.

## Dirección pública (opcional)

Si el equipo dejó el túnel encendido, la aplicación completa responde también en:

```
https://resupply-faculty-army.ngrok-free.dev
```

Solo responde mientras la notebook del equipo y Docker estén encendidos. La primera visita desde un navegador muestra una pantalla de aviso de ngrok con un botón para continuar. Si no responde, el camino 2 hace lo mismo en la máquina propia, sin depender de nadie.

## Usuarios de prueba

Los crea `npm run setup` (camino 1) y `npm run produccion:local` (camino 2).

| Email | Rol | Contraseña |
|---|---|---|
| `admin@rumbo.test` | administrador | `Admin-2026-Rumbo` |
| `operador@rumbo.test` | operador | `Operador-2026-Rumbo` |
| `pasajero1@rumbo.test`, `pasajero2@rumbo.test` | pasajero | `Pasajero-2026-Rumbo` |
| `chofer1@rumbo.test` a `chofer4@rumbo.test` | chofer (habilitados) | `Chofer-2026-Rumbo` |
| `chofer5@rumbo.test` | chofer (no habilitado) | `Chofer-2026-Rumbo` |

El login tiene límite de intentos por minuto (responde 429 al superarlo): si se prueban muchos accesos seguidos hay que esperar un minuto.

## Si algo no funciona

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| `docker compose` dice que no puede conectarse | Docker Desktop apagado | Abrir Docker Desktop y esperar a que diga que está corriendo |
| `port is already allocated` o un puerto en uso | Otro programa usa `3001`, `3002`, `3003`, `5432`, `6379` u `8080`, o hay otro compose levantado | `docker compose down` y cerrar el programa que lo usa |
| `npm test` falla en las pruebas de integración | Los servicios o la base no terminaron de arrancar | Esperar a que `docker compose ps` muestre todo `healthy` y repetir |
| El camino 2 dice que el puerto 8080 está ocupado | El compose del camino 1 sigue levantado | `docker compose down` |
| Los accesos rápidos del front responden 429 | Se agotó el límite de logins por minuto | Esperar un minuto |
| El mapa no muestra calles | No hay internet (las calles son teselas de OpenStreetMap) | Es esperable: todo lo demás funciona |
| `/ready` responde 503 | Falta aplicar las migraciones | `npm run setup` |
| `npm ci` falla con un error de `node-gyp` (Mac con chip Intel) | No hay binario prearmado de `argon2` para esa plataforma y lo compila en la máquina | Instalar las herramientas de Xcode con `xcode-select --install` y repetir `npm ci` |
| `npm ci` muestra el aviso `EBADENGINE`, o `npm test` falla enseguida | El proyecto necesita Node 22 o más y hay una versión anterior | Instalar Node 22 o más (`node -v` muestra la versión) y repetir |

## Apagar y dejar todo limpio

```
docker compose down -v                 # camino 1: apaga y borra los datos
npm run produccion:local -- --borrar   # camino 2: apaga, borra los datos y despliegue/.env
```

En PowerShell, `npm run ... -- --opcion` puede perder la opción; si pasa, usar `node tools/produccion-local/src/levantar.js --borrar`.
