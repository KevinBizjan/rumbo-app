# Requisitos del TFI (fuente de verdad)

Este archivo reemplaza al enunciado de la cátedra (versión 1.0, 23 de septiembre de 2026), que no se versiona en el repositorio. Contiene **todo lo exigible** para nuestro grupo, incluidas las fases de ataque cruzado y de defensa oral. Si algo no está acá, no se exige; si está, se exige, y no se aceptan interpretaciones alternativas el día de la entrega.

- Materia: Programación IV — UTN FRRe — Ciclo 2026, 2.º cuatrimestre.
- Proyecto: **Plataforma de viajes** (solicitudes de viaje y asignación a choferes).
- Grupo: **2** — Bizjan Kevin, Flores Sebastián, Gómez Diego (3 integrantes → alcance completo, sin reducción ni requisito extra).
- Variante obligatoria: **B. Viajes programados**.
- Criterio adicional del otro profesor: **mínimo 3 microservicios**, TypeScript o JavaScript.
- Ataque cruzado: el **grupo 1 nos ataca**, **nosotros atacamos al grupo 3** (variante C, viajes compartidos).

Convenciones: **debe** = exigible (se descuenta si falta). **Se recomienda** = sugerencia (si se elige otra cosa, se justifica). **Demostrable** = test, comando o log que se ve funcionar delante del docente. **Justificado** = hay un ADR.

---

## 1. Qué se evalúa

1. **El sistema**: cumple los requisitos comunes (sección 4) y los del proyecto (sección 5), con tests, y funciona en una máquina distinta a la de quien lo programó.
2. **La evidencia**: ADR, informe de medición y bitácora de ataque (sección 6 y 7).
3. **La comprensión individual**: cada integrante explica, predice y modifica el código en la defensa oral (sección 8).

No alcanza: un CRUD sin resolver los problemas de la sección 4 obtiene la nota mínima aunque esté prolijo. Usar una librería sin entender qué garantiza y qué pasaría sin ella tampoco alcanza.

Fuera de alcance:
- **Frontend**: opcional, no suma nota. Alcanza con una colección de requests o una interfaz mínima.
- **Despliegue**: no se exige nube paga. Alcanza con que levante con Docker Compose en una máquina del laboratorio **y que esté accesible durante la semana de ataque cruzado**.
- **Aplicación móvil** y **entrenamiento de modelos de IA**: no se piden.

La IA se puede usar libremente, sin declararlo. Lo que no se delega es entender: la defensa es individual, el docente elige quién responde, introduce una falla en el código que hay que encontrar, los artefactos piden decisiones y mediciones propias, y el ataque cruzado es en vivo y con bitácora.

## 2. Reglas generales

### 2.1 Tecnología obligatoria

| Ítem | Exigencia |
|---|---|
| Runtime | Node.js 22 LTS, declarado en `package.json` → `engines` |
| HTTP | Express. Prohibido NestJS, AdonisJS o similares |
| Base | Relacional (PostgreSQL). Redis permitido para cache/colas **justificándolo**. Prohibido persistir en archivos JSON o en memoria |
| Acceso a datos | Libre, justificado en ADR, y hay que poder mostrar el SQL que se ejecuta |
| Lenguaje | JS o TS (TS no suma nota y no reemplaza la validación de entrada en tiempo de ejecución) |
| Contenedores | Docker + Docker Compose. La base y todo servicio auxiliar levantan con un solo comando |
| Módulos | CommonJS o ESM, justificado en ADR, sin mezclar |
| Arquitectura (otro profesor) | Mínimo 3 microservicios |

### 2.2 Grupo, repositorio y entrega

- Un solo sistema en un solo repositorio. La nota de la entrega es la misma para el grupo; la de la defensa es individual. No se cambian integrantes después del control 1.
- Repositorio Git **privado**, con la cátedra como colaboradora desde el control 1. La entrega es el repositorio en la fecha límite.
- Se corrige el commit con el tag **`entrega-final`**. Lo posterior no se mira.
- Todos los integrantes con commits propios a lo largo del cuatrimestre (dos commits enormes al final pierden puntos y alargan la defensa).
- Integración por **pull requests revisados por otro integrante, con comentarios reales** (no solo "approve").
- **Nunca** secretos reales en el repo ni en el historial. Sí `.env.example` con todas las variables y valores de ejemplo.
- No se suben `node_modules` ni volcados con datos personales reales.
- Código reutilizado de otra materia o trabajo propio: permitido si se declara en el README y se puede explicar.

### 2.3 Secuencia de corrección (si falla, se desaprueba)

