# Test Plan

**Candidata:** Darly Andrea Díaz Doria
**Objeto de prueba:** mini app "Mesa de operaciones Leasy" (rama `qa-test`, commit `8af3062`)
**Ambiente:** local — frontend `http://127.0.0.1:4173`, API mock `http://127.0.0.1:8787`, Node 22, Google Chrome (Linux) para la exploración. Suite Cypress ejecutada en Windows, Cypress 15.13.0 con Electron (el navegador por defecto de `cypress run`), 15-dic-2026

## Alcance

Me enfoqué en las tres áreas que tocan los release notes recientes y en las reglas de negocio escritas en `docs/reglas-de-negocio.md`, que tomé como fuente de verdad:

| Área | Por qué está en alcance | Release relacionado |
| --- | --- | --- |
| Permisos por rol (admin / ops / viewer) | Error con impacto directo en dinero y en auditoría | 24-mar: "se simplificó la matriz de permisos" |
| Cupones y totales de factura | Afecta montos facturados | 20-mar: "cupones por monto fijo" |
| Transiciones de estado (DRAFT, PENDING, PAID, FROZEN, CANCELLED) | Reglas explícitas (FROZEN no se paga, CANCELLED no se edita) | — |
| Sincronización lista ↔ detalle ↔ filtro | La app dejó de recargar la tabla después de cada acción | 22-mar: "el listado dejó de recargar toda la tabla" |
| Alta de clientes | Unicidad de email y campos obligatorios | — |
| Overview / contadores | Se derivan del mismo estado que la lista | — |

Probé en dos capas:
- **UI**: lo que ve y hace el usuario.
- **API** (`/api/...`): las reglas de negocio y de permisos tienen que cumplirse en el backend. Ocultar un botón no es control de acceso.

## Fuera de alcance

- **Rendimiento / carga:** el API es un mock en memoria con `sleep()` artificiales; medir tiempos ahí no dice nada del sistema real.
- **Seguridad profunda** (inyección, XSS, fuerza bruta, gestión de contraseñas): solo registré lo que salta a la vista durante la exploración funcional (BUG-03). Una auditoría de seguridad es otro tipo de prueba.
- **Compatibilidad cross-browser y responsive:** probé solo en Chrome de escritorio. El riesgo principal de esta app está en la lógica, no en el layout.
- **Accesibilidad:** no se pide y el tiempo sugerido es de 3 horas.
- **Corregir la app:** el README lo excluye explícitamente.
- **Reset de demo data:** es una utilidad de desarrollo. La uso como precondición de las pruebas; solo tiene un chequeo básico (TC-48), porque toda la suite depende de que funcione.

## Supuestos y decisiones

Lo que no está definido en la documentación lo resolví con estos supuestos. Cada uno es una pregunta para el PO:

1. **El rol `viewer` (auditoría) es de solo lectura.** Los docs solo dicen "rol de auditoría". En un backoffice financiero, un auditor que puede pagar o cancelar facturas rompe la segregación de funciones. Con este supuesto reporto BUG-02.
2. **"Total mayor a 0" se cumple estrictamente.** Un cupón igual al monto base (total = 0) es inválido. Coincide con el release note: "no dejar el total en cero o negativo".
3. **Un cupón negativo o no numérico es inválido.** Un "descuento" negativo aumenta lo que paga el cliente.
4. **El control de acceso tiene que estar en el backend**, no solo en la UI.
5. **Las fechas se muestran en la zona horaria del negocio (Perú, UTC-5)** y una fecha de vencimiento no debe "moverse" de día.
6. Hay comportamientos que las reglas no cubren (pagar un DRAFT directamente, editar una factura PAID, cancelar dos veces). **No los reporto como bug**: van como preguntas en `BUG_REPORTS.md > Observaciones`.

## Riesgos principales

Ordenados por impacto × probabilidad:

