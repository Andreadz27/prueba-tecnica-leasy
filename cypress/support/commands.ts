/* eslint-disable @typescript-eslint/no-namespace */
import { credentialByRole, DEMO_PASSWORD, type DemoRole } from './seed'

declare global {
  namespace Cypress {
    interface Chainable {
      /** Restaura el estado del API mock (POST /api/dev/reset). */
      resetDemoState(): Chainable<void>
      /** Login por UI. Deja la app en la "Mesa de operaciones". */
      loginAs(role: DemoRole): Chainable<void>
      /** Login directo contra el API (sin UI). Util para pruebas de reglas en backend. */
      apiLoginAs(role: DemoRole): Chainable<Cypress.Response<unknown>>
      /** Navega al tab Facturas y espera a que la lista cargue. */
      openInvoices(): Chainable<void>
      /** Navega al tab Clientes. */
      openClients(): Chainable<void>
      /** Selecciona una factura en la lista y espera que el detalle la muestre. */
      selectInvoice(invoiceId: string, contractCode: string): Chainable<void>
      /** Fila de la lista de facturas. */
      invoiceRow(invoiceId: string): Chainable<JQuery<HTMLElement>>
      /**
       * Reemplaza el monto del cupon. No usa clear(): al vaciar el campo la app lo
       * vuelve a poner en 0 y escribir "100" terminaba en "1000".
       */
      setCouponAmount(amount: number): Chainable<void>
      /** Espera a que termine el alta de cliente, haya salido bien o mal. */
      waitForClientForm(): Chainable<void>
      /** Sale de Facturas y vuelve, para validar el estado final de la pantalla. */
      reopenInvoices(): Chainable<void>
      /** Toast global de feedback. */
      toast(): Chainable<JQuery<HTMLElement>>
      /** Lee una factura directamente del API (fuente de verdad persistida). */
      getInvoiceFromApi(invoiceId: string): Chainable<InvoiceApiRecord>
      /** Lee la lista de clientes del API. */
      getClientsFromApi(): Chainable<ClientApiRecord[]>
    }

    interface InvoiceApiRecord {
      id: string
      contractCode: string
      baseAmount: number
      couponCode: string
      couponAmount: number
      totalAmount: number
      status: 'DRAFT' | 'PENDING' | 'PAID' | 'FROZEN' | 'CANCELLED'
      notes: string
    }

    interface ClientApiRecord {
      id: string
      fullName: string
      email: string
      document: string
    }
  }
}

Cypress.Commands.add('resetDemoState', () => {
  cy.request('POST', '/api/dev/reset')
})

Cypress.Commands.add('loginAs', (role: DemoRole) => {
  cy.visit('/')
  cy.get('[data-testid="login-email"]').clear().type(credentialByRole[role])
  cy.get('[data-testid="login-password"]').clear().type(DEMO_PASSWORD, { log: false })
  cy.get('[data-testid="login-submit"]').click()
  cy.contains('Mesa de operaciones Leasy').should('be.visible')
})

Cypress.Commands.add('apiLoginAs', (role: DemoRole) => {
  return cy.request('POST', '/api/session/login', {
    email: credentialByRole[role],
    password: DEMO_PASSWORD,
  })
})

Cypress.Commands.add('openInvoices', () => {
  cy.get('[data-testid="nav-invoices"]').click()
  cy.get('[data-testid^="invoice-row-"]').should('have.length.greaterThan', 0)
})

Cypress.Commands.add('openClients', () => {
  cy.get('[data-testid="nav-clients"]').click()
  cy.get('[data-testid="client-submit"]').should('be.visible')
})

Cypress.Commands.add('selectInvoice', (invoiceId: string, contractCode: string) => {
  cy.get(`[data-testid="invoice-row-${invoiceId}"]`).click()
  cy.get('.detail-header h2').should('have.text', contractCode)
})

Cypress.Commands.add('invoiceRow', (invoiceId: string) => {
  return cy.get(`[data-testid="invoice-row-${invoiceId}"]`)
})

Cypress.Commands.add('setCouponAmount', (amount: number) => {
  cy.get('[data-testid="invoice-coupon-amount"]').type(`{selectall}${amount}`)
  cy.get('[data-testid="invoice-coupon-amount"]').should('have.value', String(amount))
})

Cypress.Commands.add('waitForClientForm', () => {
  // Mientras guarda, el boton dice "Guardando...". Sirve aunque el front no envie nada.
  cy.get('[data-testid="client-submit"]').should('have.text', 'Crear cliente')
})

Cypress.Commands.add('reopenInvoices', () => {
  cy.get('[data-testid="nav-overview"]').click()
  cy.contains('Panorama del workspace').should('be.visible')
  cy.get('[data-testid="nav-invoices"]').click()
})

Cypress.Commands.add('toast', () => {
  return cy.get('[data-testid="global-toast"]')
})

Cypress.Commands.add('getInvoiceFromApi', (invoiceId: string) => {
  return cy
    .request<Cypress.InvoiceApiRecord[]>('GET', '/api/invoices')
    .its('body')
    .then((invoices) => {
      const invoice = invoices.find((item) => item.id === invoiceId)
      expect(invoice, `factura ${invoiceId} en el API`).to.not.equal(undefined)
      return invoice as Cypress.InvoiceApiRecord
    })
})

Cypress.Commands.add('getClientsFromApi', () => {
  return cy.request<Cypress.ClientApiRecord[]>('GET', '/api/clients').its('body')
})

export {}