En una máquina limpia, sin intervención ni preguntas:

1. Copiar `.env.example` a `.env` (ajustando como máximo valores obvios).
2. `docker compose up`.
3. Un comando de preparación que crea el esquema y carga datos de prueba (`npm run setup`).
4. Un comando único de tests (`npm test`) y que pasen.
5. Levantar el servidor y ejecutar la colección de requests de la demo.

Es responsabilidad del grupo probarla en una máquina distinta a la de desarrollo antes de entregar.

### 2.4 Documentación mínima del repositorio

- `README.md`: qué hace en 5 líneas; comandos exactos de la secuencia 2.3; roles y usuarios de prueba con credenciales; índice de `docs/`.
- `docs/adr/`: decisiones de arquitectura.
- `docs/mediciones.md`: informe de medición.
- `docs/ataque.md`: bitácora de ataque y respuestas a los hallazgos recibidos.
- `docs/modelo.md`: entidades, invariantes y estados, con diagrama.
- `docs/api.md` (u OpenAPI): endpoints con códigos de respuesta y errores posibles.

### 2.5 Criterios adicionales del otro profesor

Además de los 3 microservicios (2.1): Docker, CI con GitHub Actions, **Redis para mostrar** (justificado en un ADR) y **observabilidad con OpenTelemetry**. Docker y CI ya están (`docker-compose.yml`, `.github/workflows/ci.yml`); el resto se construye en K4 (`docs/modulos/kevin.md`).

- **Las tres señales, vinculadas por servicio, tiempo y `trace_id`:**
  - **Métricas** (al menos tres: un counter de pedidos, un histogram de duración y un counter de errores, más memoria y CPU): cuánto y con qué frecuencia, p95, pedidos por segundo, tasa de errores y comportamiento a lo largo del tiempo. SDK de OpenTelemetry con exportador OTLP.
  - **Trazas:** dónde se consumió el tiempo y el camino entre servicios.
  - **Logs:** JSON con pino, niveles coherentes, qué evento ocurrió, detalle del error y contexto, id de correlación, nunca secretos.
- **Destino: Grafana Cloud** (plan gratuito), con un tablero que muestre los tres servicios: actividad, p95, pedidos por segundo, errores, memoria y CPU, y si alguno está caído.
- **Demostración:** se apaga uno de los servicios en vivo y se tiene que ver que lo detectamos (tablero, log y traza), cómo lo solucionamos y el cambio al recuperarse.

## 3. Conceptos (definiciones que usa la cátedra)

- **Condición de carrera**: dos operaciones concurrentes sobre el mismo dato cuyo resultado depende del intercalado (leer → decidir → escribir). Que Node sea de un hilo no la evita: entre dos `await` el event loop atiende otro pedido. Formas aceptadas: transacción con aislamiento adecuado, `SELECT ... FOR UPDATE`, restricción de la base (CHECK, UNIQUE, EXCLUDE), o control optimista con versión. Se evalúa saber cuál se eligió, por qué y qué pasa cuando dos pedidos chocan.
- **Idempotencia**: el cliente envía `Idempotency-Key` único por intención; el servidor guarda la clave con el resultado; si llega de nuevo, devuelve el resultado guardado sin re-ejecutar. **Test obligatorio**: misma petición dos veces → el efecto ocurre una vez.
- **Event loop y lag**: código sincrónico bloquea a todos. El lag se mide con `monitorEventLoopDelay` de `perf_hooks`. Salidas ante tarea pesada: chunking, streams, worker threads, o cola fuera del pedido HTTP.
- **Arquitectura hexagonal**: el dominio no conoce Express, ni el driver de la base, ni servicios externos. **Puerto** = interfaz definida por el dominio en términos del dominio. **Adaptador** = implementación concreta (real, y otra en memoria/falsa para tests). **Composición** = único archivo que crea adaptadores y los inyecta. Prueba: la lógica de negocio corre en tests sin Express ni base, y se cambia un adaptador tocando solo la composición.
- **ADR**: documento corto que registra una decisión, las alternativas y por qué, escrito en el momento de decidir.
- **Percentiles**: se informa siempre p50, p95 y p99, nunca solo el promedio.
- **Fallar cerrado**: en seguridad, cobro o control de acceso, si un servicio del que depende la decisión no responde, se niega la operación y se registra.

## 4. Requisitos comunes (8 bloques, todos obligatorios)

Un bloque ausente por completo limita la nota grupal a 5.

