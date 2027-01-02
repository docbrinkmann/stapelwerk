/**
 * Edge-compatible sliding-window rate limiter.
 *
 * Plain in-memory implementation. The previous version emulated a Redis
 * subset for @upstash/ratelimit, but guessed the Lua script's argument
 * order wrong — in production every first request was rejected with
 * remaining=0 (development skips rate limiting entirely, so it was never
 * exercised until the first real deployment).
 *
 * ponytail: per-instance memory store — swap for Redis when the app runs
 * on more than one instance.
 */

interface WindowConfig {
  limit: number;
  windowMs: number;
}

const WINDOWS: Record<'api' | 'public' | 'strict' | 'auth' | 'signup' | 'mail', WindowConfig> = {
  api: { limit: 1000, windowMs: 15 * 60_000 },
  public: { limit: 10_000, windowMs: 60 * 60_000 },
  strict: { limit: 100, windowMs: 60_000 },
  auth: { limit: 200, windowMs: 15 * 60_000 },
  // Account mails: per client IP and per address, so sign-up and password
  // reset can't be used to flood an inbox.
  signup: { limit: 10, windowMs: 60 * 60_000 },
  mail: { limit: 3, windowMs: 60 * 60_000 },
};

// key -> sorted request timestamps within the current window
const hits = new Map<string, number[]>();
const LONGEST_WINDOW_MS = Math.max(...Object.values(WINDOWS).map((w) => w.windowMs));
/** Without a proxy in front the sender names itself: made-up ones must not fill the memory. */
const MAX_KEYS = 50_000;
let lastCleanup = 0;

/** Test helper: how many senders are remembered. */
export const _trackedSenders = (): number => hits.size;

export async function checkRateLimit(
  limiterType: keyof typeof WINDOWS,
  identifier: string
): Promise<{
  allowed: boolean;
  limit: number;
  remaining: number;
  resetTime: Date;
}> {
  const { limit, windowMs } = WINDOWS[limiterType];
  const key = `${limiterType}:${identifier.slice(0, 300)}`; // an address is at most 254 long
  const now = Date.now();
  const cutoff = now - windowMs;

  const stamps = (hits.get(key) ?? []).filter((t) => t > cutoff);
  const allowed = stamps.length < limit;
  if (allowed) stamps.push(now);
  hits.set(key, stamps);

  // Cleanup so the map doesn't grow unbounded: expired senders once a minute, and
  // the one seen first for every one too many
  if (hits.size > 10_000 && now - lastCleanup > 60_000) {
    lastCleanup = now;
    for (const [k, v] of hits) {
      if (v.length === 0 || v[v.length - 1] <= now - LONGEST_WINDOW_MS) hits.delete(k);
    }
  }
  if (hits.size > MAX_KEYS) {
    for (const first of hits.keys()) {
      hits.delete(first);
      break;
    }
  }

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - stamps.length),
    resetTime: new Date((stamps[0] ?? now) + windowMs),
  };
}

/**
 * Get client identifier from request
 * Prioritizes: x-forwarded-for > x-real-ip > remoteAddress
 */
export function getClientIdentifier(req: {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}): string {
  const forwarded = req.headers['x-forwarded-for'];
  const realIp = req.headers['x-real-ip'];

  if (forwarded) {
    return Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0].trim();
  }

  if (realIp) {
    return Array.isArray(realIp) ? realIp[0] : realIp;
  }

  return req.socket?.remoteAddress || '127.0.0.1';
}
