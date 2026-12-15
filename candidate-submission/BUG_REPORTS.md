# Bug Reports

**Ambiente común a todos los bugs (salvo que se indique otro):**
- Rama `qa-test`, commit `8af3062`, levantada con `npm run dev`
- Frontend `http://127.0.0.1:4173`, API mock `http://127.0.0.1:8787`
- Node 22, Google Chrome (Linux), zona horaria America/Lima, fecha de prueba 13-dic-2026
- Suite Cypress ejecutada en Windows, Cypress 15.13.0 con Electron (el navegador por defecto de `cypress run`), 15-dic-2026: los bugs automatizados se reproducen también ahí
- Estado inicial: demo reseteada (`POST /api/dev/reset`)

**Criterios:** severidad = impacto técnico/negocio (Crítica, Alta, Media, Baja). Prioridad = urgencia de corrección (P1 antes del próximo release, P2 siguiente sprint, P3 backlog). Las capturas están en `candidate-submission/evidence/`.

## Resumen

| ID | Título | Severidad | Prioridad | Prueba automatizada |
| --- | --- | --- | --- | --- |
| BUG-01 | Ops puede cancelar facturas (solo admin debería) | Crítica | P1 | `01-permisos-por-rol.cy.ts` |
| BUG-02 | El rol viewer (auditoría) puede ejecutar todas las acciones de escritura | Alta | P2* | `01-permisos-por-rol.cy.ts` |
| BUG-03 | El API no valida la sesión: el rol es global y se aceptan acciones sin login | Alta | P1 | `01-permisos-por-rol.cy.ts` |
| BUG-04 | El cupón permite total negativo, cero, montos negativos y no numéricos | Crítica | P1 | `02-facturas-reglas-de-negocio.cy.ts` |
| BUG-05 | Una factura CANCELLED se puede editar | Alta | P1 | `02-facturas-reglas-de-negocio.cy.ts` |
| BUG-06 | La lista no refleja las acciones y provoca pérdida silenciosa del cupón | Alta | P1 | `03-sincronizacion-lista-detalle.cy.ts` |
| BUG-07 | Al cambiar el filtro, el detalle muestra una factura fuera del filtro | Media | P2 | `03-sincronizacion-lista-detalle.cy.ts` |
| BUG-08 | Se aceptan emails duplicados que solo difieren en mayúsculas | Alta | P2 | `04-clientes.cy.ts` |
| BUG-09 | Se crean clientes con nombre/documento vacíos (solo espacios) | Media | P2 | `04-clientes.cy.ts` |
| BUG-10 | El formulario de cliente se borra cuando la creación falla | Media | P3 | `04-clientes.cy.ts` |
| BUG-11 | La fecha de vencimiento se muestra un día antes en zona horaria de Perú | Media | P2 | Manual |

\* P2 hasta que el PO confirme que viewer es de solo lectura (supuesto 1 del Test Plan). Si se confirma, pasa a P1.

---

## BUG-01

- **Título:** El rol ops puede cancelar facturas, cuando solo admin debería poder hacerlo
- **Ambiente:** común
- **Severidad:** Crítica: rompe una regla explícita de permisos sobre una acción financiera e irreversible
- **Prioridad:** P1: es la regla que tocó el release del 24-mar
- **Pasos para reproducir:**
  1. Iniciar sesión con `ops@leasy.pe` / `Leasy2026!`.
  2. Ir a **Facturas** y seleccionar **CT-PE-3101** (Pending).
  3. Hacer clic en **Cancelar factura**.
- **Resultado actual:** el botón se muestra habilitado. El API responde `200` y la factura pasa a **Cancelled**. El toast dice "Factura cancelada: CT-PE-3101 (Cancelled)". Por API pasa lo mismo:
  ```
  POST /api/session/login {ops}  → 200
  POST /api/invoices/inv-001/cancel → 200 {"status":"CANCELLED", ...}
  ```
- **Resultado esperado:** ops no ve el botón (o lo ve deshabilitado). Si llama al endpoint, el API responde `403 "Rol no autorizado para cancelar"` y la factura queda en Pending.
- **Evidencia:** `evidence/bug-ops-cancela-factura.png`. Prueba: `[BUG-01]` en `01-permisos-por-rol.cy.ts`.
- **Notas:** en `server/index.ts` la validación es `if (!['admin','ops','viewer'].includes(role))`: incluye todos los roles, así que nunca rechaza. Probablemente se rompió al "simplificar la matriz de permisos". Además, la UI muestra el botón a todos los roles: hace falta corregir las dos capas.