### B1 — Proyecto, dependencias y arranque
- Arranca en máquina limpia siguiendo el README, con Node 22, Express y servicios en Docker Compose.
- `package-lock.json` versionado.
- Scripts npm para: desarrollo, producción, preparar base, cargar datos de prueba, tests, linter.
- Demostración: la cátedra ejecuta la secuencia 2.3 en una máquina limpia. Defensa: diferencia entre `dependencies` y `devDependencies`; por qué `^` puede cambiar la versión entre dos instalaciones.

### B2 — Arquitectura hexagonal
- Ningún archivo del dominio importa Express, el driver de la base ni librerías de infraestructura (se verifica leyendo imports).
- Cada dependencia externa (base, mapas, correo/notificaciones, pagos, etc.) entra por un **puerto con al menos dos adaptadores**: real + falso/en memoria.
- **Un único archivo de composición** por servicio. Cambiar de adaptador real a falso = tocar solo ese archivo o una variable de entorno.
- Demostración: los tests de dominio corren sin base ni servidor HTTP. Defensa: se pide, por ejemplo, cambiar el adaptador de notificaciones por uno que escriba en archivo; el cambio debe ser de pocas líneas y en un solo lugar.

### B3 — Configuración y ciclo de vida
- Toda la configuración viene de variables de entorno. Nada de URLs, claves o conexiones en el código.
- Validación con esquema al arrancar. Si falta o es inválida: mensaje que dice **exactamente qué variable** y salida con código ≠ 0. No arranca a medias.
- `/health` (proceso vivo) y `/ready` (base disponible y migraciones aplicadas) **separados y con respuestas distintas**.
- Apagado ordenado con `SIGTERM`: deja de aceptar conexiones, termina las en curso, cierra conexiones a la base, sale. Si supera un timeout definido, sale igual y lo registra.
- Demostración: borrar una variable y mostrar el error; mandar SIGTERM durante un pedido lento y mostrar en el log que el pedido terminó antes de salir.

### B4 — Errores y observabilidad
- **Un único middleware de errores** al final de la cadena.
- Ninguna promesa rechazada sin capturar en handlers async: **una sola solución consistente** (usamos Express 5).
- Errores de dominio traducidos a HTTP **en la capa web**, no en el dominio.
- Formato de error único y documentado, con **identificador de correlación**, **sin stack trace ni mensaje crudo de la base**.
- Logs estructurados **JSON**, con id de pedido propagado con **AsyncLocalStorage** (no pasado como parámetro). El log del pedido y el del error se encuentran por ese id.
- Demostración: provocar un error a propósito y mostrar la respuesta al cliente (sin detalles internos), la línea de log JSON y la búsqueda por id que las relaciona. Defensa: por qué ALS funciona a través de operaciones async y una variable global no.

### B5 — Seguridad
- **Autenticación** JWT o sesiones (justificado). Contraseñas con argon2 o bcrypt con **factor de costo declarado**. Nunca texto plano, MD5 ni SHA sin derivación.
- **Autorización por recurso** en el servidor: pedir un recurso ajeno cambiando el id → **403 o 404**, nunca el recurso. **Test automatizado**, además de a mano.
- **Autorización por rol**: al menos 3 roles con permisos distintos, tabla en el README. No en el frontend.
- **Validación de entrada** con esquema (zod): cuerpo, parámetros de ruta, query y encabezados relevantes. **Campos no declarados se rechazan**, no se ignoran.
- **Prototype pollution**: test que envía `__proto__` y `constructor.prototype` en distintas posiciones; verifica que el objeto global no se contamina y que el pedido se rechaza. La defensa **no puede ser una lista negra** de nombres.
- **Inyección SQL**: consultas parametrizadas; test con carga típica en un campo de búsqueda que verifica que no pasa nada.
- **Límite de tasa** en login y endpoints costosos, con **429** y encabezados informativos. Test o demostración que lo dispara.
- **Headers y CORS**: helmet; CORS restringido a orígenes concretos.
- **Dependencias**: `npm audit` sin altas ni críticas, o justificadas por escrito en el README.
- Demostración: con los tests indicados y con el resultado del ataque cruzado, donde otro grupo intenta exactamente esto.

### B6 — Concurrencia, consistencia e idempotencia
- Un ADR que identifica **cuáles operaciones del sistema pueden entrar en condición de carrera** y cómo se resuelve cada una. La carrera obligatoria del proyecto tiene que estar resuelta.
- Test automatizado con **≥ 50 pedidos simultáneos** sobre la carrera obligatoria que **verifica el dato final** (no solo ausencia de errores).
- **Idempotencia** (sección 3) en todas las operaciones que crean algo, cobran algo o disparan un efecto externo. Con test.
- Demostración: ejecutar el test concurrente delante del docente. Defensa: qué pasa si se quita el bloqueo o la transacción; predecir antes de ejecutar y después mostrarlo.

