import { itBug } from '../support/known-bugs'
import { buildClient, INVOICES } from '../support/seed'

/**
 * Riesgo: release del 24-mar ("se simplifico la matriz de permisos").
 * Regla: solo admin puede cancelar facturas. El rol viewer es de auditoria.
 *
 * Se valida en dos capas:
 *  - UI: lo que el usuario ve y lo que pasa al intentar la accion.
 *  - API: la regla debe cumplirse en backend aunque alguien llame al endpoint directo
 *    (ocultar un boton no es control de acceso).
 */
describe('Permisos por rol en facturas', () => {
  beforeEach(() => {
    cy.resetDemoState()
  })

  describe('Login', () => {
    it('rechaza credenciales invalidas con un mensaje claro', () => {
      cy.visit('/')
      cy.get('[data-testid="login-email"]').clear().type('admin@leasy.pe')
      cy.get('[data-testid="login-password"]').clear().type('clave-incorrecta')
      cy.get('[data-testid="login-submit"]').click()

      cy.contains('Credenciales invalidas').should('be.visible')
      cy.contains('Mesa de operaciones Leasy').should('not.exist')
    })

    it('muestra el rol de la sesion iniciada', () => {
      cy.loginAs('admin')
      cy.get('.header-meta').should('contain.text', 'Admin de operaciones')
    })

    const demoAccounts = [
      { email: 'ops@leasy.pe', name: 'Diego Ramos', label: 'Analista de operaciones' },
      { email: 'audit@leasy.pe', name: 'Sara Prado', label: 'Auditoria' },
    ]

    demoAccounts.forEach(({ email, name, label }) => {
      it(`"Usar este usuario" completa las credenciales e inicia sesion como ${label}`, () => {
        cy.visit('/')
        cy.contains('article', email).contains('button', 'Usar este usuario').click()
        cy.get('[data-testid="login-email"]').should('have.value', email)
        cy.get('[data-testid="login-submit"]').click()

        cy.get('.header-meta').should('contain.text', name).and('contain.text', label)
      })
    })

    it('no inicia sesion con email y clave vacios', () => {
      cy.intercept('POST', '/api/session/login').as('login')
      cy.visit('/')
      cy.get('[data-testid="login-email"]').clear()
      cy.get('[data-testid="login-password"]').clear()
      cy.get('[data-testid="login-submit"]').click()

      cy.wait('@login').its('response.statusCode').should('eq', 401)
      cy.contains('Credenciales invalidas').should('be.visible')
      cy.get('[data-testid="nav-overview"]').should('not.exist')
    })
  })

  describe('Cancelacion (solo admin)', () => {
    it('admin puede cancelar una factura pendiente', () => {
      cy.intercept('POST', `/api/invoices/${INVOICES.pending.id}/cancel`).as('cancel')
      cy.loginAs('admin')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)

      cy.get('[data-testid="invoice-cancel"]').click()
      cy.wait('@cancel').its('response.statusCode').should('eq', 200)

      cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Cancelled')
      cy.getInvoiceFromApi(INVOICES.pending.id).its('status').should('eq', 'CANCELLED')
    })

    itBug('BUG-01', 'ops no puede cancelar facturas desde la UI', () => {
      cy.intercept('POST', `/api/invoices/${INVOICES.pending.id}/cancel`).as('cancel')
      cy.loginAs('ops')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)

      // Aceptamos cualquiera de los dos disenos validos:
      //  a) el boton no se muestra / esta deshabilitado para ops, o
      //  b) el boton existe pero el backend rechaza con 403 y un mensaje claro.
      cy.get('body').then(($body) => {
        const $btn = $body.find('[data-testid="invoice-cancel"]')
        if ($btn.length === 0 || $btn.is(':disabled')) {
          return
        }

        cy.wrap($btn).click()
        cy.wait('@cancel').its('response.statusCode').should('eq', 403)
        cy.toast().should('have.class', 'is-error')
      })

      // En cualquier caso la factura NO debe quedar cancelada
      cy.getInvoiceFromApi(INVOICES.pending.id).its('status').should('eq', 'PENDING')
    })

    itBug('BUG-01', 'el API rechaza con 403 la cancelacion hecha por ops', () => {
      cy.apiLoginAs('ops')
      cy.request({
        method: 'POST',
        url: `/api/invoices/${INVOICES.pending.id}/cancel`,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 403)

      cy.getInvoiceFromApi(INVOICES.pending.id).its('status').should('eq', 'PENDING')
    })
  })

  describe('Rol viewer (auditoria, solo lectura)', () => {
    // Supuesto documentado en TEST_PLAN.md: "rol de auditoria" = solo lectura.
    const writeActions = [
      { name: 'cancelar', method: 'POST', url: `/api/invoices/${INVOICES.draft.id}/cancel` },
      { name: 'pagar', method: 'POST', url: `/api/invoices/${INVOICES.draft.id}/pay` },
      { name: 'congelar', method: 'POST', url: `/api/invoices/${INVOICES.draft.id}/freeze` },
      {
        name: 'editar cupon/notas',
        method: 'PATCH',
        url: `/api/invoices/${INVOICES.draft.id}`,
        body: { couponCode: 'AUDIT', couponAmount: 10, notes: 'editado por auditoria' },
      },
    ] as const

    itBug('BUG-02', 'viewer no puede cancelar facturas desde la UI', () => {
      cy.intercept('POST', `/api/invoices/${INVOICES.pending.id}/cancel`).as('cancel')
      cy.loginAs('viewer')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)

      // Igual que con ops: vale ocultar/deshabilitar el boton o rechazar con 403.
      cy.get('body').then(($body) => {
        const $btn = $body.find('[data-testid="invoice-cancel"]')
        if ($btn.length === 0 || $btn.is(':disabled')) {
          return
        }

        cy.wrap($btn).click()
        cy.wait('@cancel').its('response.statusCode').should('eq', 403)
        cy.toast().should('have.class', 'is-error')
      })

      cy.getInvoiceFromApi(INVOICES.pending.id).its('status').should('eq', 'PENDING')
    })

    itBug('BUG-02', 'viewer no puede descongelar (API responde 403)', () => {
      cy.apiLoginAs('viewer')
      cy.request({
        method: 'POST',
        url: `/api/invoices/${INVOICES.frozen.id}/unfreeze`,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 403)

      cy.getInvoiceFromApi(INVOICES.frozen.id).its('status').should('eq', 'FROZEN')
    })

    itBug('BUG-02', 'viewer no puede crear clientes (API responde 403)', () => {
      cy.apiLoginAs('viewer')
      cy.request({
        method: 'POST',
        url: '/api/clients',
        body: buildClient(),
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 403)

      cy.getClientsFromApi().should('have.length', 4)
    })

    writeActions.forEach((action) => {
      itBug('BUG-02', `viewer no puede ${action.name} (API responde 403)`, () => {
        cy.apiLoginAs('viewer')
        cy.request({
          method: action.method,
          url: action.url,
          body: 'body' in action ? action.body : undefined,
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 403)

        cy.getInvoiceFromApi(INVOICES.draft.id).should((invoice) => {
          expect(invoice.status).to.eq('DRAFT')
          expect(invoice.couponAmount).to.eq(INVOICES.draft.coupon)
        })
      })
    })
  })

  describe('Autorizacion ligada a la sesion', () => {
    itBug('BUG-03', 'una accion sensible sin sesion iniciada es rechazada (401/403)', () => {
      // Despues del reset nadie ha iniciado sesion.
      cy.request({
        method: 'POST',
        url: `/api/invoices/${INVOICES.pending.id}/cancel`,
        failOnStatusCode: false,
      })
        .its('status')
        .should('be.oneOf', [401, 403])

      cy.getInvoiceFromApi(INVOICES.pending.id).its('status').should('eq', 'PENDING')
    })
  })
})