## BUG-02

- **Título:** El rol viewer (auditoría) puede cancelar, pagar, congelar y editar facturas, y crear clientes
- **Ambiente:** común
- **Severidad:** Alta: rompe la segregación de funciones; un auditor no debería modificar lo que audita
- **Prioridad:** P2 (P1 si el PO confirma el supuesto)
- **Pasos para reproducir:**
  1. Iniciar sesión con `audit@leasy.pe` / `Leasy2026!`.
  2. Facturas → **CT-PE-3103** → **Cancelar factura**.
  3. Repetir con *Marcar pagada*, *Congelar*, *Guardar cambios* y con el alta de un cliente.
- **Resultado actual:** todas las acciones se ejecutan con éxito (`200` / `201`). La UI muestra todos los botones habilitados.
- **Resultado esperado:** viewer tiene acceso de solo lectura: no ve los controles de escritura y el API responde `403`.
- **Evidencia:** `evidence/bug-viewer-cancela-factura.png`. Pruebas: 7 casos `[BUG-02]` en `01-permisos-por-rol.cy.ts`.
- **Notas:** está basado en el supuesto documentado "viewer = solo lectura", porque los docs solo dicen "rol de auditoría". La cancelación por viewer sí es bug sin ningún supuesto, porque viola "solo admin puede cancelar".

## BUG-03

- **Título:** El API no autoriza por sesión: usa un rol global del servidor (gana el último login) y acepta acciones sin login
- **Ambiente:** común
- **Severidad:** Alta: un usuario puede actuar con permisos de otro, y cualquiera con acceso a la red puede llamar al API
- **Prioridad:** P1: aunque se corrija BUG-01, la regla "solo admin cancela" seguiría siendo evadible
- **Pasos para reproducir:**
  - *Escenario A (sin sesión):*
    1. `POST /api/dev/reset`
    2. Sin hacer login: `POST /api/invoices/inv-001/cancel` → `200`, factura CANCELLED.
  - *Escenario B (rol cruzado), manual con dos navegadores:*
    1. Navegador A: login como admin.
    2. Navegador B: login como ops.
    3. Ahora el servidor considera que **todas** las requests son de ops, incluidas las del admin en A. Al revés también: si ops hace login primero y admin después, ops queda operando como admin.
  - *Escenario C:* un admin pulsa "Reset demo data" y el servidor pasa a tratarlo como ops (`app.set('activeRole','ops')`).
- **Resultado actual:** el rol se guarda en una variable global (`app.set('activeRole', user.role)`) y no hay token, cookie ni header de sesión en las requests.
- **Resultado esperado:** cada request se autentica (token/cookie de sesión) y el rol sale de esa sesión. Sin sesión → `401`.
- **Evidencia:** respuestas de `curl` arriba. Prueba: `[BUG-03]` en `01-permisos-por-rol.cy.ts`.
- **Notas:** sé que es un API mock, pero lo reporto porque **invalida cualquier prueba de permisos**: el resultado de un test de rol depende del orden de los logins. Para la automatización lo mitigo reseteando el estado en cada `beforeEach` y haciendo login explícito en cada prueba. Si el backend real tiene el mismo patrón, es una vulnerabilidad de control de acceso (*broken access control*).

## BUG-04

- **Título:** El cupón permite dejar el total negativo o en cero, y acepta montos negativos y no numéricos
- **Ambiente:** común
- **Severidad:** Crítica: genera facturas con montos inválidos (impacto financiero directo)
- **Prioridad:** P1: es la funcionalidad del release del 20-mar y viola dos reglas explícitas
- **Pasos para reproducir (UI):**
  1. Login como ops → Facturas → **CT-PE-3103** (base S/ 750).
  2. Código de cupón `BIG900`, monto `900`.
  3. El preview muestra **-S/ 150.00** en rojo. Clic en **Guardar cambios**.
