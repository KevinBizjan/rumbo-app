# ADR 0014 — Estilamos el front con Tailwind CSS y daisyUI

- **Estado:** aceptado
- **Fecha:** 2026-10-30
- **Participaron:** Kevin, Diego, Sebas

## Contexto

Una corrección del profesor pide que la aplicación se vea profesional y atractiva, responsive y pensada para móvil, y aceptó usar Tailwind. El front se reescribe con Vue 3 y Vite (ADR 0016). Falta decidir con qué se estila para llegar a un diseño profesional sin dibujar cada componente a mano.

Dos restricciones que no cambian: la defensa es **sin internet** y el test de seguridad del front falla si una página carga algo de una URL externa. Todo el CSS tiene que quedar local, generado en el build.

## Opciones consideradas

### Opción A — Tailwind + daisyUI (plugin de componentes)
- Ventajas:
  - daisyUI es un plugin de Tailwind: agrega componentes (botón, tarjeta, alerta, navbar, tabla, modal) como clases, y queda **dentro del CSS compilado**. No baja nada de internet: funciona sin red y pasa el test de seguridad.
  - Es lo más rápido para un diseño profesional y consistente; es temático (una paleta por atributo) y fácil de explicar en la oral ("son clases de Tailwind").
  - Integra con Vue sin componentes propios ni runtime extra.
- Desventajas:
  - El look puede quedar algo estándar si no se ajusta la paleta.
  - Una `devDependency` más.

### Opción B — shadcn-vue (componentes copiados al repo)
- Ventajas: look más moderno y "premium"; los componentes quedan en nuestro código, lo que ayuda a explicarlos.
- Desventajas: trae dependencias (reka-ui/radix) y más código para mantener y defender. Más setup.

### Opción C — Tailwind puro, componentes a mano
- Ventajas: sin dependencias de componentes.
- Desventajas: mucho más trabajo para que se vea profesional y para mantenerlo consistente.

### Opción D — Tailwind por CDN
- Descartada: baja Tailwind de internet, rompe la defensa sin red y el test de seguridad.

## Decisión

Opción A: Tailwind + daisyUI, integrados en el build de Vite (PostCSS + Tailwind). El CSS se genera como archivo estático que sirve el front, sin pedir nada a internet. Sin Google Fonts ni otros recursos externos (fuentes del sistema). Si más adelante se quiere un look más premium, se evalúa shadcn-vue sobre esta base.

## Consecuencias

- Diseño profesional y responsive con poco código; el móvil sale con los breakpoints de Tailwind.
- El estilo vive en el pipeline de Vite (ADR 0016), no en un CLI aparte.
- `CLAUDE.md` §2 y §10 se actualizan para permitir Tailwind, daisyUI y el framework del front.

## Qué nos haría cambiar de decisión

Que el diseño pida componentes o un control visual que daisyUI no permita sin sobrescribir buena parte de sus estilos: ahí se evalúa shadcn-vue sobre la misma base de Tailwind.
