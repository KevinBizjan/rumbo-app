# Fase de ataque cruzado

Emparejamiento: **nosotros (grupo 2) atacamos al grupo 3** (variante C, viajes compartidos); **el grupo 1 nos ataca a nosotros**. Reglas, qué se busca y cómo puntúa: `docs/requisitos.md` sección 7.

| Parte | Cuándo se completa | Planificación |
|---|---|---|
| A. Bitácora del atacante | Semana 11, durante el ataque en clase | `docs/modulos/cierre.md` C2 |
| B. Respuesta del defensor | Semana 12, con commit y test por hallazgo | `docs/modulos/cierre.md` C3 |
| Incidentes del entorno | Semana 11, cuando ocurran | `docs/modulos/cierre.md` C1 y C2 |

## Parte A — Bitácora del atacante (contra el grupo 3)

Una entrada por intento, incluidos los fallidos. Categorías a cubrir (`docs/requisitos.md` 7.1): acceso ajeno, escalada de privilegios, inyección, consistencia con pedidos concurrentes, validaciones, credenciales y reenvíos, degradación con pocos pedidos.

### Intento A-01
| Campo | Contenido |
|---|---|
| Número y fecha | A-01 · AAAA-MM-DD |
| Hipótesis | qué se sospecha que está mal y por qué |
| Petición exacta | método, URL, cabeceras relevantes y cuerpo (copiable y repetible) |
| Resultado esperado | qué debería pasar si el sistema está bien hecho |
| Resultado obtenido | qué pasó, con la respuesta recibida |
| Veredicto | hallazgo confirmado · defensa efectiva · no concluyente |
| Severidad | alta · media · baja, con una línea de justificación (solo si es hallazgo) |
| Impacto | qué podría hacer un atacante real |

## Parte B — Respuesta del defensor (hallazgos que recibimos del grupo 1)

Por cada hallazgo confirmado:

### Hallazgo B-01
- **Hallazgo recibido:** resumen y petición con la que se reprodujo
- **Severidad:** acordada, o discutida con argumentos
- **Causa raíz:** qué decisión u olvido lo hizo posible (no alcanza con "faltaba una validación")
- **Commit que lo corrige:** `<hash>`
- **Test que reproduce el ataque:** ruta del test (falla antes del arreglo, pasa después)
- **Riesgo aceptado (si no se corrige):** justificación explícita

## Incidentes del entorno

Caídas o pérdidas de datos de nuestro entorno durante la semana de ataque.

| Fecha y hora | Qué pasó | Causa | Qué se hizo | A quién se avisó |
|---|---|---|---|---|
| | | | | |
