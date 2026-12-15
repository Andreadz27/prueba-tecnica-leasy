import { itBug } from '../support/known-bugs'
import { INVOICES } from '../support/seed'

/**
 * Riesgo: release del 22-mar ("el listado dejo de recargar toda la tabla despues de
 * cada accion"). Reglas: los cambios de estado se reflejan en lista y filtro sin
 * recargar; detalle y lista deben ser consistentes.
 */
describe('Sincronizacion entre lista, detalle y filtro', () => {
  beforeEach(() => {
    cy.resetDemoState()
    cy.loginAs('admin')
    cy.openInvoices()
  })

  itBug('BUG-06', 'tras pagar, la fila de la lista muestra el nuevo estado sin refrescar', () => {
    cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)
    cy.get('[data-testid="invoice-pay"]').click()
    cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Paid')

    cy.invoiceRow(INVOICES.pending.id).find('.status-chip').should('have.text', 'Paid')
  })

  itBug('BUG-06', 'tras aplicar un cupon, la fila de la lista muestra el nuevo total', () => {
    cy.selectInvoice(INVOICES.draft.id, INVOICES.draft.code)
    cy.get('[data-testid="invoice-coupon-code"]').clear().type('QA100')
    cy.setCouponAmount(100)
    cy.get('[data-testid="invoice-save"]').click()
    cy.toast().should('contain.text', 'Factura actualizada')

    cy.invoiceRow(INVOICES.draft.id).should('contain.text', '650.00')
  })

  itBug('BUG-06', 'con filtro Pending activo, una factura pagada deja de aparecer en la lista', () => {
    cy.get('[data-testid="invoice-status-filter"]').select('PENDING')
    cy.invoiceRow(INVOICES.pending.id).should('be.visible')
    cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)

    cy.get('[data-testid="invoice-pay"]').click()
    cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Paid')

    cy.invoiceRow(INVOICES.pending.id).should('not.exist')
  })

  itBug('BUG-06', 'volver a una factura editada no revierte ni pisa el cupon guardado (perdida de datos)', () => {
    // 1. Guardar un cupon en la factura draft
    cy.selectInvoice(INVOICES.draft.id, INVOICES.draft.code)
    cy.get('[data-testid="invoice-coupon-code"]').clear().type('QA100')
    cy.setCouponAmount(100)
    cy.get('[data-testid="invoice-save"]').click()
    cy.toast().should('contain.text', 'Factura actualizada')

    // 2. Ir a otra factura y volver
    cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)
    cy.selectInvoice(INVOICES.draft.id, INVOICES.draft.code)

    // 3. El detalle debe mostrar lo persistido
    cy.get('[data-testid="invoice-coupon-code"]').should('have.value', 'QA100')

    // 4. Editar solo la nota y guardar no debe borrar el cupon
    cy.get('[data-testid="invoice-notes"]').clear().type('Solo cambio la nota')
    cy.get('[data-testid="invoice-save"]').click()
    cy.getInvoiceFromApi(INVOICES.draft.id).should((invoice) => {
      expect(invoice.couponCode).to.eq('QA100')
      expect(invoice.totalAmount).to.eq(650)
    })
  })

  itBug('BUG-07', 'al filtrar, el detalle muestra una factura que pertenece al filtro', () => {
    // La factura correcta aparece un instante y la recarga la reemplaza: se valida el
    // estado final, no ese parpadeo.
    cy.intercept('GET', '/api/invoices').as('reload')
    cy.get('[data-testid="invoice-status-filter"]').select('PAID')
    cy.wait('@reload')
    cy.reopenInvoices()

    cy.get('[data-testid^="invoice-row-"]').should('have.length', 1)
    cy.invoiceRow(INVOICES.paid.id).should('be.visible')

    cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Paid')
    cy.get('.detail-header h2').should('have.text', INVOICES.paid.code)
  })

  itBug('BUG-07', 'un filtro sin resultados muestra el estado vacio y ningun detalle', () => {
    cy.intercept('GET', '/api/invoices').as('reload')
    cy.get('[data-testid="invoice-status-filter"]').select('CANCELLED')
    cy.wait('@reload')

    // El mensaje aparece un instante y la recarga lo pisa: se valida el estado final.
    cy.reopenInvoices()

    cy.contains('No hay facturas visibles').should('be.visible')
    cy.get('[data-testid="selected-invoice-status"]').should('not.exist')
  })

  it('el filtro muestra solo las facturas de cada estado', () => {
    const rows = '[data-testid^="invoice-row-"]'
    const cases = [
      { status: 'DRAFT', invoice: INVOICES.draft },
      { status: 'PENDING', invoice: INVOICES.pending },
      { status: 'PAID', invoice: INVOICES.paid },
      { status: 'FROZEN', invoice: INVOICES.frozen },
    ]

    // Cada cambio de filtro recarga la data: se espera esa respuesta antes de validar.
    cy.intercept('GET', '/api/invoices').as('reload')

    cases.forEach(({ status, invoice }) => {
      cy.get('[data-testid="invoice-status-filter"]').select(status)
      cy.wait('@reload')
      cy.get(rows).should('have.length', 1)
      cy.invoiceRow(invoice.id).should('be.visible')
    })

    cy.get('[data-testid="invoice-status-filter"]').select('ALL')
    cy.wait('@reload')
    cy.get(rows).should('have.length', 4)
  })

  it('despues de "Refrescar", lista y filtro reflejan el ultimo estado persistido', () => {
    // Control: confirma que el dato SI se persiste y que el problema de BUG-06 es de
    // sincronizacion del estado del front, no de backend.
    cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)
    cy.get('[data-testid="invoice-pay"]').click()
    cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Paid')

    cy.get('[data-testid="invoice-refresh"]').click()
    cy.invoiceRow(INVOICES.pending.id).find('.status-chip').should('have.text', 'Paid')

    cy.get('[data-testid="invoice-status-filter"]').select('PAID')
    cy.invoiceRow(INVOICES.pending.id).should('be.visible')
    cy.invoiceRow(INVOICES.paid.id).should('be.visible')
  })

  it('los contadores del overview se actualizan tras un cambio de estado', () => {
    cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)
    cy.get('[data-testid="invoice-freeze"]').click()
    cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Frozen')

    cy.get('[data-testid="nav-overview"]').click()
    cy.contains('.stat-card', 'Pendientes').find('strong').should('have.text', '0')
    cy.contains('.stat-card', 'Congeladas').find('strong').should('have.text', '2')
  })
})
