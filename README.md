# Rumbo — Plataforma de viajes

Backend en Node.js del TFI de Programación IV (UTN FRRe, 2026). Grupo 2: **Kevin Bizjan, Sebastián Flores, Diego Gómez**. Variante obligatoria: **B, viajes programados**.

- Un pasajero pide un viaje inmediato o lo agenda para más tarde; ve el precio estimado antes de confirmar.
- El sistema busca choferes cercanos, les ofrece el viaje y **el primero que acepta lo toma**: un viaje tiene un solo chofer y un chofer un solo viaje activo, aun con aceptaciones y cancelaciones simultáneas.
- Las ofertas vencen solas (aunque el chofer haya cerrado la app) y pasan al siguiente candidato; sin candidatos el viaje queda `sin_choferes_disponibles`.
- El pasajero sigue el estado y la posición del chofer en tiempo real (SSE); al terminar se calcula la tarifa final y se registra el cobro (simulado).
- Aguanta 500 choferes enviando su ubicación cada 2 s sin degradar la solicitud de viajes.

Tres servicios independientes (`identity`, `trips`, `location`), cada uno con su base PostgreSQL, sobre arquitectura hexagonal. Front mínimo solo para la demo.

## Requisitos

Node.js 22, Docker Desktop (Docker Compose) y Git.

## Puesta en marcha

```
copy .env.example .env          # en Linux/macOS: cp .env.example .env
docker compose up -d --build
npm ci
npm run setup
npm test
```

Después de `setup` los tres servicios quedan listos (`/ready` responde 200) y se puede ejecutar la colección de la demo en `demo/`.

| Componente | URL |
|---|---|
| identity | http://localhost:3001 |
| trips | http://localhost:3002 |
| location | http://localhost:3003 |
| web (front mínimo) | http://localhost:8080 |

Cada servicio expone `/health` (proceso vivo) y `/ready` (base disponible y migraciones aplicadas).

## Roles y permisos

| Acción | pasajero | chofer | operador | administrador |
|---|---|---|---|---|
| Registrarse / iniciar sesión | sí | sí | — (lo crea el seed) | — (lo crea el seed) |
| Estimar, pedir y agendar viajes | sí | — | — | — |
| Ver un viaje | el suyo | el asignado u ofertado | cualquiera | — |
| Cancelar un viaje | el suyo (antes de en curso) | el asignado (antes de en curso, con motivo) | cualquiera no terminal, con motivo | — |
| Aceptar oferta, en camino, iniciar, finalizar | — | el asignado u ofertado | — | — |
| Perfil del vehículo, disponibilidad, ubicación | — | sí | — | — |
| Seguimiento en tiempo real | el suyo | el asignado | — | — |
| Historial y notificaciones | los suyos | los suyos | — | — |
| Viajes en curso (panel) | — | — | sí | — |
| Habilitar choferes, configurar la tarifa y las zonas | — | — | — | sí |

La verificación se hace en el servidor: un recurso ajeno responde 404 y un rol no permitido responde 403.

## Usuarios de prueba

Creados por `npm run setup`.

| Email | Rol | Contraseña |
|---|---|---|
| `admin@rumbo.test` | administrador | `Admin-2026-Rumbo` |
| `operador@rumbo.test` | operador | `Operador-2026-Rumbo` |
| `pasajero1@rumbo.test`, `pasajero2@rumbo.test` | pasajero | `Pasajero-2026-Rumbo` |
| `chofer1@rumbo.test` … `chofer4@rumbo.test` | chofer (habilitados) | `Chofer-2026-Rumbo` |
| `chofer5@rumbo.test` | chofer (no habilitado) | `Chofer-2026-Rumbo` |

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev:identity`, `dev:trips`, `dev:location` | Arranca un servicio en el host con recarga |
| `npm run start:identity`, `start:trips`, `start:location` | Producción |
| `npm run migrar` / `seed` / `setup` | Esquema, datos de prueba, ambos |
| `npm test` | Todos los tests |
| `npm run test:concurrencia` | Solo las carreras |
| `npm run lint` | ESLint |
| `npm run audit` | `npm audit` (altas y críticas) |
| `npm run simular` | Simulador de 500 choferes |
| `npm run medir:solicitud`, `medir:carrera` | Mediciones con autocannon |

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/requisitos.md`](docs/requisitos.md) | Lo que exige la cátedra (reemplaza al enunciado) |
| [`docs/arquitectura.md`](docs/arquitectura.md) | Servicios, hexagonal, puertos, configuración, ciclo de vida |
| [`docs/modelo.md`](docs/modelo.md) | Entidades, invariantes, estados y esquema SQL |
| [`docs/api.md`](docs/api.md) | Endpoints, errores y contrato SSE |
| [`docs/planificacion.md`](docs/planificacion.md) | Reparto por integrante y cronograma |
| [`docs/modulos/`](docs/modulos) | Módulos de Kevin, Diego y Sebas, y módulo de cierre |
| [`docs/front-demo.md`](docs/front-demo.md) | Qué muestra la web en la presentación y en qué orden se construye |
| [`docs/adr/`](docs/adr) | Decisiones de arquitectura |
| [`docs/mediciones.md`](docs/mediciones.md) | Informe de medición |
| [`docs/ataque.md`](docs/ataque.md) | Bitácora de ataque y respuestas a los hallazgos recibidos |
| [`docs/entorno-ataque.md`](docs/entorno-ataque.md) | Hoja que se entrega al grupo atacante |
| [`CLAUDE.md`](CLAUDE.md) | Reglas de trabajo para Claude y el equipo |

## Declaraciones

- **Vulnerabilidades de `npm audit` sin corregir:** ninguna.
- **Código reutilizado de otra materia o trabajo:** ninguno.
- **Reducción de alcance:** no corresponde (grupo de tres integrantes).
