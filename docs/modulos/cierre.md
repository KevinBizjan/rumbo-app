# Módulo de cierre — Entorno de ataque, respuesta, entrega y defensa (semanas 10 a 13)

Secuencia: **C1 → C2 → C3 → C4**. Es de los tres. Antes de cada parte: `CLAUDE.md`, `docs/requisitos.md` secciones 7 a 10, `docs/arquitectura.md` sección 11.

Lo único que ocurre en clase y no se prepara como desarrollo es **ejecutar el ataque al grupo 3** (semana 11) y **la defensa oral en sí** (semana 13). Todo lo demás de este archivo es trabajo con entregables y dueño.

---

## C1 — Congelamiento y entorno de ataque (semana 10, Control 4)

**Objetivo.** Dejar el sistema desplegado, accesible y congelado para que el grupo 1 lo ataque durante toda la semana 11. Un sistema que no estuvo disponible pierde los puntos del defensor.

**Depende de:** K4, D3, S3 (funcionalidad cerrada en la semana 9).

### Entregables
1. **Máquina (Kevin).** Accesible para el grupo 1 y la cátedra durante toda la semana 11: la del laboratorio que indique la cátedra, o una del grupo en la misma red. Se confirma con la cátedra en el Control 3 (semana 8).
2. **Despliegue desde clon limpio (Sebas).** Con la secuencia del README, sin pasos manuales extra. El `.env` de ese entorno no se comitea y lleva:
   - `JWT_SECRET`, `INTERNAL_API_KEY` y `POSTGRES_PASSWORD` generados para el entorno, distintos de los de `.env.example`.
   - `NODE_ENV=production`, `BLOQUEO_VIAJES=on`, `UBICACIONES_MODO=optimizado`, `COBRO_DEMORA_MS=0`.
   - `CORS_ORIGENES` con el origen publicado del front (`http://<host>:8080`).
   - Las credenciales de Grafana Cloud (`OTEL_*`, con `OTEL_SDK_DISABLED=false`), para tener tablero y trazas durante el ataque.
3. **Exposición (Kevin).** Desde otra máquina de la red solo responden 3001, 3002, 3003 y 8080. Se verifica que 5432 y 6379 (Redis) no son accesibles y que `/metricas` e `/interno/*` responden 401 sin clave.
4. **Congelado (Kevin).** Tag `congelado` sobre el commit desplegado. Durante la semana 11 no se despliega nada. Los arreglos se preparan en ramas `fix/ataque-b-NN` sin desplegar; la única excepción es una caída que impida atacar, y se avisa al grupo 1 y a la cátedra.
5. **Publicación (Kevin).** Completar `docs/entorno-ataque.md` (URLs, usuarios de prueba, commit congelado, contacto) y entregarlo junto con `docs/api.md` al grupo 1 y a la cátedra por el canal que indique la cátedra. No se entrega nada más de `docs/`: el ataque es de caja negra.
6. **Recuperación probada (Diego).** Antes de congelar se ejecuta una vez: `docker compose down -v`, `docker compose up -d --build`, `npm run setup`, y se verifica que el entorno vuelve al estado inicial. Si hay que usarlo durante el ataque, se avisa al grupo 1 y a la cátedra y se anota en `docs/ataque.md` (incidentes del entorno).
7. **Tests en el entorno (Diego).** `npm test` completo y `npm run test:concurrencia` diez veces seguidas en esa máquina antes de congelar.
8. **Logs de la semana (Sebas).** Compose conserva los logs con rotación (`docs/arquitectura.md` sección 11). Antes de cualquier `down` y al cerrar la semana 11 se exportan con `docker compose logs --no-color > logs/AAAA-MM-DD.log` (`logs/` está ignorado por Git). Son la evidencia para la causa raíz de cada hallazgo.
9. **Primera pasada de la autoevaluación** (`docs/requisitos.md` sección 10), una semana antes de la entrega.

### Criterios de aceptación
- [ ] Desde otra máquina: login con cada usuario de prueba y ciclo completo de un viaje con la colección `demo/`.
- [ ] `/ready` de los tres servicios responde 200 y el front carga apuntando al host publicado.
- [ ] Postgres no es accesible desde la red y los secretos no son los de ejemplo.
- [ ] Existe el tag `congelado` y el grupo 1 y la cátedra confirmaron que recibieron los dos archivos.

---

## C2 — Semana de ataque (semana 11, Control 5)

**Como defensores.**
- Guardia diaria rotativa (lunes Kevin, martes Diego, miércoles Sebas y se repite): verificar `/ready` de los tres servicios al empezar y al terminar el día. Una caída se anota en `docs/ataque.md` (incidentes del entorno) con hora, causa y qué se hizo.
- Los contenedores tienen `restart: unless-stopped`. No se despliega código.

**Como atacantes.** El ataque al grupo 3 se hace en clase y no se desarrolla nada para eso. Lo que se acuerda antes:
- Reparto de hipótesis según `docs/requisitos.md` 7.1: Kevin, acceso ajeno, escalada de privilegios y credenciales; Diego, consistencia con pedidos concurrentes, reintentos y doble cobro; Sebas, validaciones, valores límite y degradación con pocos pedidos.
- Cada intento, también el fallido, entra en `docs/ataque.md` parte A con la petición copiable. Kevin coordina la carga y la entrega de la bitácora al cierre de la semana (Control 5).
- Se cumplen las reglas de `docs/requisitos.md` 7.2. Violarlas desaprueba.

---

## C3 — Respuesta del defensor y entrega final (semana 12, Control 6)

**Objetivo.** Responder cada hallazgo recibido del grupo 1 y cerrar la entrega.

