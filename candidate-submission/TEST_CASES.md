# Test Cases

Precondición general de todos los casos: la demo está reseteada (`POST /api/dev/reset` o el botón "Reset demo data"). Datos semilla usados:

| ID | Contrato | Cliente | Base | Cupón | Total | Estado |
| --- | --- | --- | --- | --- | --- | --- |
| inv-001 | CT-PE-3101 | Ana Torres | 1250 | 50 | 1200 | PENDING |
| inv-002 | CT-PE-3102 | Jose Mendoza | 980 | 0 | 980 | FROZEN |
| inv-003 | CT-PE-3103 | Camila Sosa | 750 | 0 | 750 | DRAFT |
| inv-004 | CT-PE-3104 | Luis Guerra | 1460 | 10 | 1450 | PAID |

**Leyenda de columnas:**
- **Tipo:** A = automatizado en Cypress · M = manual · A/M = ambos.
- **Resultado:** ✅ pasa · ❌ falla (con el bug asociado).

## 1. Permisos por rol

| ID | Escenario | Precondiciones | Pasos | Resultado esperado | Prioridad | Tipo | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-01 | Admin cancela factura pendiente | Login admin | Facturas → CT-PE-3101 → "Cancelar factura" | Estado Cancelled en detalle y en API | Alta | A | ✅ |
| TC-02 | Ops intenta cancelar factura (UI) | Login ops | Facturas → CT-PE-3101 → "Cancelar factura" | Botón oculto/deshabilitado, o rechazo 403 con mensaje claro. La factura sigue PENDING | Crítica | A | ❌ BUG-01 |
| TC-03 | Ops intenta cancelar (API directo) | Sesión ops | `POST /api/invoices/inv-001/cancel` | 403 y el estado no cambia | Crítica | A | ❌ BUG-01 |
| TC-04 | Viewer intenta cancelar / pagar / congelar / editar | Sesión viewer | Ejecutar cada acción de escritura sobre inv-003 (UI y API) | 403 en todas, sin cambios en la factura (supuesto: viewer = solo lectura) | Alta | A/M | ❌ BUG-02 |
| TC-05 | Acción sensible sin sesión | Reset, sin login | `POST /api/invoices/inv-001/cancel` | 401/403 | Alta | A | ❌ BUG-03 |
| TC-06 | El permiso depende de la sesión de cada usuario | Dos navegadores: admin en A, ops en B (login después de A) | En A (admin), cancelar una factura | La acción se evalúa con el rol de A. Hoy el backend usa el rol del **último** login global | Alta | M | ❌ BUG-03 |
| TC-07 | Login inválido | — | Clave incorrecta → Ingresar | Mensaje "Credenciales invalidas", no entra | Media | A | ✅ |
| TC-08 | El encabezado muestra el rol | Login admin | Ver header | "Admin de operaciones" | Baja | A | ✅ |
| TC-39 | Ingreso con el botón "Usar este usuario" | — | Elegir ops y luego auditoría → Ingresar | Completa el email y el header muestra el nombre y rol de cada uno | Media | A | ✅ |
| TC-40 | Login con campos vacíos | — | Borrar email y clave → Ingresar | 401, mensaje "Credenciales invalidas", no entra | Media | A | ✅ |
| TC-41 | Viewer intenta cancelar factura (UI) | Login viewer | Facturas → CT-PE-3101 → "Cancelar factura" | Botón oculto/deshabilitado, o rechazo 403. La factura sigue PENDING | Crítica | A | ❌ BUG-02 |
| TC-42 | Viewer intenta descongelar una factura y crear un cliente | Sesión viewer | `POST /api/invoices/inv-002/unfreeze` y `POST /api/clients` | 403 en ambas, sin cambios (supuesto: viewer = solo lectura) | Alta | A | ❌ BUG-02 |

## 2. Cupones y totales

