/**
 * Minimal in-memory login throttle for the credentials provider.
 *
 * ponytail: process-local Map, resets on restart and is per-instance — it
 * raises the bar for online brute force / credential stuffing on a single
 * self-host node, which is the AGPL audience. For a multi-instance hosted
 * deployment, move this to a shared store (Redis) keyed the same way.
 *
 * Sliding lockout: after MAX_FAILURES within WINDOW_MS, further attempts for
 * that key are refused until the window since the last failure elapses.
 */

const MAX_FAILURES = 5
/** For one address from all senders together. Five would let anybody lock its owner out. */
export const MAX_FAILURES_TOTAL = 50
const WINDOW_MS = 15 * 60 * 1000 // 15 minutes
const MAX_KEYS = 10_000 // the oldest address makes room, or made-up ones would fill the memory

interface Attempt {
  failures: number
  firstAt: number
  lastAt: number
}

const attempts = new Map<string, Attempt>()

/** Normalize the throttle key (email) so casing/whitespace can't split buckets. */
function keyOf(email: string): string {
  return email.toLowerCase().trim()
}

/** True when the key is currently locked out (too many recent failures). */
export function isLockedOut(email: string, now: number = Date.now(), max: number = MAX_FAILURES): boolean {
  const a = attempts.get(keyOf(email))
  if (!a) return false
  if (now - a.lastAt > WINDOW_MS) {
    attempts.delete(keyOf(email))
    return false
  }
  return a.failures >= max
}

/** Record a failed login; call after a rejected password. */
export function recordFailure(email: string, now: number = Date.now()): void {
  const k = keyOf(email)
  const a = attempts.get(k)
  if (!a || now - a.lastAt > WINDOW_MS) {
    if (!a && attempts.size >= MAX_KEYS) {
      for (const oldest of attempts.keys()) {
        attempts.delete(oldest)
        break
      }
    }
    attempts.set(k, { failures: 1, firstAt: now, lastAt: now })
    return
  }
  a.failures += 1
  a.lastAt = now
}

/** Undo one recordFailure: the try said nothing about the password. */
export function takeBack(email: string): void {
  const a = attempts.get(keyOf(email))
  if (a && a.failures > 0) a.failures -= 1
}

/** Clear the counter on a successful login. */
export function recordSuccess(email: string): void {
  attempts.delete(keyOf(email))
}

/** Sender and address as one key. An address has no space, so none can pose as the other. */
export const senderKey = (email: string, sender: string): string => `${keyOf(email)} ${sender}`

/** Clear an address for all senders, after its owner set a new password. */
export function clearLockouts(email: string): void {
  const all = `${keyOf(email)} `
  for (const key of attempts.keys()) if (`${key} `.startsWith(all)) attempts.delete(key)
}

/** Test helper: wipe all state. */
export function _resetThrottle(): void {
  attempts.clear()
}