### Por cada hallazgo confirmado
1. Lo toma el dueño del módulo afectado (seguridad y `identity`, Kevin; consistencia y `trips`, Diego; `location` y front, Sebas), en una rama `fix/ataque-b-NN`.
2. Primero se escribe el test que reproduce el ataque, en `tests/seguridad/` o `tests/concurrencia/` del servicio, con nombre `ataque-b-NN-<tema>.test.js`. Se ejecuta y se verifica que **falla**.
3. Después se corrige y se verifica que el test pasa. Test y arreglo van en el mismo commit (no se comitea un test fallando); la salida del test fallando contra el commit anterior se pega en la descripción del PR.
4. PR revisado según la rotación.
5. Se completa la entrada en `docs/ataque.md` parte B: severidad acordada o discutida, causa raíz (por qué faltaba, no solo qué faltaba), commit, ruta del test. Si no se corrige, la justificación del riesgo aceptado.

### Cierre de la entrega
- Si un arreglo toca `location` o el camino de la solicitud, Sebas repite las mediciones afectadas y actualiza `docs/mediciones.md`.
- Diego revisa que todas las operaciones que crean, cobran o disparan un efecto externo sigan siendo idempotentes.
- ADR completos y listados en el índice de `docs/adr/README.md`; `docs/mediciones.md` completo; README con declaraciones al día.
- Ensayo de diagnóstico de C4 hecho **antes** del tag, para poder agregar el test que falte.
- Autoevaluación completa (`docs/requisitos.md` sección 10), con clon limpio en una máquina distinta (Sebas).
- Tag `entrega-final` sobre `main` (Kevin), después del último merge.

### Criterios de aceptación
- [ ] Ningún hallazgo recibido queda sin respuesta en `docs/ataque.md` parte B.
- [ ] Cada corrección tiene su test y `npm test` pasa.
- [ ] Los trece puntos de la autoevaluación están tildados.
- [ ] El tag `entrega-final` existe y el clon de ese tag levanta desde cero.

---

## C4 — Preparación de la defensa (semanas 12 y 13, Control 7)

**Objetivo.** Llegar a la defensa con la máquina lista y con cada integrante capaz de predecir, diagnosticar, modificar y justificar sobre su propio código.

### 1. Máquina de la defensa (`docs/requisitos.md` 8.3)
Se prueba con la red desconectada:
- [ ] Clon del tag `entrega-final`, `npm ci` ya ejecutado e imágenes de Docker ya construidas (`docker compose build` y `docker compose pull` hechos antes).
- [ ] `docker compose up -d` y `npm run setup` dejan el sistema con datos de prueba.
- [ ] `npm test` pasa.
- [ ] `npm run simular` y `npm run medir:solicitud` corren (autocannon es dependencia de desarrollo, queda instalado con `npm ci`).
- [ ] La colección `demo/` se ejecuta de principio a fin.
- [ ] `docs/` se lee sin internet, incluidos los diagramas mermaid (extensión del editor instalada o exportados antes).

### 2. Ensayo de diagnóstico (semana 12, antes del tag)
Cada falla de la lista de la cátedra se introduce una vez en una rama descartable y se corre `npm test`. Si ningún test falla, se agrega el test que falta antes del tag.

| Falla que puede introducir el docente | Dónde se ensaya | Test que debe fallar |
|---|---|---|
| Quitar un `await` | `await viajes.guardar(viaje)` en `aceptar-oferta` | Integración de aceptar y `aceptar-50` |
| Quitar el bloqueo de la asignación | `BLOQUEO_VIAJES=off` | `aceptar-50` |
| Aflojar una validación de esquema | Quitar `.strict()` de un esquema | Seguridad: campo extra y prototype pollution |
| Invertir una condición de autorización | Negar la condición de `puedeVerViaje` | `acceso-ajeno` |
| Cambiar el orden de dos middlewares | `requerirRol` antes de `autenticar` | Matriz rol × endpoint |
| Quitar el manejo de un error asincrónico | Quitar el `try/catch` del ciclo del worker de ofertas | "El worker sigue después de un ciclo fallido" |

Después, cada integrante introduce una falla de su elección en el código de otro y el dueño la busca usando solo logs y tests.

### 3. Ensayo de modificación en vivo
Cada cambio se hace una vez en una rama descartable, midiendo el tiempo y contando los archivos tocados:
- Adaptador de notificaciones que escribe en un archivo (adaptador nuevo y `composicion.js`).
- Una regla de negocio nueva en `dominio/` con su test.
- Un rol nuevo con permisos limitados (`CHECK` de `usuarios`, `requerirRol` en rutas, matriz).
- Cambiar el criterio de orden de los candidatos en la búsqueda.

### 4. Ensayo de predicción y justificación
- Predicción: qué pasa con `BLOQUEO_VIAJES=off`; qué devuelven dos aceptaciones y una cancelación en cada orden; qué pasa si se rechaza la promesa del cobro; en qué orden salen los logs de un pedido con error.
- Justificación: cada dueño defiende sus ADR frente a la alternativa descartada, con otro integrante argumentando a favor de esa alternativa.
- Cada integrante explica sin ayuda el fragmento más complicado que figura a su nombre (Kevin: idempotencia y apagado ordenado; Diego: aceptación con orden de bloqueo y ventanas; Sebas: grilla y buffer por lotes) y también uno de cada compañero.

### Criterios de aceptación
- [ ] La lista de la máquina está completa con la red desconectada.
- [x] Las seis fallas de la tabla hacen fallar al menos un test.
- [ ] Los cuatro cambios en vivo se hicieron una vez cada uno.
