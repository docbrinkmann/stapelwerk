import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaClient } from '@prisma/client'

// No Redis: the in-memory cache takes over, the same way as on an instance without one.
vi.mock('@/lib/cache/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/cache/config')>()),
  getRedisClient: async () => null,
}))

import { createTRPCContext } from '@/server/trpc'
import { appRouter } from '@/server/root'
import { cacheService } from '@/lib/cache/cache-service'
import { createTestData } from '../helpers/test-data-factory'

const prisma: any = new PrismaClient()
const visitor = async () => appRouter.createCaller(await createTRPCContext({}))

// One visitor's filter must never answer another visitor's request: the key used
// to be built from `${value}`, so a search for "undefined" emptied the catalog
// for everyone who did not search at all.
describe('catalog cache', () => {
  beforeEach(async () => {
    cacheService.clearInMemoryCache()
    await prisma.services.deleteMany({})
    await prisma.categories.deleteMany({})
    const category = await createTestData.category({ name: 'Databases' })
    await createTestData.service({ name: 'PostgreSQL', categoryId: category.id })
  })

  it.each([{ search: 'undefined' }, { categories: ['undefined'] }])(
    'services.list with %j leaves the plain list alone',
    async (input) => {
      const caller = await visitor()
      await caller.services.list(input)
      expect((await caller.services.list({})).services).toHaveLength(1)
    },
  )

  it('categories.list with the search "undefined" leaves the plain list alone', async () => {
    const caller = await visitor()
    await caller.categories.list({ search: 'undefined' })
    expect((await caller.categories.list({})).categories).toHaveLength(1)
  })

  it('tells one category with a comma from two', () => {
    const key = (categories: string[]): string => cacheService.generateServiceListKey({ categories })
    expect(key(['a,b'])).not.toBe(key(['a', 'b']))
    expect(key(['a'])).toBe(key(['a']))
  })

  it('refuses a search text nobody types', async () => {
    const caller = await visitor()
    await expect(caller.services.list({ search: 'x'.repeat(256) })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    await expect(caller.categories.list({ search: 'x'.repeat(256) })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })
})