### B7 — Event loop y tareas pesadas
- Implementar **primero la versión ingenua** (bloqueante) y medirla.
- Implementar la versión que no degrada, con una de las 4 estrategias, justificada en ADR.
- Medir ambos casos bajo carga (autocannon, k6 o similar): **p50, p95, p99 de un endpoint liviano** (`/health`), **pedidos/s**, **lag del event loop** (`monitorEventLoopDelay`), **memoria**.
- Hipótesis antes, conclusión después, en `docs/mediciones.md`. Comandos ejecutables tal cual.
- Demostración: la medición en vivo. Se lanza la carga, se dispara la tarea pesada y se muestra qué le pasa a la latencia del endpoint liviano en las dos versiones.

### B8 — Tests
Un único comando que corre todo:
- **Dominio**: unitarios sin HTTP ni base (node:test o vitest). Reglas de negocio y bordes.
- **Integración**: flujos principales contra la base real en Docker, con estado conocido al inicio de cada test.
- **Seguridad y concurrencia**: autorización por recurso, prototype pollution, inyección, límite de tasa, carrera, idempotencia.
- La cobertura no se evalúa como número; se evalúa qué se eligió testear y por qué, y se pregunta en la defensa. Un test que falla en la entrega = requisito no cumplido.

## 5. Requisitos del proyecto: Plataforma de viajes

### 5.1 Contexto y roles
Un pasajero pide un viaje desde su ubicación a un destino. El sistema busca choferes disponibles cerca, les ofrece el viaje, y **el primero que acepta lo toma**. El viaje avanza por estados hasta completarse; pasajero y chofer ven el estado en tiempo real.

Roles mínimos: **pasajero**, **chofer**, **operador** (soporte: ve viajes en curso, puede cancelar con motivo) y **administrador** (configura tarifas, zonas y parámetros).

En nuestro sistema el administrador configura la tarifa y la distancia máxima (`parametros_tarifa`), las zonas de operación (`zonas`) y la habilitación de choferes. Ver `docs/modelo.md`.

### 5.2 Alcance funcional mínimo
1. Registro y autenticación de pasajeros y choferes; datos del vehículo para el chofer y **estado de habilitación que otorga el administrador**.
2. El chofer se declara disponible/no disponible; mientras está disponible envía su ubicación periódicamente.
3. Solicitud de viaje con origen, destino y **estimación de precio y tiempo mostrada antes de confirmar**.
4. Búsqueda de choferes disponibles cercanos y **oferta con tiempo límite de aceptación**.
5. Máquina de estados: solicitado, asignado, chofer en camino, en curso, finalizado, cancelado por pasajero, cancelado por chofer, sin choferes disponibles.
6. Seguimiento en tiempo real del estado y de la posición del chofer, para pasajero y chofer.
7. Tarifa final al terminar y registro del cobro (simulado).
8. Historial de viajes por pasajero y por chofer; panel del operador con viajes en curso.

### 5.3 Problema central (30 % de la nota grupal)
**Un viaje se asigna a un solo chofer, y un chofer tiene un solo viaje activo**, aun con decenas de solicitudes y aceptaciones simultáneas y con cancelaciones del pasajero justo mientras un chofer acepta. Son dos recursos limitados a la vez: el viaje y el chofer. Es lo primero que se mira en la corrección y lo primero que se pregunta en la defensa.

Se exige:
- **ADR del mecanismo de asignación**: qué se bloquea, en qué orden, qué pasa si dos choferes aceptan en el mismo milisegundo, por qué no puede haber doble asignación, y **cómo se evita el interbloqueo** (orden de bloqueos).
- **Test**: ≥ 50 aceptaciones simultáneas sobre el mismo viaje → exactamente una exitosa y las demás con rechazo claro.
- **Test**: el pasajero cancela mientras un chofer acepta → el resultado es uno de **dos estados definidos y documentados**; nunca viaje asignado a chofer sin pasajero, ni chofer ocupado sin viaje.
- **Test**: un chofer con viaje activo no puede aceptar otro.

