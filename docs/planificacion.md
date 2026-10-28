# Planificación

Reparto del trabajo entre Kevin, Diego y Sebas, en **módulos grandes y secuenciales**: cada uno se le pasa completo a Claude CLI con la instrucción de la sección 6. Las semanas se cuentan desde la publicación del enunciado (23 de septiembre de 2026, inicio de la semana 1) y las fechas exactas las define la cátedra; se supone **una entrega por semana** (merge a `main` con tests en verde).

## 1. Reparto

| Integrante | Foco | Módulos (en orden) |
|---|---|---|
| **Kevin** | Plataforma, identidad y seguridad | K1 Fundación y `shared` → K2 Servicio `identity` → K3 Autorización, roles y tiempo real en `trips` → K4 Endurecimiento y demos de bloques |
| **Diego** | Núcleo de viajes y concurrencia (problema central + variante B) | D1 Dominio y base de `trips` → D2 Ofertas, asignación y carreras → D3 Viajes programados (variante B) y medición de la carrera |
| **Sebas** | Ubicaciones, rendimiento, front y demo | S1 Servicio `location` → S2 Tarea pesada: simulador, versión final y mediciones → S3 Front mínimo, demo y cierre de mediciones |
| **Los tres** | Entorno de ataque, respuesta a hallazgos, entrega y defensa | C1 Congelamiento y entorno de ataque → C2 Semana de ataque → C3 Respuesta del defensor y entrega final → C4 Preparación de la defensa |

Detalle de cada módulo (alcance, archivos, criterios de aceptación, tests): `docs/modulos/kevin.md`, `diego.md`, `sebas.md` y `cierre.md`.

**Nuestro requisito obligatorio es la variante B (viajes programados): la construye Diego (D3)**, con la autorización revisada por Kevin (K3/K4) y el front de Sebas (S3). Todos deben poder explicarla.

## 2. Dependencias

```mermaid
flowchart LR
  K1 --> K2
  K1 --> D1
  K1 --> S1
  D1 --> D2 --> D3
  S1 --> S2
  D2 --> S2
  D1 --> K3
  S1 --> K3
  K2 --> K3 --> K4
  D3 --> S3
  S2 --> S3
  K4 --> C1
  D3 --> C1
  S3 --> C1
  C1 --> C2 --> C3 --> C4
```

Para no esperar a K1 en la semana 1, Kevin sube el esqueleto del monorepo (workspaces, carpetas de los tres servicios, `.env.example`, compose) **el primer o segundo día**. Diego y Sebas empiezan por el dominio y los adaptadores en memoria, que no necesitan infraestructura, y conectan `shared` a partir de la semana 2.

## 3. Cronograma semanal

Cada fila es lo que se entrega esa semana. Las semanas 10 a 13 son el módulo de cierre (`docs/modulos/cierre.md`). **Lo único que ocurre en clase y no se planifica como desarrollo es la ejecución del ataque al grupo 3 (semana 11) y la defensa oral en sí (semana 13).** El entorno de ataque, la respuesta a los hallazgos y la preparación de la defensa son trabajo nuestro, con entregables.