| ID | Escenario | Precondiciones | Pasos | Resultado esperado | Prioridad | Tipo | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-09 | Cupón válido recalcula y persiste | Login ops | CT-PE-3103 → código QA100, monto 100 → Guardar → Refrescar | Preview y total = S/ 650.00. Persistido en API. Se mantiene tras refrescar | Alta | A | ✅ |
| TC-10 | Límite válido: total 0.01 | — | PATCH inv-003 con cupón 749.99 | Total 0.01 aceptado | Media | A | ✅ |
| TC-11 | Cupón mayor al base (UI) | Login ops | CT-PE-3103 → monto 900 → Guardar | Error claro, no se guarda (total queda en 750) | Crítica | A | ❌ BUG-04 |
| TC-12 | Cupón igual al base (total 0) | — | PATCH inv-003 con cupón 750 | Rechazado (total debe ser > 0) | Crítica | A | ❌ BUG-04 |
| TC-13 | Cupón negativo | — | PATCH inv-003 con cupón -100 | Rechazado | Alta | A | ❌ BUG-04 |
| TC-14 | Cupón no numérico | — | PATCH inv-003 con `couponAmount: "abc"` | Rechazado (hoy total queda `null`) | Alta | A | ❌ BUG-04 |
| TC-15 | Preview de total negativo en UI | Login ops | Escribir monto 900 sin guardar | Preview en rojo y el botón Guardar bloqueado o con advertencia | Media | M | ❌ (cubierto por BUG-04) |

## 3. Estados de factura

| ID | Escenario | Precondiciones | Pasos | Resultado esperado | Prioridad | Tipo | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-16 | FROZEN no se puede pagar | Login admin | CT-PE-3102 → Marcar pagada | Error "No se puede pagar una factura congelada", sigue Frozen | Alta | A | ✅ |
| TC-17 | Descongelar y pagar | Login admin | CT-PE-3102 → Descongelar → Marcar pagada | Pending → Paid | Alta | A | ✅ |
| TC-18 | CANCELLED no se edita | Login admin | Cancelar CT-PE-3103 → cambiar notas/cupón → Guardar | Edición bloqueada o rechazada. Datos sin cambios | Alta | A | ❌ BUG-05 |
| TC-19 | No pagar una cancelada / no cancelar una pagada | Sesión admin | API: pay sobre cancelada; cancel sobre inv-004 | 409 con mensajes claros | Alta | A | ✅ |
| TC-20 | Congelar una PAID / CANCELLED | Login admin | CT-PE-3104 → Congelar | 409 "Solo puedes congelar facturas draft o pending" | Media | A (PAID) / M (CANCELLED) | ✅ (el botón igual se muestra, ver observaciones) |
| TC-21 | Factura inexistente | — | `POST /api/invoices/inv-999/pay` | 404 "Factura no encontrada" | Baja | M | ✅ |
| TC-43 | Congelar una DRAFT | Login ops | CT-PE-3103 → Congelar | Estado Frozen en detalle y en API | Media | A | ✅ |
| TC-44 | La nota guardada persiste | Login ops | CT-PE-3101 → cambiar nota → Guardar → Refrescar → ir a 3102 y volver | La nota se mantiene en detalle y en API | Media | A | ✅ |

## 4. Sincronización lista / detalle / filtro