### 5.4 Búsqueda geográfica y ubicaciones
- Choferes disponibles envían ubicación periódicamente (sugerido cada 2–5 s), concurrentemente; se mide (ver 5.6).
- Búsqueda de cercanos con mecanismo apropiado (PostGIS, geohash o estructura en memoria), justificada en un **ADR que compare al menos dos opciones** con su costo. No se acepta traer todos y calcular en JS sin justificarlo y medirlo.
- Ubicaciones históricas se conservan para el recorrido del viaje, con **política de retención o agregación documentada**.
- El seguimiento **no expone la ubicación de un chofer a quien no es su pasajero actual**, ni la de un pasajero a quien no es su chofer asignado. **Test obligatorio**.

### 5.5 Tarifa, oferta y tiempo real
- **Tarifa** calculada siempre en el servidor con distancia, tiempo y parámetros configurados. Estimación y cálculo final usan **la misma función**; la diferencia queda explicada (recorrido real distinto). Tests con casos concretos y bordes: **distancia cero** y **viaje que supera el máximo**.
- **Oferta**: tiempo límite (sugerido 15–30 s). Si el chofer no responde, vence y pasa al siguiente candidato. Si se agota la lista → **sin choferes disponibles**. El vencimiento **no depende del cliente** (debe ocurrir con la app del chofer cerrada).
- **Tiempo real** por WebSocket o SSE (justificado): estado del viaje y posición del chofer llegan al pasajero. Definir y documentar qué pasa al cortarse y reconectarse: el cliente recupera el estado actual sin quedar desincronizado.

### 5.6 Tarea pesada obligatoria
Recepción masiva de ubicaciones combinada con la búsqueda de candidatos:
- **Simulador propio** de ≥ **500 choferes** enviando ubicación **cada 2 s**, sostenido durante varios minutos.
- Medir **con y sin la solución**: p50/p95/p99 del **endpoint de solicitud de viaje**, **tiempo hasta la asignación**, lag del event loop, pedidos/s y memoria.
- Demostrar que bajo esa carga las asignaciones ocurren en un **tiempo razonable definido y declarado por el grupo**. Se evalúa que se haya medido y que el sistema lo cumpla.
- La versión ingenua también se implementa y se mide.

### 5.7 Variante B — Viajes programados (obligatoria para nosotros)
Se suma a todo lo anterior (no reemplaza nada):
- El pasajero agenda un viaje para fecha y hora futura. El sistema **busca chofer con la antelación configurada**.
- Un viaje programado **no puede pisar un viaje en curso del mismo chofer**, ni **dos programados pueden solaparse** para el mismo chofer.
- Si no se encuentra chofer, el pasajero **se entera con antelación suficiente**, no en el momento.
- **Carrera propia**: (a) dos programados que se solapan intentan asignarse al mismo chofer a la vez; (b) un programado empieza a buscar chofer mientras ese chofer acepta un viaje inmediato. Hay que resolverlas **y testearlas**.
- Si no se llega con la variante, se descuenta del problema central (30 %). Mejor alcance mínimo bien resuelto que a medio hacer.

### 5.8 Qué se muestra en la demo
1. Ciclo completo de un viaje con seguimiento en tiempo real del lado del pasajero.
2. Test de 50 aceptaciones simultáneas sobre el mismo viaje.
3. Cancelación simultánea a la aceptación.
4. Oferta que vence y pasa al siguiente chofer, con la app del chofer cerrada.
5. Intento de ver la ubicación de un viaje ajeno, rechazado.
6. Carga de 500 choferes con medición de latencia y lag antes y después de la solución.
7. La variante B con su condición de carrera.

Además, las demostraciones de los bloques: variable faltante (B3), SIGTERM con pedido lento (B3), error con correlación en logs (B4), 429 (B5), idempotencia (B6).

## 6. Artefactos de proceso (20 % de la nota)

Van en `docs/`, en Markdown, y se escriben durante el cuatrimestre.

### 6.1 ADR (mínimo 6, uno por archivo, numerados)
Obligatorios: (1) CommonJS vs ESM; (2) persistencia y acceso a datos; (3) autenticación y autorización (incluye verificación por recurso); (4) resolución de la carrera principal; (5) solución de la tarea pesada; (6+) uno o más a elección. Además el proyecto exige ADR de asignación (puede ser el 4), de búsqueda geográfica y el inventario de carreras del bloque 6, y el tiempo real se justifica.

Formato obligatorio:
- **Título**: una frase que nombra la decisión ("Usamos bloqueo pesimista de la fila del viaje…"), no el tema ("Concurrencia").
- **Estado**: propuesto, aceptado, o reemplazado por (n.º).
- **Fecha** y **participantes**.
- **Contexto**: problema y restricciones.
- **Opciones consideradas**: al menos dos, con ventajas y desventajas **reales** (una opción que solo tiene desventajas se nota inventada).
- **Decisión**: una o dos oraciones.
- **Consecuencias**: qué gana, qué pierde, qué queda más difícil.
- **Qué nos haría cambiar de decisión**: la condición concreta.

