# Fase de ataque cruzado

## Estado a la fecha de entrega

Al 2 de diciembre de 2026 la fase de ataque cruzado **no se llegó a completar**: no hay intentos registrados contra el grupo 3 ni hallazgos recibidos del grupo 1. Por eso este documento no tiene entradas ni respuestas: no se completa con datos que no ocurrieron.

En el repositorio queda la preparación: el formato de la bitácora (abajo), la hoja para el grupo atacante ([`entorno-ataque.md`](entorno-ataque.md)) y las pruebas propias de seguridad y concurrencia (`services/*/tests/seguridad` y `services/*/tests/concurrencia`), que cubren acceso ajeno, roles, inyección, validaciones, credenciales y consistencia con pedidos simultáneos.

Emparejamiento: **nosotros (grupo 2) atacamos al grupo 3** (variante C, viajes compartidos); **el grupo 1 nos ataca a nosotros**. Reglas, qué se busca y cómo puntúa: `docs/requisitos.md` sección 7.

## Parte A: bitácora del atacante (contra el grupo 3)

Sin entradas. Cada una llevaría: número y fecha, hipótesis, petición exacta (copiable y repetible), resultado esperado, resultado obtenido, veredicto (hallazgo confirmado, defensa efectiva o no concluyente), severidad con una línea de justificación e impacto.

## Parte B: respuesta del defensor (hallazgos del grupo 1)

Sin hallazgos recibidos. Cada respuesta llevaría: hallazgo recibido, severidad acordada o discutida, causa raíz, commit que lo corrige, test que reproduce el ataque (falla antes del arreglo y pasa después) y, si no se corrige, la justificación del riesgo aceptado.

## Incidentes del entorno

Ninguno registrado.