| Sem | Kevin | Diego | Sebas | Hito / entrega |
|---|---|---|---|---|
| 1 | K1a: monorepo, compose, `init.sql`, `.env.example`, lint, `shared` (config, contexto, logger, errores, health/ready, servidor y apagado, migrador, pool) | D1a: dominio de viajes (estados, tarifa, zonas, errores), puertos, adaptadores en memoria, casos de uso base | S1a: dominio de ubicaciones (haversine, grilla, retención), puertos, adaptador en memoria | Esqueleto en `main` el día 1–2. Repo privado con la cátedra como colaboradora |
| 2 | K1b: `shared` (seguridad HTTP, rate limit, auth, clave interna, idempotencia, métricas, cliente interno), contratos de los puertos de `identity`. ADR 0001, 0002, 0004, 0010 | D1b: migración de `trips`, adaptadores pg, unidad de trabajo, tests de contrato | S1b: adaptador pg ingenuo, migración, rutas HTTP | **Control 1 — Diseño**: repo, `docs/modelo.md`, puertos de los tres servicios definidos (`dominio/puertos/`), ADR de módulos y de persistencia |
| 3 | K2a: dominio y adaptadores de `identity`, registro y login | D1c: HTTP de `trips` (estimar, solicitar, cancelar, avanzar estados, finalizar con cobro, perfil), composición, integración | S1c: tests y seguridad de `location`, cliente HTTP de ubicaciones en `trips`, ADR 0007 | Los tres servicios levantan con `docker compose up` |
| 4 | K2b: seguridad de identidad, seed, ADR 0003 | D2a: búsqueda de candidatos, ofertas por oleadas, aceptar con bloqueo ordenado | S2a: simulador de choferes y pasajeros; protocolo de medición; **hipótesis escritas antes de medir** | |
| 5 | K3a: autorización por recurso, matriz de roles, habilitación, tarifa, zonas, historial, operador | D2b: worker de vencimientos, cancelación simultánea, idempotencia en solicitar/aceptar/cancelar/finalizar | S2b: adaptador final `ubicaciones-grilla-lotes` | **Control 2 — Núcleo**: flujos, tests de dominio sin base, auth y autorización por recurso, config validada |
| 6 | K3b: seguimiento y SSE con reconexión, ADR 0009 | D2c: tests de concurrencia (50 aceptaciones, cancelar vs aceptar, sin interbloqueo), ADR 0005 y 0011 | S2c: primeras mediciones (3 corridas por escenario), ADR 0008 | |
| 7 | K3c: tests de acceso ajeno por endpoint, cierre de SSE en apagado | D3a: dominio y base de programados, worker de búsqueda | S3a: front (login, pasajero, chofer) | |
| 8 | K4a: endurecimiento transversal (prototype pollution, inyección, rate limit, headers, audit), observabilidad con OpenTelemetry y Grafana Cloud, healthchecks | D3b: carreras propias de la variante B y sus tests, ADR 0006 | S3b: front (operador, admin), `demo/*.http` | **Control 3 — Problema difícil**: carrera resuelta con test concurrente; tarea pesada en dos versiones con la primera medición. Se confirma con la cátedra la máquina del entorno de ataque |
| 9 | K4b: demos de bloques (variable faltante, SIGTERM con pedido lento, error con correlación), Redis, demo de servicio caído detectado, revisión de `docs/api.md` contra el código | D3c: medición de la carrera (`docs/mediciones.md` sección 2) | S3c: cierre de mediciones de la tarea pesada, ensayo de clon limpio en otra máquina | Funcionalidad cerrada al final de la semana |
| 10 | C1: máquina, exposición de puertos, secretos propios, tag `congelado`, `docs/entorno-ataque.md` y `docs/api.md` entregados al grupo 1 y a la cátedra | C1: `npm test` y concurrencia en la máquina del entorno; procedimiento de recuperación probado | C1: despliegue desde clon limpio, front apuntando al host publicado, conservación de logs | **Control 4 — Congelamiento**. Sin funcionalidades nuevas. Primera pasada de la autoevaluación |
| 11 | C2: guardia del entorno por turnos. **En clase**: ataque al grupo 3 (acceso ajeno, escalada, credenciales); coordina `docs/ataque.md` parte A | C2: guardia. **En clase**: ataque (consistencia, concurrencia, reintentos) | C2: guardia. **En clase**: ataque (validaciones, límites, degradación con pocos pedidos) | **Control 5 — Ataque cruzado**: bitácora entregada. El grupo 1 nos ataca: el entorno está arriba toda la semana |
| 12 | C3: hallazgos de seguridad e `identity` con su test; ensayo de diagnóstico; tag `entrega-final` | C3: hallazgos de consistencia y `trips` con su test; revisión de idempotencia | C3: hallazgos de `location` y front; mediciones afectadas; clon limpio en otra máquina | **Control 6 — Entrega final**: `docs/ataque.md` parte B, ADR y mediciones completos, autoevaluación, tag |
| 13 | C4: máquina de la defensa sin internet; ensayos de predicción, modificación en vivo y justificación de ADR. **En clase**: defensa oral individual | C4: ídem | C4: ídem | **Control 7 — Defensa** |

Si la semana se atrasa, el recorte se hace en este orden: primero el front (queda solo `demo/*.http`), después el ADR de discusión libre. **No** se recorta: la variante B (aunque sea con alcance mínimo y bien resuelta), los tests de concurrencia, la autorización por recurso, las mediciones ni el módulo de cierre.

## 4. Reglas de trabajo del equipo