Un ADR sin alternativas descartadas no cuenta.

### 6.2 Informe de medición (`docs/mediciones.md`)
Cubre la **tarea pesada** y la **condición de carrera principal**. Para cada una:
- **Hipótesis con número, escrita antes de medir**.
- **Entorno**: máquina, SO, versión de Node, versión de la base, Docker o no, qué más corría.
- **Comando exacto**, copiable y ejecutable. Si no se puede copiar y pegar, no cuenta.
- **Resultados en tabla** (ingenua y final): p50, p95, p99, pedidos/s, lag del event loop (máximo y p99), memoria, con unidades.
- **Conclusión**: si se cumplió y por qué. Una hipótesis refutada con números vale igual; ajustarla después de ver los datos es mal resultado.
- ≥ 30 s de carga sostenida, **≥ 3 repeticiones** por escenario; si difieren mucho, se informa.
- Método: hipótesis primero; sistema en estado conocido (mismo volumen de datos, nada más corriendo); línea de base sin tarea pesada sobre un endpoint liviano; luego con la tarea ingenua y luego con la final; lag medido **instrumentando el servidor** y exponiéndolo en endpoint o log, no estimado desde afuera; números con unidades, no capturas sin contexto.

### 6.3 Historial de trabajo
Es el historial de Git: commits de todos distribuidos en el cuatrimestre, mensajes que dicen qué y por qué, PRs con revisión real de otro integrante.

## 7. Ataque cruzado

Durante una semana (semana 11), con los sistemas congelados, cada grupo intenta romper el sistema de otro grupo de su comisión y después defiende el propio. El grupo 1 ataca al 2, el 2 al 3 y así sucesivamente: **nosotros atacamos al grupo 3 y el grupo 1 nos ataca**. No hacer esta fase, como atacante o como defensor, desaprueba el trabajo.

| Parte | Cuándo | Quién la planifica |
|---|---|---|
| Entorno publicado, congelado y disponible toda la semana, con usuarios de prueba y documentación de la API entregados al grupo 1 | Semana 10 (control 4) | Nosotros: `docs/modulos/cierre.md` C1 |
| Ejecutar el ataque al grupo 3 y escribir la bitácora | Semana 11, en clase | No es desarrollo. Se registra en `docs/ataque.md` parte A |
| Responder cada hallazgo recibido, con corrección y test | Semana 12 (control 6) | Nosotros: `docs/modulos/cierre.md` C3 |

### 7.1 Qué se busca
Sirve como guía para atacar y como lista de lo que nos van a probar:
1. Acceso a recursos ajenos cambiando identificadores (el más productivo).
2. Escalada de privilegios: hacer con un rol bajo algo reservado a un rol alto.
3. Inyección: SQL, contaminación de prototipos.
4. Romper la consistencia con pedidos concurrentes: asignar dos veces el mismo recurso, cobrar dos veces, dejar un estado imposible.
5. Saltear validaciones: campos no declarados, tipos inesperados, valores límite, cuerpos enormes, identificadores con formato raro.
6. Reutilizar o falsificar credenciales: tokens vencidos, tokens de otro usuario, reenvío de pedidos ya procesados.
7. Degradar el servicio con una operación costosa disparada pocas veces (dentro de las reglas).

### 7.2 Reglas (de cumplimiento obligatorio)
- Se ataca únicamente el entorno que el defensor publica para esta actividad, con los usuarios de prueba que provee.
- Prohibido atacar la infraestructura del laboratorio, la red de la facultad o cualquier otro sistema.
- Prohibidos los ataques de volumen para tirar el servicio. Sí se permite, y es deseable, demostrar que una operación costosa degrada el servicio con pocos pedidos.
- Prohibido acceder al repositorio, máquinas o cuentas del otro grupo: caja negra, salvo lo que el defensor documentó públicamente.
- Prohibida la ingeniería social.
- Si un ataque provoca una caída o pérdida de datos, se avisa de inmediato al defensor y a la cátedra, y se documenta.
- Lo encontrado no se comparte fuera del curso. Una vulnerabilidad grave encontrada fuera de la semana de ataque se avisa al grupo y a la cátedra; no se explota ni se difunde.

Incumplir cualquiera invalida la fase para el grupo y es falta de conducta académica.