- **Resultado actual:** se guarda (`200`), el toast dice "Factura actualizada" y `totalAmount = -150`. Particiones probadas por API sobre inv-003:

  | couponAmount | totalAmount guardado | HTTP |
  | --- | --- | --- |
  | 900 (> base) | -150 | 200 |
  | 750 (= base) | 0 | 200 |
  | -100 (negativo) | 850 (¡sube!) | 200 |
  | "abc" | `null` (NaN) | 200 |
  | 749.99 (límite válido) | 0.01 | 200 ✅ |
- **Resultado esperado:** los cuatro primeros se rechazan con 400/422 y un mensaje claro (ej. "El cupón no puede dejar el total en cero o negativo"), y la factura queda sin cambios. La UI no permite guardar si el preview es ≤ 0.
- **Evidencia:** `evidence/bug-cupon-total-negativo.png`. Pruebas: 5 casos `[BUG-04]` en `02-facturas-reglas-de-negocio.cy.ts`.
- **Notas:** `PATCH /api/invoices/:id` hace `Number(couponAmount)` y recalcula sin validar. La UI detecta el negativo (lo pinta de rojo), pero no bloquea el guardado. Tampoco se valida que haya código cuando hay monto, ni lo contrario (ver observaciones).

## BUG-05

- **Título:** Una factura CANCELLED se puede editar (cupón, notas y total)
- **Ambiente:** común
- **Severidad:** Alta: rompe una regla explícita y altera un documento en estado terminal (trazabilidad)
- **Prioridad:** P1
- **Pasos para reproducir:**
  1. Login como admin → Facturas → **CT-PE-3101** → **Cancelar factura** (queda Cancelled).
  2. Cambiar *Notas operativas* a "Editada estando cancelada" y/o el monto del cupón.
  3. **Guardar cambios**.
- **Resultado actual:** `200`, toast "Factura actualizada: CT-PE-3101 (Cancelled)", y los cambios persisten (también cambia `totalAmount`).
- **Resultado esperado:** campos y botón Guardar deshabilitados en facturas Cancelled. El API responde `409 "No se puede editar una factura cancelada"`.
- **Evidencia:** `evidence/bug-factura-cancelada-editable.png`. Prueba: `[BUG-05]` en `02-facturas-reglas-de-negocio.cy.ts`.
- **Notas:** el `PATCH` no consulta `invoice.status`. Pregunta relacionada para el PO: ¿se puede editar una factura **PAID**? Hoy se puede cambiar el cupón de una factura ya pagada y su total cambia (de 1450 a 960 en mi prueba).

## BUG-06

- **Título:** Después de una acción, la lista de facturas no se actualiza (estado/total) y volver a la factura puede borrar en silencio el cupón guardado
- **Ambiente:** común
- **Severidad:** Alta: el operador decide con datos viejos y hay pérdida de datos sin aviso
- **Prioridad:** P1: es una regresión directa del release del 22-mar ("el listado dejó de recargar toda la tabla")
- **Pasos para reproducir:**
  - *A. Estado desincronizado:*
    1. Login admin → Facturas → **CT-PE-3101** → **Marcar pagada**.
    2. El detalle dice **Paid**, pero la fila de la lista sigue en **Pending**.
    3. Con el filtro **Pending** activo pasa lo mismo: la factura pagada sigue apareciendo como Pending.
  - *B. Pérdida de datos:*
    1. **CT-PE-3103** → cupón `PROMO100`, monto `100` → Guardar (API: total 650). La fila sigue en S/ 750.00.
    2. Seleccionar otra factura (CT-PE-3101) y volver a CT-PE-3103.
    3. El detalle muestra cupón vacío/0 y total S/ 750.00, es decir, los datos viejos de la lista.
    4. Cambiar solo la nota → Guardar.
- **Resultado actual:** en B, el API queda con `couponCode: ""`, `couponAmount: 0`, `totalAmount: 750`. **El cupón guardado se borró** sin ningún aviso, y el toast dice "Factura actualizada".
- **Resultado esperado:** después de cada acción, la fila de la lista (estado, total) y el filtro reflejan el dato persistido sin tener que pulsar "Refrescar". Seleccionar una fila siempre muestra lo último guardado.
- **Evidencia:** `evidence/bug-sync-lista-desactualizada.png`, `evidence/bug-sync-detalle-revierte.png`, `evidence/bug-filtro-pending-muestra-pagada.png`, `evidence/bug-sync-perdida-de-cupon.png`. Pruebas: 4 casos `[BUG-06]` en `03-sincronizacion-lista-detalle.cy.ts`.
- **Notas:** el backend persiste bien (con "Refrescar" todo se ve correcto; hay un caso de control automatizado que lo demuestra). La causa está en el front: `handleInvoiceAction` actualiza `invoices` y `selectedInvoice`, pero no `visibleInvoices`, que es lo que pinta la lista. Al seleccionar una fila se usa ese objeto viejo para el detalle y para inicializar el formulario, y el `PATCH` envía siempre cupón + notas juntos, así que pisa el cupón.

