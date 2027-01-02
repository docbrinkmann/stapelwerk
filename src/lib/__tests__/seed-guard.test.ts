import { describe, it, expect } from 'vitest'
import { hasPublicPassword, initialAdminPassword, shouldResetCatalog, shouldSeedDemoUser } from '~/prisma/seed-guard'
import { hashPassword } from '@/lib/password'

describe('shouldSeedDemoUser — no known-password admin on the hosted instance', () => {
  it('self-host and dev keep the demo login as the initial admin', () => {
    expect(shouldSeedDemoUser({})).toBe(true)
    expect(shouldSeedDemoUser({ NODE_ENV: 'production' })).toBe(true)
    expect(shouldSeedDemoUser({ BILLING_ENABLED: 'false' })).toBe(true)
  })

  it('the hosted instance (BILLING_ENABLED=true) never seeds it', () => {
    expect(shouldSeedDemoUser({ BILLING_ENABLED: 'true', NODE_ENV: 'production' })).toBe(false)
  })
})

describe('initialAdminPassword — nobody can look up the first login', () => {
  it.each([undefined, '', 'changeme', 'demo1234', 'nine-char'])('makes one up for %j', (SEED_DEMO_PASSWORD) => {
    const first = initialAdminPassword({ SEED_DEMO_PASSWORD })
    expect(first.generated).toBe(true)
    expect(first.password).not.toBe(SEED_DEMO_PASSWORD)
    expect(first.password.length).toBeGreaterThanOrEqual(20)
    expect(initialAdminPassword({ SEED_DEMO_PASSWORD }).password).not.toBe(first.password)
  })

  it('takes a chosen one as it is', () => {
    expect(initialAdminPassword({ SEED_DEMO_PASSWORD: 'my own choice' })).toEqual({ password: 'my own choice', generated: false })
  })

  it('recognises accounts that still have an old public default', () => {
    expect(hasPublicPassword(hashPassword('changeme'))).toBe(true)
    expect(hasPublicPassword(hashPassword('demo1234'))).toBe(true)
    expect(hasPublicPassword(hashPassword('my own choice'))).toBe(false)
    expect(hasPublicPassword(null)).toBe(false) // locked on purpose
  })
})

describe('shouldResetCatalog — protects the prod catalog from destructive re-seeds', () => {
  it('is OFF by default so a normal deploy (migrate → seed) never wipes', () => {
    expect(shouldResetCatalog({})).toBe(false)
    expect(shouldResetCatalog({ NODE_ENV: 'production' })).toBe(false)
    // A stray NODE_ENV=development on a prod box must NOT trigger a wipe on its own.
    expect(shouldResetCatalog({ NODE_ENV: 'development' })).toBe(false)
  })

  it('opts in only with an explicit SEED_RESET=true (dev)', () => {
    expect(shouldResetCatalog({ SEED_RESET: 'true', NODE_ENV: 'development' })).toBe(true)
    expect(shouldResetCatalog({ SEED_RESET: 'true' })).toBe(true)
  })

  it('HARD-REFUSES a reset in production even when SEED_RESET=true', () => {
    expect(() => shouldResetCatalog({ SEED_RESET: 'true', NODE_ENV: 'production' })).toThrow(/production/i)
  })
})