### 7.3 Bitácora del atacante (`docs/ataque.md`, parte A)
Una entrada por intento, **incluidos los fallidos** (muestran qué defensas funcionaron y valen puntos): número y fecha; hipótesis (qué se sospecha y por qué); petición exacta (método, URL, encabezados relevantes y cuerpo, copiable y repetible); resultado esperado; resultado obtenido con la respuesta recibida; veredicto (hallazgo confirmado, defensa efectiva o no concluyente); severidad (alta, media o baja con una línea de justificación, si es hallazgo); impacto.

### 7.4 Respuesta del defensor (`docs/ataque.md`, parte B)
Por cada hallazgo confirmado recibido:
- Severidad acordada o discutida con argumentos (se puede rechazar un hallazgo, con fundamento).
- Causa raíz: qué decisión u olvido lo hizo posible. No alcanza con "faltaba una validación"; se espera por qué faltaba.
- El commit que lo corrige, por su identificador.
- Un test automatizado que reproduce el ataque: falla antes del arreglo y pasa después.
- Si no se corrige, la justificación explícita del riesgo aceptado.

### 7.5 Cómo puntúa
- El atacante suma por hallazgos confirmados, por la calidad de la bitácora y por los intentos bien documentados aunque hayan fallado. Veinte intentos rigurosos con dos hallazgos valen más que dos intentos con dos hallazgos de casualidad.
- El defensor no pierde por tener vulnerabilidades: pierde por no corregirlas, no entender la causa o no poder explicar en la defensa cómo entró el atacante.
- Un sistema que no estuvo disponible esa semana pierde los puntos del defensor. Tenerlo arriba es responsabilidad del defensor.

## 8. Defensa oral

Individual aunque se tome en grupo, 20 a 30 minutos por grupo, 40 % de la nota de cada integrante y requiere ≥ 6 por sí sola. La defensa en sí ocurre en clase (semana 13); su preparación es trabajo nuestro: `docs/modulos/cierre.md` C4.

### 8.1 Cómo se toma
- El docente elige quién responde. No se reparten temas ni se responde por el compañero; si otro completa, afecta la nota de quien no supo.
- Se trabaja sobre el repositorio entregado y el sistema corriendo, en una máquina preparada por el grupo.
- Se puede consultar el propio código y la propia documentación. No se puede usar un asistente de IA ni internet.
- Cada integrante es preguntado sobre al menos un fragmento de código que figura a su nombre en el historial de Git.

### 8.2 Los cuatro tipos de pregunta
- **Predicción**: sobre un fragmento propio, qué pasa ante una entrada o un orden de eventos (qué devuelve el endpoint con dos pedidos en cierto orden, qué pasa si una promesa se rechaza, en qué orden salen los logs). Se predice en voz alta con justificación y después se ejecuta. Se evalúa el razonamiento, no el acierto.
- **Diagnóstico**: el docente introduce una falla en una copia del repositorio y hay que encontrarla por el síntoma. Fallas posibles: quitar un `await`, quitar el bloqueo de la asignación, aflojar una validación de esquema, invertir una condición de autorización, cambiar el orden de dos middlewares, quitar el manejo de un error asincrónico. Se evalúa el método: qué se mira primero, cómo se acota, si se usan los logs y los tests propios.
- **Modificación en vivo**: un cambio chico de requisito que toca el dominio o un adaptador: agregar una regla de negocio, cambiar el adaptador de notificaciones por otro, agregar un rol con permisos limitados, cambiar el criterio de orden de una búsqueda. Se evalúa si la arquitectura permite el cambio en pocos lugares y si se sabe dónde están.
- **Justificación**: defender un ADR frente a la alternativa descartada, que el docente va a argumentar. Vale sostener la decisión con las consecuencias escritas o reconocer que hoy se decidiría distinto y por qué. No vale no recordar que hubo una decisión.

### 8.3 Qué lleva el grupo
- El sistema corriendo, con datos de prueba cargados, en una máquina propia y probada de antemano.
- La colección de requests de la demo, lista para ejecutar.
- Los tests corriendo, y el generador de carga instalado y probado.
- El repositorio, la documentación y las mediciones accesibles **sin depender de internet**.

## 9. Evaluación

La nota final es individual. Se aprueba con 6 o más, y la defensa requiere 6 o más por sí sola.

| Componente | Peso | Alcance |
|---|---|---|
| Entrega grupal | 40 % | Igual para todo el grupo |
| Artefactos de proceso | 20 % | Igual para todo el grupo |
| Defensa oral | 40 % | Individual |

Entrega grupal:

