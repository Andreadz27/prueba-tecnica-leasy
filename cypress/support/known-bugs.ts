/**
 * Pruebas que fallan a proposito porque exponen un bug documentado en
 * candidate-submission/BUG_REPORTS.md.
 *
 * - Por defecto se ejecutan (y fallan): asi el bug queda visible en el reporte.
 * - Para correr solo la regresion "verde" (por ejemplo en un pipeline de CI mientras
 *   el bug sigue abierto):
 *
 *     npx cypress run --expose skipKnownBugs=true
 *
 * Se usa Cypress.expose() y no Cypress.env() porque el proyecto tiene
 * `allowCypressEnv: false` en cypress.config.ts.
 *
 * Cuando el bug se corrija, basta con cambiar `itBug(...)` por `it(...)`.
 */
export function itBug(bugId: string, title: string, fn: Mocha.Func): Mocha.Test {
  const fullTitle = `[${bugId}] ${title}`
  const skipKnownBugs = String(Cypress.expose('skipKnownBugs')) === 'true'

  return skipKnownBugs ? it.skip(fullTitle, fn) : it(fullTitle, fn)
}
