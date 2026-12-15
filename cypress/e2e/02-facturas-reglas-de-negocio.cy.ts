import { itBug } from '../support/known-bugs'
import { INVOICES } from '../support/seed'

/**
 * Riesgo: release del 20-mar (cupones por monto fijo) y reglas de estado.
 * Reglas: total > 0, cupon no deja total negativo, CANCELLED no editable,
 * FROZEN no se puede pagar.
 */
describe('Facturas - reglas de negocio', () => {
  beforeEach(() => {
    cy.resetDemoState()
  })

  describe('Cupones por monto fijo', () => {
    it('un cupon valido recalcula el total, persiste y sobrevive a un refresco', () => {
      const coupon = { code: 'QA100', amount: 100 }
      const expectedTotal = INVOICES.draft.base - coupon.amount // 650

      cy.intercept('PATCH', `/api/invoices/${INVOICES.draft.id}`).as('save')
      cy.loginAs('ops')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.draft.id, INVOICES.draft.code)

      cy.get('[data-testid="invoice-coupon-code"]').clear().type(coupon.code)
      cy.setCouponAmount(coupon.amount)
      cy.get('[data-testid="invoice-total-preview"]').should('contain.text', '650.00')

      cy.get('[data-testid="invoice-save"]').click()
      cy.wait('@save').its('response.statusCode').should('eq', 200)
      cy.toast().should('contain.text', 'Factura actualizada')

      // Fuente de verdad: lo persistido en el API
      cy.getInvoiceFromApi(INVOICES.draft.id).should((invoice) => {
        expect(invoice.couponCode).to.eq(coupon.code)
        expect(invoice.couponAmount).to.eq(coupon.amount)
        expect(invoice.totalAmount).to.eq(expectedTotal)
      })

      // Persistencia en UI tras recargar la data
      cy.get('[data-testid="invoice-refresh"]').click()
      cy.invoiceRow(INVOICES.draft.id).should('contain.text', '650.00')
      cy.get('[data-testid="invoice-coupon-code"]').should('have.value', coupon.code)
    })

    it('acepta el limite valido: cupon que deja el total en 0.01', () => {
      cy.request('PATCH', `/api/invoices/${INVOICES.draft.id}`, {
        couponCode: 'LIMITE',
        couponAmount: INVOICES.draft.base - 0.01,
        notes: 'limite valido',
      })
        .its('body.totalAmount')
        .should('eq', 0.01)
    })

    itBug('BUG-04', 'la UI no permite guardar un cupon mayor al monto base', () => {
      cy.intercept('PATCH', `/api/invoices/${INVOICES.draft.id}`).as('save')
      cy.loginAs('ops')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.draft.id, INVOICES.draft.code)

      cy.get('[data-testid="invoice-coupon-code"]').clear().type('BIG900')
      cy.setCouponAmount(900)
      cy.get('[data-testid="invoice-save"]').click()

      cy.wait('@save').its('response.statusCode').should('be.oneOf', [400, 409, 422])
      cy.toast().should('have.class', 'is-error')
      cy.getInvoiceFromApi(INVOICES.draft.id).its('totalAmount').should('eq', INVOICES.draft.total)
    })

    // Particiones invalidas probadas directo contra el API (rapido y sin ruido de UI)
    const invalidCoupons = [
      { label: 'total negativo (cupon > base)', amount: 900 },
      { label: 'total exactamente 0 (cupon = base)', amount: 750 },
      { label: 'cupon negativo (incrementa el total)', amount: -100 },
      { label: 'monto no numerico', amount: 'abc' },
    ]

    invalidCoupons.forEach(({ label, amount }) => {
      itBug('BUG-04', `el API rechaza un cupon invalido: ${label}`, () => {
        cy.request({
          method: 'PATCH',
          url: `/api/invoices/${INVOICES.draft.id}`,
          body: { couponCode: 'INVALIDO', couponAmount: amount, notes: 'n' },
          failOnStatusCode: false,
        })
          .its('status')
          .should('be.oneOf', [400, 409, 422])

        cy.getInvoiceFromApi(INVOICES.draft.id).its('totalAmount').should('eq', INVOICES.draft.total)
      })
    })
  })

  describe('Notas operativas', () => {
    it('una nota guardada persiste al refrescar y al cambiar de factura', () => {
      const note = 'Nota guardada desde Cypress'

      cy.intercept('PATCH', `/api/invoices/${INVOICES.pending.id}`).as('save')
      cy.loginAs('ops')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)

      cy.get('[data-testid="invoice-notes"]').clear().type(note)
      cy.get('[data-testid="invoice-save"]').click()
      cy.wait('@save').its('response.statusCode').should('eq', 200)
      cy.getInvoiceFromApi(INVOICES.pending.id).its('notes').should('eq', note)

      // Se refresca antes de cambiar de factura para no mezclar este caso con BUG-06.
      cy.intercept('GET', '/api/invoices').as('reload')
      cy.get('[data-testid="invoice-refresh"]').click()
      cy.wait('@reload')
      cy.contains('Recargando data...').should('not.exist')

      cy.selectInvoice(INVOICES.frozen.id, INVOICES.frozen.code)
      cy.selectInvoice(INVOICES.pending.id, INVOICES.pending.code)
      cy.get('[data-testid="invoice-notes"]').should('have.value', note)
    })
  })

  describe('Estados', () => {
    it('una factura DRAFT se puede congelar', () => {
      cy.loginAs('ops')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.draft.id, INVOICES.draft.code)

      cy.get('[data-testid="invoice-freeze"]').click()
      cy.toast().should('contain.text', 'Factura congelada')
      cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Frozen')
      cy.getInvoiceFromApi(INVOICES.draft.id).its('status').should('eq', 'FROZEN')
    })

    it('una factura PAID no se puede congelar y se informa el motivo', () => {
      cy.intercept('POST', `/api/invoices/${INVOICES.paid.id}/freeze`).as('freeze')
      cy.loginAs('ops')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.paid.id, INVOICES.paid.code)

      cy.get('[data-testid="invoice-freeze"]').click()
      cy.wait('@freeze').its('response.statusCode').should('eq', 409)
      cy.toast()
        .should('have.class', 'is-error')
        .and('contain.text', 'Solo puedes congelar facturas draft o pending')
      cy.getInvoiceFromApi(INVOICES.paid.id).its('status').should('eq', 'PAID')
    })

    it('una factura FROZEN no se puede pagar y se informa el motivo', () => {
      cy.intercept('POST', `/api/invoices/${INVOICES.frozen.id}/pay`).as('pay')
      cy.loginAs('admin')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.frozen.id, INVOICES.frozen.code)

      cy.get('[data-testid="invoice-pay"]').click()
      cy.wait('@pay').its('response.statusCode').should('eq', 409)

      cy.toast()
        .should('have.class', 'is-error')
        .and('contain.text', 'No se puede pagar una factura congelada')
      cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Frozen')
      cy.getInvoiceFromApi(INVOICES.frozen.id).its('status').should('eq', 'FROZEN')
    })

    it('al descongelar una factura vuelve a PENDING y ya se puede pagar', () => {
      cy.loginAs('admin')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.frozen.id, INVOICES.frozen.code)

      cy.get('[data-testid="invoice-unfreeze"]').click()
      cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Pending')

      cy.get('[data-testid="invoice-pay"]').click()
      cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Paid')
      cy.getInvoiceFromApi(INVOICES.frozen.id).its('status').should('eq', 'PAID')
    })

    it('no se puede pagar una factura cancelada ni cancelar una pagada', () => {
      cy.apiLoginAs('admin')
      cy.request('POST', `/api/invoices/${INVOICES.draft.id}/cancel`)

      cy.request({ method: 'POST', url: `/api/invoices/${INVOICES.draft.id}/pay`, failOnStatusCode: false })
        .its('body.message')
        .should('eq', 'No se puede pagar una factura cancelada')

      cy.request({ method: 'POST', url: `/api/invoices/${INVOICES.paid.id}/cancel`, failOnStatusCode: false })
        .its('body.message')
        .should('eq', 'No se puede cancelar una factura pagada')
    })

    itBug('BUG-05', 'una factura CANCELLED no se puede editar', () => {
      cy.intercept('PATCH', `/api/invoices/${INVOICES.draft.id}`).as('save')
      cy.loginAs('admin')
      cy.openInvoices()
      cy.selectInvoice(INVOICES.draft.id, INVOICES.draft.code)
      cy.get('[data-testid="invoice-cancel"]').click()
      cy.get('[data-testid="selected-invoice-status"]').should('have.text', 'Cancelled')

      cy.get('[data-testid="invoice-notes"]').clear().type('Editada estando cancelada')
      cy.setCouponAmount(100)

      // Si el campo/boton esta deshabilitado tambien es un diseno valido
      cy.get('[data-testid="invoice-save"]').then(($btn) => {
        if ($btn.is(':disabled')) {
          return
        }
        cy.wrap($btn).click()
        cy.wait('@save').its('response.statusCode').should('be.oneOf', [400, 409, 422])
        cy.toast().should('have.class', 'is-error')
      })

      cy.getInvoiceFromApi(INVOICES.draft.id).should((invoice) => {
        expect(invoice.notes).to.not.eq('Editada estando cancelada')
        expect(invoice.couponAmount).to.eq(INVOICES.draft.coupon)
      })
    })
  })
})