| Criterio | Peso | Qué se mira |
|---|---|---|
| Problema central (incluye la variante) | 30 % | Resuelto, con tests y demostrado funcionando |
| Seguridad | 20 % | Bloque 5 completo, tests de autorización por recurso y resultado de los ataques recibidos |
| Concurrencia e idempotencia | 20 % | Bloque 6: carreras identificadas, resueltas y verificadas con tests concurrentes |
| Arquitectura y configuración | 15 % | Bloques 2 y 3: dominio aislado, doble adaptador, arranque y apagado correctos |
| Tests, documentación y reproducibilidad | 15 % | Bloques 1, 4 y 8: la secuencia 2.3 funciona, los tests pasan, los logs sirven |

Artefactos de proceso:

| Criterio | Peso | Qué se mira |
|---|---|---|
| ADR con alternativas reales | 30 % | Seis o más, con opciones descartadas y consecuencias |
| Informe de medición | 30 % | Hipótesis previa, comandos reproducibles, tabla de resultados, conclusión honesta |
| Ataque cruzado | 30 % | Bitácora del ataque realizado y respuesta a los hallazgos recibidos, con tests |
| Historial de Git y controles | 10 % | Commits distribuidos de todos, PR revisados, controles intermedios cumplidos |

**Desaprueban sin compensación**: no levanta desde clon limpio (secuencia 2.3); secretos reales en el repo o en el historial; un integrante no explica código a su nombre; falta completo un bloque de la sección 4; no se hizo el ataque cruzado, como atacante o como defensor; se violó alguna regla de 7.2.

### Cronograma de controles

Las semanas se cuentan desde la publicación del enunciado (23 de septiembre de 2026). Las fechas exactas las publica la cátedra en el aula virtual y, ante diferencia, vale esa fecha. Los controles se revisan en clase; no tienen nota propia, pero un control salteado se descuenta del 10 % de historial y controles.

| Control | Semana | Qué se muestra |
|---|---|---|
| 1. Diseño | 2 | Repo con la cátedra como colaboradora, modelo de dominio, puertos definidos, ADR de módulos y de persistencia |
| 2. Núcleo | 5 | Flujos principales funcionando, tests de dominio sin base, autenticación y autorización por recurso, configuración validada al arrancar |
| 3. Problema difícil | 8 | Carrera principal resuelta con su test concurrente; tarea pesada en sus dos versiones con la primera medición |
| 4. Congelamiento | 10 | Sistema desplegado, accesible y congelado; usuarios de prueba y documentación de la API publicados para el grupo atacante |
| 5. Ataque cruzado | 11 | Bitácora del atacante entregada; el defensor recibe los hallazgos y empieza a corregir |
| 6. Entrega final | 12 | Correcciones con sus tests, informe de medición completo, todos los ADR, tag `entrega-final` |
| 7. Defensa oral | 13 | Defensa individual, en grupo |

Si un integrante deja de participar, se informa a la cátedra en el control más próximo, no en la entrega final.

## 10. Autoevaluación antes de entregar (la misma lista de la cátedra)

Se recorre completa una semana antes, no el día de la entrega.

- [ ] Clon limpio en otra máquina: la secuencia 2.3 funcionó tocando solo `.env`.
- [ ] Todos los tests pasan con un comando único.
- [ ] Borramos una variable de entorno y el proceso falló con mensaje claro.
- [ ] SIGTERM durante un pedido lento: el pedido terminó antes de salir.
- [ ] Acceso a recurso ajeno → 403/404, con test.
- [ ] Test concurrente de la carrera principal verifica el dato final.
- [ ] Misma operación dos veces con la misma `Idempotency-Key` → efecto una sola vez.
- [ ] Tarea pesada medida en dos versiones, números y comandos en `docs/mediciones.md`.
- [ ] ≥ 6 ADR, todos con alternativas descartadas.
- [ ] Bitácora de ataque completa y hallazgos recibidos respondidos con tests.
- [ ] Sin secretos en repo ni historial; `.env.example` completo.
- [ ] `npm audit` sin altas/críticas o justificadas.
- [ ] Cada integrante explica sin ayuda el fragmento más complicado del sistema.

## 11. Errores frecuentes (según la cátedra)
Empezar por el frontend; dejar la seguridad para el final (la autorización por recurso atraviesa todos los endpoints); confundir autenticación con autorización; escribir ADR después de decidir; medir una vez con tres pedidos sin línea de base; creer que un hilo evita carreras; usar `number` para dinero; que un solo integrante entienda el proyecto; no probar el clon limpio hasta el último día.