- Una rama por módulo (`modulo/K2-identity`) creada desde `dev`, y un PR a `dev` por entrega semanal, como mínimo. `dev` pasa a `main` por PR cuando junta una entrega más completa. No se trabaja directo en `dev` ni en `main`.
- Títulos de commit en formato Conventional Commits (`feat(trips): …`, `fix(shared): …`); detalle en `CLAUDE.md` sección 9.
- **Rotación de revisión:** Kevin → lo revisa Diego · Diego → lo revisa Sebas · Sebas → lo revisa Kevin. Con comentarios reales (preguntas, sugerencias), no solo un "OK".
- **Ronda de explicación semanal (15 minutos):** cada uno explica en voz alta lo que entregó esa semana. La defensa es individual y pregunta sobre el código que figura a nombre de cada uno.
- Cada uno commitea su propio trabajo desde la semana 1 (el historial de Git se evalúa).
- Los ADR se escriben en la semana indicada en `docs/adr/README.md`, en el momento de decidir, con las alternativas que se discutieron de verdad.
- Ningún secreto en el repo. `.env` no se comitea.

## 5. Definición de terminado (por módulo)

- [ ] `npm test` y `npm run lint` en verde.
- [ ] `npm run audit` sin vulnerabilidades altas ni críticas.
- [ ] CI del PR en verde (`.github/workflows/ci.yml`).
- [ ] El dominio no importa infraestructura (test de arquitectura en verde).
- [ ] Checklist de seguridad de `CLAUDE.md` (sección 5) aplicado a cada endpoint nuevo.
- [ ] `docs/api.md` y `docs/modelo.md` reflejan el código.
- [ ] ADR correspondiente escrito.
- [ ] PR revisado por otro integrante con comentarios.
- [ ] Quien lo hizo puede explicarlo sin ayuda.

## 6. Cómo pasarle un módulo a Claude CLI

Instrucción tipo (cambiar el módulo):

```
Leé CLAUDE.md, docs/arquitectura.md, docs/modelo.md, docs/api.md y la sección D2 de docs/modulos/diego.md.
Implementá el módulo D2 completo, en el orden indicado, con todos sus tests.
No agregues nada que no esté en los documentos. Al terminar corré npm test y npm run lint,
y decime qué quedó hecho, qué no, y qué decisiones tomaste que deba escribir en el ADR.
```

Claude CLI carga `CLAUDE.md` solo al abrir el repositorio.

## 7. Requisitos de la cátedra: dónde se cubre cada uno

| Requisito (`docs/requisitos.md`) | Módulo |
|---|---|
| B1 Proyecto y arranque (`setup`, compose, lock, scripts) | K1 |
| B2 Hexagonal (puertos, 2 adaptadores, composición) | Todos; contratos y test de arquitectura en K1 |
| B3 Config, `/health`, `/ready`, SIGTERM | K1; demo en K4 |
| B4 Errores y logs con correlación | K1; demo en K4 |
| B5 Seguridad | K1 (base), K2, K3, K4 |
| B6 Concurrencia e idempotencia | D2, D3, K1 (middleware) |
| B7 Event loop y tarea pesada | S1, S2, S3 |
| B8 Tests | Todos |
| Roles: el administrador configura tarifa, zonas y habilitación | D1 (dominio y base), K3 (endpoints) |
| Problema central (asignación) | D2 |
| Variante B | D3 |
| Tarea pesada (500 choferes) | S1, S2, S3 |
| Demo del proyecto y de los bloques | S3 (`demo/`), K4 |
| Front de la presentación: mapa, observabilidad y gráficos (`docs/front-demo.md`) | S3 (por prioridades), apoyo de K4 punto 11 |
| ADR ≥ 6 | `docs/adr/README.md` |
| Informe de medición | S2, S3 (sección 1), D3 (sección 2) |
| Entorno de ataque y congelamiento | C1 |
| Bitácora del atacante | C2 (en clase) |
| Respuesta del defensor con tests | C3 |
| Entrega final, autoevaluación y tag | C3 |
| Lo que el grupo lleva a la defensa | C4 |
| 3 microservicios (otro profesor) | K1 (esqueleto), K2, D1, S1 |
| Docker y CI con GitHub Actions (otro profesor) | K1 (`docker-compose.yml`, `.github/workflows/ci.yml`), healthchecks en K4 |
| Observabilidad con OpenTelemetry y Grafana Cloud, y servicio caído detectado (otro profesor) | K4 (punto 7 y punto 10) |
| Redis (otro profesor) | K4 (punto 9) |
