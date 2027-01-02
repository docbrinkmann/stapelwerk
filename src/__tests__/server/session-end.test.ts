/**
 * A session ends with the password, the account or the role it was issued for,
 * on every way in: API, page and WebSocket. The JWT codec is a plain stand-in,
 * jose rejects jsdom's Uint8Array.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PrismaClient } from '@prisma/client'

vi.mock('next-auth/jwt', () => {
  const decode = async ({ token }: { token?: string | null }): Promise<unknown> =>
    token ? JSON.parse(Buffer.from(token, 'base64url').toString()) : null
  return {
    decode,
    getToken: async ({ req }: { req: NextRequest }): Promise<unknown> =>
      decode({ token: req.cookies.get('next-auth.session-token')?.value }),
  }
})

import { authOptions } from '@/lib/auth'
import { prisma as appPrisma } from '@/lib/prisma'
import { hashPassword } from '@/lib/password'
import { createTRPCContext } from '@/server/trpc'
import { authenticateUpgrade } from '~/server/terminal-executor'

const prisma: any = new PrismaClient()
const EMAIL = 'me@example.com'
const PASSWORD = 'correct-horse-battery'

type Token = Record<string, unknown>
const jwt = (args: Token): Promise<Token> => (authOptions.callbacks!.jwt as any)(args)

async function signIn(): Promise<Token> {
  const user = await (authOptions.providers[0] as any).options.authorize({ email: EMAIL, password: PASSWORD })
  return jwt({ token: { sub: user.id, name: user.name, email: user.email }, user })
}
const cookie = (token: Token): string =>
  `next-auth.session-token=${Buffer.from(JSON.stringify(token)).toString('base64url')}`

/** Who each way in takes the token for. */
const ways: Record<string, (token: Token) => Promise<string | undefined>> = {
  api: async (token) =>
    (await createTRPCContext({ req: new NextRequest('http://localhost/api/trpc', { headers: { cookie: cookie(token) } }) })).userId,
  page: async (token) => (await jwt({ token }).catch(() => undefined))?.userId as string | undefined,
  websocket: (token) => authenticateUpgrade(cookie(token)),
}

beforeEach(async () => {
  vi.stubEnv('NEXTAUTH_SECRET', 'test-secret')
  await prisma.users.deleteMany({})
  await prisma.users.create({
    data: { id: 'u1', email: EMAIL, name: 'Me', role: 'admin', passwordHash: hashPassword(PASSWORD), emailVerified: new Date(), updatedAt: new Date() },
  })
})
afterEach(() => vi.unstubAllEnvs())

describe.each(Object.keys(ways))('session over %s', (way) => {
  it('is accepted while nothing changed', async () => {
    await expect(ways[way](await signIn())).resolves.toBe('u1')
  })

  it('ends when the password changes', async () => {
    const token = await signIn()
    await prisma.users.update({ where: { id: 'u1' }, data: { passwordHash: hashPassword('another-password-1') } })
    await expect(ways[way](token)).resolves.toBeUndefined()
  })

  it('ends when the account is deleted', async () => {
    const token = await signIn()
    await prisma.users.deleteMany({})
    await expect(ways[way](token)).resolves.toBeUndefined()
  })

  it('ends for a token without a password stamp', async () => {
    await expect(ways[way]({ sub: 'u1', userId: 'u1', role: 'admin' })).resolves.toBeUndefined()
  })
})

describe('role', () => {
  it('comes from the account, not from the token', async () => {
    const token = await signIn()
    await prisma.users.update({ where: { id: 'u1' }, data: { role: 'user' } })
    const ctx = await createTRPCContext({
      req: new NextRequest('http://localhost/api/trpc', { headers: { cookie: cookie(token) } }),
    })
    expect(ctx.user).toMatchObject({ id: 'u1', role: 'user' })
    await expect(jwt({ token })).resolves.toMatchObject({ role: 'user' })
  })
})

it('a database failure signs nobody out', async () => {
  const token = await signIn()
  const spy = vi.spyOn(appPrisma.users, 'findUnique').mockRejectedValue(new Error('down'))
  await expect(jwt({ token })).resolves.toMatchObject({ userId: 'u1' })
  spy.mockRestore()
})

it('an address longer than any real one is refused before it is remembered', async () => {
  const authorize = (authOptions.providers[0] as any).options.authorize
  const findUser = vi.spyOn(appPrisma.users, 'findUnique')
  await expect(authorize({ email: `${'a'.repeat(250)}@b.co`, password: PASSWORD })).resolves.toBeNull()
  expect(findUser).not.toHaveBeenCalled()
  findUser.mockRestore()
})
