import { randomBytes } from 'crypto'
import { verifyPassword } from '../src/lib/password'

/**
 * Guard for the seed's destructive catalog reset.
 *
 * The seed upserts services + categories by slug, so it is idempotent and does
 * NOT need to wipe anything on a normal run (e.g. the `migrate` service running
 * `tsx prisma/seed.ts` on every deploy). A reset is only useful against a local
 * dev DB to drop entries that were removed from the seed.
 *
 * Fail-safe by design:
 *  - OFF unless SEED_RESET=true is set explicitly, so a stray NODE_ENV on a prod
 *    box can never wipe the catalog.
 *  - HARD-REFUSED in production, so the live catalog + community submissions
 *    (service_imports) can never be destroyed by a deploy that runs the seed.
 */
/**
 * Guard for the seeded login (demo@stapelwerk.dev, admin). Self-host and dev
 * keep it as the initial single-user admin. The hosted instance
 * (BILLING_ENABLED=true) never gets it.
 */
export function shouldSeedDemoUser(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.BILLING_ENABLED !== 'true'
}

/** Earlier defaults, readable in the public repository. */
const PUBLIC_PASSWORDS = ['changeme', 'demo1234']

/**
 * Password for the initial admin: SEED_DEMO_PASSWORD, or a made-up one when that
 * is empty, one of the old public defaults, or shorter than the app allows.
 */
export function initialAdminPassword(
  env: Record<string, string | undefined> = process.env,
): { password: string; generated: boolean } {
  const chosen = env.SEED_DEMO_PASSWORD ?? ''
  return chosen.length < 10 || PUBLIC_PASSWORDS.includes(chosen)
    ? { password: randomBytes(15).toString('base64url'), generated: true }
    : { password: chosen, generated: false }
}

/** True when an account still has one of the old public defaults. */
export function hasPublicPassword(passwordHash: string | null): boolean {
  return passwordHash !== null && PUBLIC_PASSWORDS.some((p) => verifyPassword(p, passwordHash))
}

export function shouldResetCatalog(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.SEED_RESET !== 'true') return false
  if (env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to reset the catalog: SEED_RESET=true with NODE_ENV=production. ' +
        'The seed upserts idempotently and must never wipe the production catalog or community submissions.',
    )
  }
  return true
}
