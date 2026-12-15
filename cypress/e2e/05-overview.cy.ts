import { buildClient, INVOICES } from '../support/seed'

/**
 * Overview: los contadores salen del mismo estado que la lista de facturas.
 * El cambio de contadores tras una accion esta en 03-sincronizacion-lista-detalle.
 */
function expectSeedCounters() {
  const expected = { Clientes: '4', Facturas: '4', Pendientes: '1', Congeladas: '1' }

  Object.entries(expected).forEach(([title, value]) => {
    cy.contains('.stat-card', title).find('strong').should('have.text', value)
  })
}

describe('Overview', () => {
  beforeEach(() => {
    cy.resetDemoState()
  })

  it('muestra los contadores de la data inicial', () => {
    cy.loginAs('ops')
    expectSeedCounters()
  })

  it('"Reset demo data" restaura clientes y facturas', () => {
    // Se ensucia la data por API para que el reset tenga algo que restaurar.
    cy.request('POST', '/api/clients', buildClient())
    cy.request('POST', `/api/invoices/${INVOICES.pending.id}/pay`)

    cy.loginAs('ops')
    cy.get('.header-meta').should('contain.text', '5 clientes')
    cy.contains('.stat-card', 'Pendientes').find('strong').should('have.text', '0')

    cy.get('[data-testid="reset-demo-data"]').click()
    cy.toast().should('contain.text', 'Estado demo restaurado')
    expectSeedCounters()
    cy.getInvoiceFromApi(INVOICES.pending.id).its('status').should('eq', 'PENDING')
  })
})
