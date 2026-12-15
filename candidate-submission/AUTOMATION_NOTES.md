# Automation Notes

## Qué automaticé y por qué

Mi criterio para automatizar un escenario fue que cumpla **las tres** condiciones:
1. Alto riesgo de negocio: si se rompe, hay impacto en dinero, permisos o datos.
2. Se va a repetir en cada release: es regresión, no algo que se mira una sola vez.
3. Tiene un resultado esperado **determinista** que se puede verificar contra el API.

| Spec | Qué cubre | Por qué |
| --- | --- | --- |
| `01-permisos-por-rol.cy.ts` | Login (clave incorrecta, vacío, usuarios demo), cancelación solo admin (UI + API), viewer sin escritura, acción sin sesión | Riesgo #1 y release 24-mar. La matriz rol × acción es repetitiva y es justo lo que un humano se olvida de revisar en cada release |
| `02-facturas-reglas-de-negocio.cy.ts` | Cupón válido + persistencia, límites del cupón (0.01, 0, negativo, > base, no numérico), FROZEN no se paga, descongelar → pagar, congelar DRAFT / PAID, CANCELLED no se edita, persistencia de notas | Riesgo #2 y release 20-mar. Las particiones de datos son baratas de automatizar y caras de repetir a mano |
| `03-sincronizacion-lista-detalle.cy.ts` | Lista/filtro/detalle tras acciones, pérdida de datos, caso de control con "Refrescar", filtro por cada estado y sin resultados, contadores | Riesgo #3 y release 22-mar. Es una regresión clásica que vuelve a aparecer con cada refactor de estado en el front |
| `04-clientes.cy.ts` | Alta válida, duplicado exacto, duplicado case-insensitive, formulario vacío, campos en blanco, formulario tras error | Reglas explícitas de unicidad y obligatoriedad |
| `05-overview.cy.ts` | Contadores iniciales y "Reset demo data" | Chequeo barato de la precondición de toda la suite |
| `smoke.cy.ts` (original) | La app levanta y muestra el login | Lo mantuve como smoke |

**Decisiones de diseño:**

- **Híbrido UI + API.** Los flujos que el usuario recorre (cancelar, pagar, aplicar un cupón, filtrar) van por UI. Las particiones de datos y las reglas de backend van con `cy.request`. Así una regla de negocio no depende de selectores, y el control de acceso se prueba donde realmente importa: en el backend.
- **El oráculo es el API.** Cada prueba de UI termina verificando el estado persistido (`cy.getInvoiceFromApi`). Que la pantalla diga "Cancelled" no prueba nada si el backend guardó otra cosa, y al revés (justo es lo que pasa en BUG-06).
- **Sin `cy.wait(ms)`.** Uso `cy.intercept` + `cy.wait('@alias')` para esperar las requests reales, y aserciones con reintento automático de Cypress. Esto evita tests inestables por los `sleep()` del mock.
- **Se valida el estado final, no el intermedio.** En BUG-07, BUG-09 y BUG-10 la pantalla muestra lo correcto por un instante y después cambia. Mi primera versión validaba demasiado pronto y esos tests pasaban aunque el bug existía (falso verde). Ahora esperan a que termine la recarga o el alta (`reopenInvoices`, `waitForClientForm`).
- **Monto del cupón con `setCouponAmount()`.** Al vaciar el campo, la app lo repone en `0`, y con `clear().type('100')` el valor quedaba en `1000`. El comando reemplaza el contenido y verifica el valor antes de seguir.
- **Aislamiento.** Cada test hace `cy.resetDemoState()` y login explícito en `beforeEach`. Es obligatorio por BUG-03: el rol es global en el servidor, así que sin esto el resultado dependería del orden de ejecución. Los tests se pueden correr sueltos y en cualquier orden.
- **Selectores `data-testid`.** Solo uso clases CSS donde la app no expone testid (`.detail-header h2`, `.status-chip`, `.stat-card`). Si tuviera acceso al equipo de front, pediría agregar testids ahí.
- **Datos centralizados.** `cypress/support/seed.ts` tiene los IDs, montos y credenciales de la semilla, y `buildClient()` genera clientes únicos por ejecución. Si cambia la semilla, se toca un solo archivo.
- **Comandos reutilizables** en `cypress/support/commands.ts` (`loginAs`, `apiLoginAs`, `openInvoices`, `reopenInvoices`, `selectInvoice`, `setCouponAmount`, `waitForClientForm`, `invoiceRow`, `toast`, `getInvoiceFromApi`, `getClientsFromApi`), tipados en TypeScript.
- **Aserciones que no atan el diseño.** En BUG-01 y BUG-05 la prueba acepta dos correcciones válidas (botón oculto/deshabilitado **o** rechazo del backend con 403/409), pero siempre exige que el dato no cambie. Así no rompo la prueba por una decisión de UX legítima.

