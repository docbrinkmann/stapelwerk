import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const queryRaw = vi.fn()
vi.mock('@/lib/db-utils', () => ({
  prisma: { $queryRaw: (...a: unknown[]) => queryRaw(...a), services: { count: async () => 75 } },
}))

const PAST_CACHE_MS = 31_000
const check = async () => (await import('../route')).GET(new NextRequest('http://localhost/api/health'))

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.resetModules() // the route caches its last result at module level
    vi.useFakeTimers()
    queryRaw.mockReset().mockResolvedValue([{ version: 'PostgreSQL 18' }])
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('a slow first check after a restart does not turn the next one red', async () => {
    queryRaw.mockImplementationOnce(async () => {
      vi.advanceTimersByTime(600) // cold connection pool
      return [{ test: 1 }]
    })
    expect((await check()).status).toBe(200)

    vi.advanceTimersByTime(PAST_CACHE_MS)
    expect((await check()).status).toBe(200)
  })

  it('reports slow and failed API calls but stays 200: the app still serves', async () => {
    const { performanceMonitor } = await import('@/lib/monitoring/performance-monitor')
    const call = { endpoint: 'services.checkImageUpdates', method: 'QUERY', timestamp: new Date() }
    performanceMonitor.recordMetric({ ...call, responseTime: 681, statusCode: 200 })
    performanceMonitor.recordMetric({ ...call, responseTime: 3, statusCode: 400 })

    const res = await check()
    const body = await res.json()
    expect(body.components.performance).toMatchObject({ status: 'unhealthy', details: { totalRequests: 2, errorRate: 50 } })
    expect([res.status, body.status]).toEqual([200, 'healthy'])
  })

  it('tells visitors whether it works, not what it runs on or why it fails', async () => {
    expect(await (await check()).text()).not.toContain('PostgreSQL')
    queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432'))
    vi.advanceTimersByTime(PAST_CACHE_MS)
    const text = await (await check()).text()
    expect(text).toContain('unhealthy')
    expect(text).not.toMatch(/ECONNREFUSED|10\.0\.0\.5/)
  })

  it('is 503 while the database is down and 200 on the first check after it is back', async () => {
    queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED'))
    expect((await check()).status).toBe(503)

    queryRaw.mockResolvedValue([{ version: 'PostgreSQL 18' }])
    vi.advanceTimersByTime(PAST_CACHE_MS)
    expect((await check()).status).toBe(200)
  })
})
