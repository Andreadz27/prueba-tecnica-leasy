import { itBug } from '../support/known-bugs'
import { buildClient, SEED_CLIENT, type NewClient } from '../support/seed'

/**
 * Reglas: email unico (sin distinguir mayusculas/minusculas) y todos los campos
 * obligatorios.
 */
function fillClientForm(client: NewClient) {
  cy.get('[data-testid="client-full-name"]').clear().type(client.fullName)
  cy.get('[data-testid="client-email"]').clear().type(client.email)
  cy.get('[data-testid="client-document"]').clear().type(client.document)
  cy.get('[data-testid="client-city"]').select(client.city)
  cy.get('[data-testid="client-segment"]').select(client.segment)
}

describe('Clientes - alta y validaciones', () => {
  beforeEach(() => {
    cy.resetDemoState()
    cy.intercept('POST', '/api/clients').as('createClient')
    cy.loginAs('ops')
    cy.openClients()
  })

  it('crea un cliente valido, lo muestra en la base y actualiza el contador', () => {
    const client = buildClient({ city: 'Cusco', segment: 'Renovacion' })
    fillClientForm(client)
    cy.get('[data-testid="client-submit"]').click()

    cy.wait('@createClient').its('response.statusCode').should('eq', 201)
    cy.toast().should('contain.text', `Cliente creado: ${client.fullName}`)
    cy.get('[data-testid^="client-row-"]')
      .first()
      .should('contain.text', client.fullName)
      .and('contain.text', client.email)
      .and('contain.text', 'Cusco')
    cy.get('.header-meta').should('contain.text', '5 clientes')
  })

  it('rechaza un email duplicado exacto con un mensaje claro', () => {
    fillClientForm(buildClient({ email: SEED_CLIENT.email }))
    cy.get('[data-testid="client-submit"]').click()

    cy.wait('@createClient').its('response.statusCode').should('eq', 409)
    cy.toast().should('have.class', 'is-error').and('contain.text', 'Ya existe un cliente con ese email')
    cy.getClientsFromApi().should('have.length', 4)
  })

  it('rechaza el formulario vacio e informa que los campos son obligatorios', () => {
    cy.get('[data-testid="client-submit"]').click()

    cy.wait('@createClient').its('response.statusCode').should('eq', 400)
    cy.toast()
      .should('have.class', 'is-error')
      .and('contain.text', 'Todos los campos del cliente son obligatorios')
    cy.getClientsFromApi().should('have.length', 4)
  })

  itBug('BUG-08', 'rechaza un email duplicado con distinta capitalizacion', () => {
    fillClientForm(buildClient({ email: SEED_CLIENT.email.toUpperCase() }))
    cy.get('[data-testid="client-submit"]').click()

    cy.wait('@createClient').its('response.statusCode').should('eq', 409)
    cy.getClientsFromApi().then((clients) => {
      const matches = clients.filter(
        (client) => client.email.toLowerCase() === SEED_CLIENT.email.toLowerCase(),
      )
      expect(matches, 'clientes con el mismo email').to.have.length(1)
    })
  })

  itBug('BUG-09', 'no permite crear un cliente con campos obligatorios en blanco (solo espacios)', () => {
    const client = buildClient()
    cy.get('[data-testid="client-full-name"]').clear().type('   ')
    cy.get('[data-testid="client-email"]').clear().type(client.email)
    cy.get('[data-testid="client-document"]').clear().type('   ')
    cy.get('[data-testid="client-submit"]').click()

    cy.waitForClientForm()

    // Valido tanto si lo bloquea el front (no hay request) como el back (400)
    cy.getClientsFromApi().then((clients) => {
      expect(clients.map((item) => item.email)).to.not.include(client.email)
    })
  })

  itBug('BUG-10', 'si la creacion falla, el formulario conserva lo que escribio el usuario', () => {
    const client = buildClient({ email: SEED_CLIENT.email })
    fillClientForm(client)
    cy.get('[data-testid="client-submit"]').click()
    cy.wait('@createClient').its('response.statusCode').should('eq', 409)
    cy.waitForClientForm()
    cy.toast().should('have.class', 'is-error')

    cy.get('[data-testid="client-full-name"]').should('have.value', client.fullName)
    cy.get('[data-testid="client-email"]').should('have.value', client.email)
    cy.get('[data-testid="client-document"]').should('have.value', client.document)
  })
})
