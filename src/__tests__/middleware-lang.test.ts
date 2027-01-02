import { describe, it, expect, vi, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/rate-limiter', () => ({
  getClientIdentifier: vi.fn(() => 'test'),
  checkRateLimit: vi.fn(async () => ({ allowed: true, limit: 100, remaining: 99, resetTime: new Date() })),
}))

import { middleware } from '@/middleware'

describe('middleware: language handed over from the landing', () => {
  it('keeps ?lang=de as the app language and redirects to the clean URL', async () => {
    const res = await middleware(new NextRequest('https://app.stapelwerk.dev/auth/signup?lang=de'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('https://app.stapelwerk.dev/auth/signup')
    expect(res.cookies.get('bms_locale')?.value).toBe('de')
  })

  it('leaves unknown languages and API routes alone', async () => {
    for (const url of ['https://app.stapelwerk.dev/?lang=fr', 'https://app.stapelwerk.dev/api/health?lang=de']) {
      const res = await middleware(new NextRequest(url))
      expect(res.status).toBe(200)
      expect(res.cookies.get('bms_locale')).toBeUndefined()
    }
  })
})

// Self-hosted, the WebSocket service has a port of its own, which 'self' does not
// cover: the browser refused the terminal before it reached the server.
describe('middleware: what a page may connect to', () => {
  afterEach(() => vi.unstubAllEnvs())

  const connectSrc = async (): Promise<string[]> => {
    const res = await middleware(new NextRequest('http://localhost:3000/dashboard'))
    const policy = res.headers.get('content-security-policy')!.split('; ')
    return policy.find((directive) => directive.startsWith('connect-src'))!.split(' ')
  }

  it.each([
    ['ws://localhost:3001', 'ws://localhost:3001'],
    ['wss://stacks.example.com/behind/a/proxy', 'wss://stacks.example.com'],
  ])('the WebSocket service at %s', async (url, origin) => {
    vi.stubEnv('NEXT_PUBLIC_WS_URL', url)
    expect(await connectSrc()).toContain(origin)
  })

  it('nothing more, whatever the setting contains', async () => {
    vi.stubEnv('NEXT_PUBLIC_WS_URL', '')
    const plain = await connectSrc()
    vi.stubEnv('NEXT_PUBLIC_WS_URL', '; script-src *')
    expect(await connectSrc()).toEqual(plain)
  })
})
