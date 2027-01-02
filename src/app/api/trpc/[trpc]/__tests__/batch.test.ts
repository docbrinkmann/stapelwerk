import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '../route'

// The rate limit counts requests, one request can carry many calls.
describe('tRPC batches', () => {
  const batch = async (n: number, comma = ','): Promise<Response> =>
    GET(new NextRequest(`http://localhost/api/trpc/${Array(n).fill('health.ping').join(comma)}?batch=1&input=%7B%7D`))

  it('answers as many calls as a page sends', async () => {
    const res = await batch(30)
    expect(res.status).toBe(200)
    expect(await res.json()).toHaveLength(30)
  })

  it.each([',', '%2C'])('refuses more, separated by %s', async (comma) => {
    const res = await batch(31, comma)
    expect(res.status).toBe(400)
    expect(await res.text()).not.toContain('pong')
  })
})