1. **Usuarios sin permiso cancelan facturas** (ops, viewer, o una llamada sin sesión). Riesgo financiero y de auditoría. Es justo lo que tocó el release del 24-mar.
2. **Cupones que dejan totales en cero, negativos o inválidos.** Se emite o cobra un monto incorrecto.
3. **Lista y detalle desincronizados** después del cambio de performance del 22-mar. El operador decide con datos viejos y puede sobrescribir datos guardados (pérdida silenciosa de información).
4. **Facturas en estados terminales que se pueden modificar** (CANCELLED editable).
5. **Clientes duplicados** por diferencias de mayúsculas o campos vacíos. Afecta facturación y cobranza.
6. **Fechas de vencimiento desplazadas por zona horaria.** Impacto en cobranza y moras.

## Estrategia

**Manual / exploratorio (primero):**
- Leí los docs y el código, sobre todo `server/index.ts` y `App.tsx`, para formar hipótesis concretas ("¿dónde valida el backend el rol?", "¿qué estado se actualiza después de una acción?"). Es testing de caja gris: el código guía la exploración, pero cada bug se confirmó reproduciéndolo en la app y/o en el API, nunca solo leyendo código.
- Técnicas: partición de equivalencia y valores límite en cupones (0.01, igual al base, mayor al base, negativo, no numérico), tabla de decisión rol × acción, transiciones de estado y comparación UI vs. API como oráculo.
- Evidencia: capturas en `candidate-submission/evidence/` y respuestas del API (en cada bug).

**Automatizado (Cypress):**
- Automaticé solo escenarios de **alto riesgo y alta repetición**, que son los que vale la pena correr en cada release (detalle en `AUTOMATION_NOTES.md`).
- **Enfoque híbrido**: UI para los flujos que el usuario recorre de punta a punta, y `cy.request` para validar reglas de backend y particiones de datos (más rápido, más estable y sin ruido visual).
- El oráculo de cada prueba es el **estado persistido en el API**, no solo lo que muestra la pantalla.
- Las pruebas que exponen bugs fallan a propósito y están marcadas con su ID (`[BUG-XX]`). Se pueden excluir con `--expose skipKnownBugs=true` para tener una regresión verde mientras los bugs siguen abiertos.

**Criterios de severidad y prioridad usados:**

| Severidad | Criterio |
| --- | --- |
| Crítica | Impacto financiero o de seguridad directo, sin workaround |
| Alta | Rompe una regla de negocio explícita o causa pérdida o corrupción de datos |
| Media | Funciona mal pero hay workaround, o el impacto es acotado |
| Baja | Cosmético / UX menor |

Prioridad: **P1** = corregir antes del próximo release · **P2** = siguiente sprint · **P3** = backlog.

## Prioridades

Este es el orden en que validé, y por qué:

1. **Permisos de cancelación.** Es la regla más explícita ("solo admin"), la toca el último release y su falla es la más cara.
2. **Cupones y totales.** Lo toca un release reciente y afecta montos. Ataqué primero los límites (0, negativo).
3. **Sincronización lista/filtro/detalle.** Lo toca un release reciente y los docs lo señalan como foco. Acá apareció el escenario de pérdida de datos.
4. **Reglas de estado** (FROZEN no se paga, CANCELLED no se edita).
5. **Clientes** (unicidad case-insensitive, obligatorios).
6. **Exploración libre** (overview, fechas, mensajes, formulario). Acá aparecieron BUG-10 y BUG-11.

## Resumen de resultados

- **11 bugs** reportados: 2 críticos, 5 altos, 3 medios, 1 de UX (media/P3). Más una lista de observaciones y preguntas para el PO.
- **48 pruebas Cypress**: 23 deben pasar (regresión de lo que funciona) y 25 fallan a propósito exponiendo bugs.
- **Recomendación:** no liberar sin corregir BUG-01, BUG-03, BUG-04, BUG-05 y BUG-06 (P1).
