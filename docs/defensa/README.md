# Guía de estudio y defensa de Rumbo

Esta carpeta es el material que **los tres** estudiamos para la defensa oral. Está escrita para consultarse sin internet y sin asistente: en la defensa se puede mirar el repositorio y la documentación propia, pero no usar IA (`docs/requisitos.md` 8.1). Todo lo que figura acá se comprobó contra el código y contra el sistema corriendo; si algo cambia en el código, cambia acá.

## Si es la primera vez que entrás: leé esto

Hay **dos clases de documentos** y no se usan igual:

- **El guion** (`00-guion-de-presentacion.md`): dice **qué mostrar, en qué pantalla, con qué clics o comandos, qué se ve y qué decir**. Es lo que se usa **el día de la presentación** y en cada ensayo. Si querés saber "qué hago", es este.
- **La teoría** (`01` a `07`): lo que hay que **saber y poder explicar** (cómo está hecho, por qué, qué responder si preguntan). Se estudia en casa; **no se "muestra"**.

La presentación se hace sobre el sistema corriendo en tu computadora: el navegador abre `http://localhost:8080` (la app), la terminal corre los tests y los comandos de Docker, y el editor muestra el código. El guion explica cada paso.

## Orden de estudio

| Paso | Archivo | Para qué sirve | Tiempo |
|---|---|---|---|
| 0 | [00-guion-de-presentacion.md](00-guion-de-presentacion.md) | **El guion de la presentación**: qué hacer paso a paso, en qué pantalla, qué se ve y qué decir. Se ensaya hasta que salga solo | 1 h leerlo y ensayarlo varias veces |
| 1 | [01-vision-general.md](01-vision-general.md) | Qué es Rumbo, qué corre dónde, cómo está organizado el código y el vocabulario que se usa en la oral | 1 h |
| 2 | [02-base-de-datos.md](02-base-de-datos.md) | Dónde está la base, cómo verla, qué tiene cada tabla y qué restricciones nos protegen | 1 h |
| 3 | [03-modulos.md](03-modulos.md) | Qué se hizo en cada módulo (K1 a K4, D1 a D3, S1 a S3), con archivos, decisiones y qué saber explicar | 2 h |
| 4 | [04-tests.md](04-tests.md) | Qué tests hay, qué prueba cada grupo, cómo correrlos y qué test falla si rompés algo | 1 h |
| 5 | [05-demo-y-maquina.md](05-demo-y-maquina.md) | Referencia técnica: qué tener instalado, la lista de la máquina de la defensa, cada demo con todos sus comandos y el plan B (el paso a paso está en el 00) | 1 h |
| 6 | [06-defensa.md](06-defensa.md) | Los cuatro tipos de pregunta, con respuestas: predicción, diagnóstico, modificación en vivo y justificación de ADR | 3 h |
| 7 | [07-comandos.md](07-comandos.md) | Hoja de comandos para tener a mano | consulta |

Los pasos 1 a 5 se leen **los tres, completos, de principio a fin**, aunque no sea nuestro módulo: el docente elige quién responde y puede preguntar sobre cualquier parte (`requisitos.md` 8.1). El paso 6 se ensaya en voz alta de a dos.

## Qué se evalúa (resumen de `docs/requisitos.md` sección 8)

- **Individual:** aunque se tome en grupo, la nota es por integrante: 40 % de la nota total y hace falta 6 o más en esa parte por sí sola.
- **Duración:** 20 a 30 minutos por grupo.
- **El docente elige quién responde.** No se reparten temas y no se responde por el compañero.
- **Sobre el repositorio entregado y el sistema corriendo**, en una máquina nuestra preparada de antemano.
- **Cada integrante responde por lo que figura a su nombre en el historial de Git** y además puede ser preguntado sobre cualquier parte.
- **Cuatro tipos de pregunta:** predicción, diagnóstico, modificación en vivo, justificación. Se evalúa el razonamiento, no solo acertar.

## Reglas que repetimos en voz alta (de `CLAUDE.md`)

1. El dominio no importa nada de afuera. Todo lo externo entra por un puerto con dos adaptadores (real y en memoria).
2. Un solo `composicion.js` por servicio conoce los adaptadores concretos.
3. Todo lo que cambia un dato compartido se decide con la fila bloqueada: **primero el viaje, después el chofer**.
4. El dinero son enteros en centavos y el tiempo sale del puerto `Reloj`.
5. Todo cuerpo, ruta, query y encabezado propio se valida con un esquema zod estricto.
6. Un recurso ajeno responde 404; un rol equivocado, 403.
7. El cliente nunca ve un stack ni un mensaje de la base: ve un `idCorrelacion`, y el detalle está en el log.

## Cómo ensayar

- **Predicción:** leé el fragmento, decí en voz alta qué va a pasar y por qué, y recién después ejecutalo.
- **Diagnóstico:** una persona rompe algo del código de otra en una rama descartable (lista en `06-defensa.md`) y la otra lo encuentra mirando solo síntomas, logs y tests.
- **Modificación en vivo:** cada cambio de `06-defensa.md` se hace una vez, midiendo cuánto tarda y cuántos archivos toca.
- **Justificación:** cada uno defiende un ADR frente a la alternativa descartada; el otro argumenta a favor de la descartada.

## Estado de la verificación

Los datos de esta guía (cantidad de tests, tiempos, mediciones, comandos) se tomaron en la máquina de desarrollo con Node v24, Docker Desktop y Postgres 16. Si en la máquina de la defensa algo da distinto, es una diferencia del entorno que hay que entender antes de la defensa, no durante.