| ID | Escenario | Precondiciones | Pasos | Resultado esperado | Prioridad | Tipo | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-22 | Estado en la lista tras una acción | Login admin | CT-PE-3101 → Marcar pagada (sin refrescar) | Detalle **y fila** muestran Paid | Alta | A | ❌ BUG-06 |
| TC-23 | Total en la lista tras guardar cupón | Login admin | CT-PE-3103 → cupón 100 → Guardar | La fila muestra S/ 650.00 | Alta | A | ❌ BUG-06 |
| TC-24 | Filtro activo tras cambio de estado | Login admin, filtro Pending | Pagar CT-PE-3101 | La factura sale de la lista filtrada | Alta | A | ❌ BUG-06 |
| TC-25 | No hay pérdida de datos al volver a una factura | Login admin | Guardar cupón en 3103 → ir a 3101 → volver a 3103 → editar solo la nota → Guardar | El cupón guardado se mantiene (hoy se borra en silencio) | Crítica | A | ❌ BUG-06 |
| TC-26 | Detalle coherente con el filtro | Login admin, CT-PE-3101 seleccionada | Filtro = Paid | El detalle muestra una factura Paid (CT-PE-3104) | Media | A | ❌ BUG-07 |
| TC-27 | "Refrescar" sincroniza | Login admin | Pagar CT-PE-3101 → Refrescar → filtro Paid | Fila Paid. Filtro muestra 3101 y 3104 | Media | A | ✅ (caso de control) |
| TC-28 | Contadores del overview | Login admin | Congelar CT-PE-3101 → Overview | Pendientes 0, Congeladas 2 | Media | A | ✅ |
| TC-45 | Filtro por cada estado | Login admin | Filtrar Draft, Pending, Paid, Frozen y Todos | Una factura por estado (la que corresponde) y 4 en Todos | Media | A | ✅ |
| TC-46 | Filtro sin resultados | Login admin | Filtro = Cancelled | Mensaje "No hay facturas visibles" y ningún detalle | Media | A | ❌ BUG-07 |
| TC-47 | Contadores iniciales del overview | Login ops | Ver Overview | Clientes 4, Facturas 4, Pendientes 1, Congeladas 1 | Baja | A | ✅ |
| TC-48 | "Reset demo data" restaura la data | Cliente creado y CT-PE-3101 pagada | Clic en "Reset demo data" | Vuelven los contadores iniciales y CT-PE-3101 queda PENDING | Baja | A | ✅ |

## 5. Clientes

| ID | Escenario | Precondiciones | Pasos | Resultado esperado | Prioridad | Tipo | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-29 | Alta válida | Login ops | Completar todos los campos → Crear | 201, aparece primero en la base, header "5 clientes" | Alta | A | ✅ |
| TC-30 | Email duplicado exacto | Login ops | Email `ana.torres@leasy.pe` | 409 "Ya existe un cliente con ese email" | Alta | A | ✅ |
| TC-31 | Email duplicado con mayúsculas | Login ops | Email `ANA.TORRES@LEASY.PE` | 409 | Alta | A | ❌ BUG-08 |
| TC-32 | Email duplicado con espacios | — | API con `" ana.torres@leasy.pe "` | 409 | Media | M | ✅ |
| TC-33 | Campos vacíos | Login ops | Crear con el formulario vacío (UI); `fullName`, `email` y `document` vacíos de a uno (API) | 400 "Todos los campos del cliente son obligatorios" | Alta | A (UI) / M (API) | ✅ |
| TC-34 | Campos con solo espacios | Login ops | Nombre y documento = "   " | Rechazado | Media | A | ❌ BUG-09 |
| TC-35 | El formulario conserva los datos ante un error | Login ops | Provocar un 409 (email duplicado) | El formulario mantiene lo escrito para corregir | Media | A | ❌ BUG-10 |

## 6. Exploratorio / transversal

| ID | Escenario | Precondiciones | Pasos | Resultado esperado | Prioridad | Tipo | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TC-36 | Fecha de vencimiento en zona horaria de Perú | SO/navegador en America/Lima | Ver detalle de CT-PE-3101 | "Vence: 29 mar. 2026" (dato: `2026-03-29`) | Media | M | ❌ BUG-11 |
| TC-37 | Mensajes claros ante reglas incumplidas | — | Revisar el toast en cada acción inválida | Toast de error con el motivo, no de "éxito" | Media | M | ❌ (consecuencia de BUG-01/04/05: muestran éxito) |
| TC-38 | Doble clic en acciones | Login admin | Doble clic rápido en "Marcar pagada" | Una sola request (botones deshabilitados mientras `isBusy`) | Baja | M | ✅ |
