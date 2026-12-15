/**
 * Datos semilla conocidos del API mock (server/data.ts).
 * Centralizarlos aqui evita "numeros magicos" en los specs: si cambia la semilla,
 * se ajusta un solo archivo.
 */
export type DemoRole = 'admin' | 'ops' | 'viewer'

export const DEMO_PASSWORD = 'Leasy2026!'

export const credentialByRole: Record<DemoRole, string> = {
  admin: 'admin@leasy.pe',
  ops: 'ops@leasy.pe',
  viewer: 'audit@leasy.pe',
}

export const INVOICES = {
  pending: { id: 'inv-001', code: 'CT-PE-3101', base: 1250, coupon: 50, total: 1200 },
  frozen: { id: 'inv-002', code: 'CT-PE-3102', base: 980, coupon: 0, total: 980 },
  draft: { id: 'inv-003', code: 'CT-PE-3103', base: 750, coupon: 0, total: 750 },
  paid: { id: 'inv-004', code: 'CT-PE-3104', base: 1460, coupon: 10, total: 1450 },
} as const

export const SEED_CLIENT = {
  fullName: 'Ana Torres',
  email: 'ana.torres@leasy.pe',
  document: '72318455',
} as const

/** Genera un cliente valido y unico por ejecucion (evita colisiones entre corridas). */
export function buildClient(overrides: Partial<NewClient> = {}): NewClient {
  const uid = `${Date.now()}${Cypress._.random(100, 999)}`
  return {
    fullName: `Cliente QA ${uid}`,
    email: `qa.${uid}@leasy.pe`,
    document: uid.slice(-8),
    city: 'Lima',
    segment: 'Nuevos',
    ...overrides,
  }
}

export interface NewClient {
  fullName: string
  email: string
  document: string
  city: string
  segment: string
}