## BUG-07

- **Título:** Al cambiar el filtro de estado, el detalle muestra una factura que no pertenece al filtro
- **Ambiente:** común
- **Severidad:** Media: confunde al operador y puede llevarlo a ejecutar una acción sobre la factura equivocada; hay workaround (hacer clic en una fila)
- **Prioridad:** P2
- **Pasos para reproducir:**
  1. Login admin → Facturas (seleccionada CT-PE-3101, Pending).
  2. Filtro = **Paid**.
- **Resultado actual:** la lista muestra solo CT-PE-3104 (Paid), pero el detalle muestra **CT-PE-3101 · Pending**, con sus botones activos. Con filtro = **Cancelled** (sin resultados) pasa lo mismo: el mensaje "No hay facturas visibles" aparece un instante y lo reemplaza el detalle de CT-PE-3101.
- **Resultado esperado:** el detalle muestra una factura de la lista filtrada (la primera, CT-PE-3104), o un estado vacío.
- **Evidencia:** `evidence/bug-filtro-detalle-inconsistente.png`. Pruebas: 2 casos `[BUG-07]` en `03-sincronizacion-lista-detalle.cy.ts`.
- **Notas:** `loadWorkspace` depende de `statusFilter`, así que cambiar el filtro dispara una recarga completa que selecciona `nextInvoices[0]` de la lista **sin filtrar**, y pisa la selección que había hecho `handleFilterChange`. Efecto colateral: cada cambio de filtro recarga todo, justo lo que el release del 22-mar quería evitar.

## BUG-08

- **Título:** Se permite crear un cliente con un email ya existente si cambian mayúsculas/minúsculas
- **Ambiente:** común
- **Severidad:** Alta: rompe una regla explícita y genera clientes duplicados (facturas y cobranza repartidas entre dos registros)
- **Prioridad:** P2
- **Pasos para reproducir:**
  1. Login ops → Clientes.
  2. Nombre "Ana Torres Duplicada", email `ANA.TORRES@LEASY.PE`, documento `72318455` → Crear.
- **Resultado actual:** `201`, "Cliente creado". Ahora hay dos clientes con el mismo email (y el mismo documento).
- **Resultado esperado:** `409 "Ya existe un cliente con ese email"`. Se recomienda además guardar el email normalizado (minúsculas).
- **Evidencia:** `evidence/bug-email-duplicado-mayusculas.png`. Prueba: `[BUG-08]` en `04-clientes.cy.ts`.
- **Notas:** el duplicado exacto y el duplicado con espacios alrededor sí se rechazan (la comparación hace `trim()` pero no `toLowerCase()`). Pregunta para el PO: ¿el documento (DNI) también debería ser único?

## BUG-09

- **Título:** Se puede crear un cliente con nombre y documento vacíos ingresando solo espacios
- **Ambiente:** común
- **Severidad:** Media: datos basura en la base de clientes; hay workaround (editarlo, si existiera edición)
- **Prioridad:** P2
- **Pasos para reproducir:**
  1. Login ops → Clientes.
  2. Nombre = `"   "`, email `espacios@leasy.pe`, documento = `"   "` → Crear.
- **Resultado actual:** `201`, toast "Cliente creado: (espacios@leasy.pe)". El cliente queda con `fullName: ""` y `document: ""`.
- **Resultado esperado:** `400 "Todos los campos del cliente son obligatorios"`, igual que con campos vacíos.
- **Evidencia:** `evidence/bug-cliente-campos-en-blanco.png`. Prueba: `[BUG-09]` en `04-clientes.cy.ts`.
- **Notas:** la validación revisa los valores antes del `trim()`. Tampoco se valida el formato del email ni del documento (ver observaciones).

## BUG-10