## Cómo ejecutar mis pruebas

Igual que en el README, sin pasos extra:

```bash
npm install
npm run test:e2e          # levanta app + API y corre Cypress headless
# o, con la app ya levantada (npm run dev):
npm run cypress:run
npm run cypress:open
```

**Solo la regresión "verde"** (excluye las pruebas que exponen bugs abiertos, útil para CI):

```bash
npx cypress run --expose skipKnownBugs=true
```

Uso `Cypress.expose()` en lugar de `Cypress.env()` porque el proyecto viene configurado con `allowCypressEnv: false`. No toqué esa configuración.

**Resultado obtenido con la app tal como está** (Windows, Cypress 15.13.0 con Electron (el navegador por defecto de `cypress run`), 15-dic-2026):

| Spec | Pasan | Fallan (bugs) |
| --- | --- | --- |
| smoke | 1 | 0 |
| 01-permisos-por-rol | 6 | 10 (BUG-01 ×2, BUG-02 ×7, BUG-03) |
| 02-facturas-reglas-de-negocio | 8 | 6 (BUG-04 ×5, BUG-05) |
| 03-sincronizacion-lista-detalle | 3 | 6 (BUG-06 ×4, BUG-07 ×2) |
| 04-clientes | 3 | 3 (BUG-08, BUG-09, BUG-10) |
| 05-overview | 2 | 0 |
| **Total (48)** | **23** | **25** |

Con `--expose skipKnownBugs=true`: 23 pasan y 25 quedan como *pending*.

**Supuestos de ejecución:** puertos 4173 y 8787 libres, y la API mock con su estado en memoria (el reset se hace por test).

**Archivos agregados (todos dentro de `cypress/`):**
- `cypress/e2e/01..05-*.cy.ts`: specs
- `cypress/support/commands.ts`: amplié los comandos existentes y mantuve `resetDemoState` y `loginAs`
- `cypress/support/seed.ts`: datos semilla y builder de clientes
- `cypress/support/known-bugs.ts`: helper `itBug()`
- `cypress/tsconfig.json`: tipos de Cypress para el editor y para `npx tsc -p cypress`

**No modifiqué nada fuera de `cypress/` y `candidate-submission/`.**

## Casos que dejé manuales

| Caso | Por qué manual |
| --- | --- |
| BUG-11 / TC-36 fecha por zona horaria | El resultado depende de la TZ de la máquina que corre el test: pasaría en un CI en UTC y fallaría en una laptop en Lima. Un test que cambia según dónde corre genera desconfianza en la suite. Si se quisiera automatizar, lo haría fijando la TZ del proceso (`TZ=America/Lima npx cypress run`) en un job dedicado, o como test unitario de `formatDate` |
| TC-06 rol cruzado con dos navegadores | Cypress controla una sola pestaña/sesión por test. La raíz del problema (sin autenticación por request) ya queda cubierta por el test automatizado de "acción sin sesión" |
| Exploración de UX (confirmación al cancelar, botones no aplicables, mensajes) | Requiere juicio humano y su valor está en descubrir, no en repetir |
| Preview negativo en rojo (TC-15) | Es visual y lo cubre indirectamente la prueba de BUG-04 |
| Doble clic (TC-38) | Riesgo bajo y ya está mitigado con `disabled={isBusy}`. Lo verifiqué una vez a mano |
| Observaciones para el PO | Sin regla definida no hay resultado esperado contra el cual automatizar. Primero hay que decidir |

## Si dejé pruebas fallando

Sí, **25 pruebas fallan a propósito**, todas por bugs reales y documentados. Cada una lleva el ID en el título para que el reporte de Cypress apunte directo a `BUG_REPORTS.md`:

- `[BUG-01]` ops puede cancelar (UI y API)
- `[BUG-02]` viewer puede cancelar (UI y API) / pagar / congelar / descongelar / editar / crear clientes (7 casos)
- `[BUG-03]` acción sensible sin sesión aceptada
- `[BUG-04]` cupón inválido aceptado (UI + 4 particiones por API)
- `[BUG-05]` factura cancelada editable
- `[BUG-06]` lista desincronizada tras acciones + pérdida de datos (4 casos)
- `[BUG-07]` detalle fuera del filtro, también cuando el filtro no tiene resultados (2 casos)
- `[BUG-08]` email duplicado por mayúsculas
- `[BUG-09]` campos en blanco aceptados
- `[BUG-10]` formulario se borra ante error

Cuando se corrija un bug, basta con cambiar `itBug('BUG-XX', ...)` por `it(...)` y la prueba pasa a formar parte de la regresión normal.

**Caso de control:** en `03-sincronizacion` dejé una prueba que **pasa** ("después de Refrescar, lista y filtro reflejan el último estado"). Demuestra que BUG-06 está en el estado del front y no en el backend, lo que acota dónde tiene que buscar el desarrollador.
