import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { createTRPCContext } from '@/server/trpc'
import { appRouter } from '@/server/root'
import { cacheService } from '@/lib/cache/cache-service'
import { createTestData } from '../helpers/test-data-factory'

const prisma: any = new PrismaClient()
const callerOf = async (user?: { id: string; role: string }) => appRouter.createCaller(await createTRPCContext({ user }))
type Caller = Awaited<ReturnType<typeof callerOf>>

// Internal numbers, other people's ids and review notes: none of it is used by
// the interface, all of it used to answer anybody on the internet.
describe('internal data needs an admin', () => {
  it.each<[string, (c: Caller) => Promise<unknown>]>([
    ['imports.list', (c) => c.imports.list({})],
    ['imports.get', (c) => c.imports.get({ id: 1 })],
    ['imports.statistics', (c) => c.imports.statistics()],
    ['services.pending', (c) => c.services.pending({})],
    ['templates.getUsageHistory', (c) => c.templates.getUsageHistory({ templateId: 't' })],
    ['templates.getRatingAnalysis', (c) => c.templates.getRatingAnalysis({ templateId: 't' })],
    ['templates.getCommunityInsights', (c) => c.templates.getCommunityInsights()],
    ['templates.getAnalyticsDashboard', (c) => c.templates.getAnalyticsDashboard({})],
    ['templates.getVersions', (c) => c.templates.getVersions({ templateId: 't' })],
    ['templates.getVersion', (c) => c.templates.getVersion({ templateId: 't', version: '1' })],
    ['templates.compareVersions', (c) => c.templates.compareVersions({ templateId: 't', version1: '1', version2: '2' })],
    ['templates.getHistory', (c) => c.templates.getHistory({ templateId: 't' })],
    ['health.database', (c) => c.health.database()],
    ['health.system', (c) => c.health.system()],
  ])('%s', async (_name, call) => {
    await expect(call(await callerOf())).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(call(await callerOf({ id: 'u1', role: 'user' }))).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})

describe('the catalog shows visitors approved services only', () => {
  let categoryId: number
  let hidden: { id: number; slug: string }
  beforeEach(async () => {
    cacheService.clearInMemoryCache()
    await prisma.services.deleteMany({})
    await prisma.categories.deleteMany({})
    categoryId = (await createTestData.category({ name: 'Databases' })).id
    await createTestData.service({ name: 'Ready', slug: 'ready', categoryId })
    hidden = await createTestData.service({ name: 'Not yet', slug: 'not-yet', categoryId })
    await prisma.services.update({ where: { id: hidden.id }, data: { status: 'pending_review' } })
  })

  it('whatever status they ask for', async () => {
    const visitor = await callerOf()
    const status = 'pending_review' as never
    expect((await visitor.services.list({ status })).services.map((s: { slug: string }) => s.slug)).toEqual(['ready'])
    expect((await visitor.categories.services({ categoryId, status })).services.map((s: { slug: string }) => s.slug)).toEqual(['ready'])
    await expect(visitor.services.get({ id: hidden.id })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(visitor.services.getBySlug({ slug: hidden.slug })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('an admin sees the others, without putting them into the visitors\' cache', async () => {
    const admin = await callerOf({ id: 'a1', role: 'admin' })
    expect((await admin.services.list({ status: 'pending_review' as never })).services).toHaveLength(1)
    await expect(admin.services.get({ id: hidden.id })).resolves.toMatchObject({ slug: 'not-yet' })
    await expect((await callerOf()).services.get({ id: hidden.id })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

it('asks Docker Hub for images of the catalog only', async () => {
  const { DockerHubExtractor } = await import('@/lib/services/docker-hub-extractor')
  const ask = vi.spyOn(DockerHubExtractor.prototype, 'getPopularTags').mockResolvedValue(['8', '9'])
  await prisma.services.deleteMany({})
  const category = await createTestData.category({ name: `Cache ${Math.random()}` })
  await createTestData.service({ name: 'Redis', slug: 'redis', categoryId: category.id, dockerImage: 'redis:8' })

  const { results } = await (await callerOf()).services.checkImageUpdates({ dockerImages: ['made-up/thing:1', 'redis:8'] })
  expect(ask).toHaveBeenCalledTimes(1)
  expect(results).toMatchObject([{ image: 'redis:8', updateAvailable: true }])
})

describe('a private stack stays private', () => {
  let serviceId: number
  beforeEach(async () => {
    await prisma.stack_services.deleteMany({})
    await prisma.stacks.deleteMany({})
    await prisma.use_case_templates.deleteMany({})
    await prisma.services.deleteMany({})
    await prisma.categories.deleteMany({})
    const category = await createTestData.category({ name: 'Tools' })
    serviceId = (await createTestData.service({ name: 'Secret tool', slug: 'secret-tool', categoryId: category.id })).id
    for (const [id, isPublic] of [['mine', false], ['shared', true]] as const) {
      await prisma.stacks.create({ data: { id, name: id, slug: id, userId: 'owner', status: 'draft', isPublic, importCount: 0, updatedAt: new Date(0) } })
      await prisma.stack_services.create({ data: { id: `${id}-s`, stackId: id, serviceId, order: 1 } })
    }
    await prisma.use_case_templates.create({
      data: { id: 't', name: 'T', description: 'd', category: 'mixed', difficulty: 'beginner', estimatedSetupTime: '5', version: '1', isActive: true, serviceIds: JSON.stringify([serviceId, 999]), metadata: '{}' },
    })
  })
  const hints = async (c: Caller, stackId: string): Promise<unknown[]> => c.templates.getRecommendations({ stackId })

  it('recommendations do not reveal its services', async () => {
    expect(await hints(await callerOf(), 'mine')).toEqual([])
    expect(await hints(await callerOf({ id: 'owner', role: 'user' }), 'mine')).toHaveLength(1)
    expect(await hints(await callerOf(), 'shared')).toHaveLength(1)
  })

  it('a visitor cannot count imports on it', async () => {
    const visitor = await callerOf()
    await expect(visitor.community.trackImport({ stackId: 'mine' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(prisma.stacks.findUnique({ where: { id: 'mine' } })).resolves.toMatchObject({ importCount: 0, updatedAt: new Date(0) })
  })
})

it('inactive templates are for admins', async () => {
  await prisma.use_case_templates.deleteMany({})
  await prisma.use_case_templates.create({
    data: { id: 'old', name: 'Old', description: 'd', category: 'mixed', difficulty: 'beginner', estimatedSetupTime: '5', version: '1', isActive: false, serviceIds: '[]', metadata: '{}' },
  })
  const visitor = await callerOf()
  expect(await visitor.templates.getAll({ includeInactive: true })).toEqual([])
  await expect(visitor.templates.getById({ id: 'old' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  expect(await (await callerOf({ id: 'a1', role: 'admin' })).templates.getAll({ includeInactive: true })).toHaveLength(1)
})