- **Título:** El formulario de alta de cliente se borra aunque la creación haya fallado
- **Ambiente:** común
- **Severidad:** Media: el usuario pierde lo que escribió y tiene que cargarlo todo de nuevo para corregir un solo campo
- **Prioridad:** P3
- **Pasos para reproducir:**
  1. Login ops → Clientes.
  2. Completar el formulario con el email `ana.torres@leasy.pe` (ya existe) → Crear.
- **Resultado actual:** aparece el error "Ya existe un cliente con ese email" y **todos los campos quedan vacíos**.
- **Resultado esperado:** el formulario conserva los datos para corregir solo el email. Se limpia únicamente si la creación fue exitosa.
- **Evidencia:** `evidence/bug-formulario-se-limpia-con-error.png`. Prueba: `[BUG-10]` en `04-clientes.cy.ts`.
- **Notas:** `ClientsPanel.handleSubmit` llama a `setForm(initialForm)` después de `onCreateClient`, que atrapa el error internamente y nunca lanza la excepción, así que el formulario se limpia siempre.

## BUG-11

- **Título:** La fecha de vencimiento se muestra un día antes para usuarios en zona horaria de Perú (UTC-5)
- **Ambiente:** común, con el navegador en zona horaria **America/Lima**. Comparado con el mismo navegador en UTC.
- **Severidad:** Media: un vencimiento mal mostrado afecta la gestión de cobranza y moras
- **Prioridad:** P2
- **Pasos para reproducir:**
  1. Configurar el sistema/navegador en America/Lima (o cualquier zona UTC-X; Buenos Aires también lo reproduce).
  2. Login → Facturas → **CT-PE-3101**.
- **Resultado actual:** "Vence: **28 mar. 2026**". El dato del API es `dueDate: "2026-03-29T00:00:00.000Z"`. Con el navegador en UTC se ve "29 mar. 2026".
- **Resultado esperado:** "Vence: 29 mar. 2026" en cualquier zona horaria. La fecha de vencimiento es una fecha de calendario, no un instante.
- **Evidencia:** captura del detalle en `evidence/bug-filtro-detalle-inconsistente.png` (muestra "Vence: 28 mar. 2026" con TZ Lima). Contraste en UTC verificado manualmente.
- **Notas:** `formatDate` usa `Intl.DateTimeFormat` con la zona del navegador sobre una fecha guardada como medianoche UTC. Una solución es formatear con `timeZone: 'UTC'` o guardar la fecha como `YYYY-MM-DD`. **No lo automaticé**: el resultado depende de la zona horaria de la máquina que corre la prueba, así que sería un test inestable entre la laptop y el CI (ver `AUTOMATION_NOTES.md`).

---

## Observaciones y preguntas para el PO (no reportadas como bug)

Son comportamientos que las reglas no definen. Los dejo para decidir, no los asumo como errores:

1. **Pagar un DRAFT directamente:** hoy pasa de DRAFT a PAID sin pasar por PENDING. ¿Es válido?
2. **Editar una factura PAID:** se puede cambiar el cupón y el total de una factura ya pagada. Riesgo financiero alto si no es intencional.
3. **Re-pagar una PAID o re-cancelar una CANCELLED** devuelve `200` y actualiza `updatedAt`. Debería ser `409` o idempotente sin modificar la traza.
4. **"Exposición abierta"** en el overview suma todas las facturas (S/ 4,380.00), incluidas las PAID y CANCELLED. Por el nombre esperaría solo el monto pendiente de cobro.
5. **Cancelar no pide confirmación**, aunque es una acción irreversible y el botón está junto a "Marcar pagada".
6. **Botones no aplicables visibles:** "Congelar" y "Marcar pagada" aparecen en facturas PAID/CANCELLED. El backend responde con un mensaje claro, pero sería mejor ocultarlos o deshabilitarlos.
7. **Cupón sin código o código sin monto:** se acepta cualquier combinación.
8. **Sin validación de formato** de email (`abc` se acepta) ni de documento (DNI de 8 dígitos). Tampoco se rechaza un documento repetido.
9. **Login sensible a mayúsculas en el email** (`Admin@leasy.pe` → "Credenciales invalidas").
10. **"Última actualización"** muestra solo la fecha, sin hora. Para trazabilidad sería útil la hora.
11. **La sesión se pierde al recargar la página** y hay que volver a ingresar. ¿Es lo esperado?
