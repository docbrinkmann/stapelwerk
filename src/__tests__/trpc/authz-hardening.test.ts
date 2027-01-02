import { describe, it, expect, beforeEach } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { createTRPCContext } from '@/server/trpc'
import { appRouter } from '@/server/root'
import { createTestData } from '../helpers/test-data-factory'

const prisma: any = new PrismaClient()

const userCaller = async (userId: string) =>
  appRouter.createCaller(await createTRPCContext({ userId, req: {} as any, res: {} as any }))
const adminCaller = async () =>
  appRouter.createCaller(
    await createTRPCContext({ user: { id: 'admin-1', role: 'admin' }, req: {} as any, res: {} as any }),
  )

// A valid v4 UUID for GetByIdSchema-gated procedures.
const JOB_ID = '3385f27f-6928-4f77-9cb8-a68b109481e3'

describe('authorization hardening', () => {
  beforeEach(async () => {
    await prisma.deployment_jobs.deleteMany({})
    await prisma.stacks.deleteMany({})
    await prisma.categories.deleteMany({})
  })

  it('logs.list rejects a non-owner (was an IDOR by stackId)', async () => {
    await prisma.stacks.create({ data: { id: 's1', name: 'S', slug: 's1', userId: 'owner', status: 'draft', updatedAt: new Date() } })
    const intruder = await userCaller('intruder')
    await expect(intruder.logs.list({ stackId: 's1' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('deployments.getJobLogs rejects a non-owner (was an IDOR by job UUID)', async () => {
    await prisma.stacks.create({ data: { id: 's2', name: 'S', slug: 's2', userId: 'owner', status: 'draft', updatedAt: new Date() } })
    await prisma.deployment_jobs.create({ data: { id: JOB_ID, mode: 'apply', status: 'succeeded', logs: '[]', stackId: 's2', updatedAt: new Date() } })
    const intruder = await userCaller('intruder')
    await expect(intruder.deployments.getJobLogs({ id: JOB_ID })).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('catalog/category mutations require an admin (were publicProcedure)', async () => {
    const user = await userCaller('u1')
    await expect(user.categories.create({ name: 'X', slug: 'x', description: 'd' } as any)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(user.services.update({ id: 1, dockerImage: 'evil/x:latest' } as any)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(user.templates.delete({ id: 't1' } as any)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(user.imports.approve({ id: 'i1' } as any)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(user.recommendations.analyzePatterns()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('an admin passes the gate (not FORBIDDEN)', async () => {
    const admin = await adminCaller()
    let code: string | undefined
    try {
      await admin.categories.create({ name: 'Cat', slug: 'cat', description: 'd' } as any)
    } catch (e: any) {
      code = e?.code
    }
    // May fail later on harness/output-schema specifics, but never on the gate.
    expect(code).not.toBe('FORBIDDEN')
  })
})

// Published stacks are open to everyone else for reading only, and neither the
// stack's own variables nor a service's (a database password) come with them.
describe('a public stack belongs to its owner', () => {
  const SECRET = 'only-for-the-owner'
  type Caller = Awaited<ReturnType<typeof userCaller>>
  let serviceId: number
  let otherServiceId: number

  beforeEach(async () => {
    await prisma.stack_service_configurations.deleteMany({})
    await prisma.stack_services.deleteMany({})
    await prisma.stacks.deleteMany({})
    const suffix = Math.random().toString(36).slice(2, 8)
    const category = await createTestData.category({ name: `Authz ${suffix}` })
    serviceId = (await createTestData.service({ name: `Db ${suffix}`, categoryId: category.id })).id
    otherServiceId = (await createTestData.service({ name: `App ${suffix}`, categoryId: category.id })).id
    await prisma.stacks.create({
      data: {
        id: 'pub', name: 'Published', slug: 'published', description: 'd', userId: 'owner',
        status: 'public', isPublic: true, isTemplate: true,
        envVars: JSON.stringify([{ key: 'API_KEY', value: SECRET, isSecret: true }]),
      },
    })
    await prisma.stack_services.create({ data: { id: 'pub-db', stackId: 'pub', serviceId, order: 1 } })
    await prisma.stack_service_configurations.create({
      data: {
        id: 'pub-db-config', stackServiceId: 'pub-db', portMappings: '{}', volumeMounts: '{}', dependsOn: '[]',
        environmentVariables: JSON.stringify({ POSTGRES_PASSWORD: SECRET }),
      },
    })
  })

  it.each<[string, (c: Caller) => Promise<unknown>]>([
    ['update', (c) => c.stacks.update({ id: 'pub', name: 'Taken over' })],
    ['delete', (c) => c.stacks.delete({ id: 'pub' })],
    ['addService', (c) => c.stacks.addService({ stackId: 'pub', serviceId: otherServiceId })],
    ['removeService', (c) => c.stacks.removeService({ stackId: 'pub', serviceId })],
    ['updateServiceConfig', (c) => c.stacks.updateServiceConfig({ stackId: 'pub', serviceId, configuration: {} })],
    ['submitForApproval', (c) => c.stacks.submitForApproval({ id: 'pub', description: 'Taken over' })],
  ])('stacks.%s rejects everyone but the owner', async (_name, call) => {
    await expect(call(await userCaller('intruder'))).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('the owner can still change it', async () => {
    const owner = await userCaller('owner')
    await expect(owner.stacks.update({ id: 'pub', name: 'Renamed' })).resolves.toMatchObject({ name: 'Renamed' })
  })

  // The approval covers what the admin saw. Without this an author could have a
  // harmless stack approved and swap its services afterwards.
  it.each<[string, (c: Caller) => Promise<unknown>]>([
    ['update (name)', (c) => c.stacks.update({ id: 'pub', name: 'Renamed' })],
    ['update (services)', (c) => c.stacks.update({ id: 'pub', services: [{ serviceId: otherServiceId }] })],
    ['addService', (c) => c.stacks.addService({ stackId: 'pub', serviceId: otherServiceId, order: 2 })],
    ['removeService', (c) => c.stacks.removeService({ stackId: 'pub', serviceId })],
    ['updateServiceConfig', (c) => c.stacks.updateServiceConfig({ stackId: 'pub', serviceId, configuration: {} })],
  ])('stacks.%s by the owner needs a new approval', async (_name, call) => {
    await call(await userCaller('owner'))
    await expect(prisma.stacks.findUnique({ where: { id: 'pub' } })).resolves.toMatchObject({ status: 'pending_approval' })
    const visitor = await userCaller('visitor')
    expect((await visitor.stacks.getPublicTemplates({})).stacks).toEqual([])
    expect(await visitor.community.getPopularStacks({})).toEqual([])
  })

  it('saving the same text again keeps the approval', async () => {
    const owner = await userCaller('owner')
    await expect(owner.stacks.update({ id: 'pub', name: 'Published', description: 'd' })).resolves.toMatchObject({ status: 'public' })
  })

  it('nothing but the review publishes', async () => {
    const author = await userCaller('author')
    for (const status of ['public', 'pending_approval'] as never[]) {
      await expect(author.stacks.create({ name: 'Mine', status })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    }
    const mine = await author.stacks.create({ name: 'Mine', isPublic: true, isTemplate: true } as never)
    expect(mine.status).toBe('draft')
    expect(mine.isTemplate).not.toBe(true)
    await expect(author.stacks.update({ id: mine.id, status: 'public' as never })).rejects.toMatchObject({ code: 'BAD_REQUEST' })

    await author.stacks.submitForApproval({ id: mine.id })
    await (await adminCaller()).admin.reviewTemplate({ stackId: mine.id, action: 'approve' })
    const listed = (await author.stacks.getPublicTemplates({})).stacks.map((s: { id: string }) => s.id)
    expect(listed).toContain(mine.id)
  })

  it('making it private closes the link and the listings', async () => {
    await (await userCaller('owner')).stacks.update({ id: 'pub', isPublic: false })
    const visitor = await userCaller('visitor')
    await expect(visitor.stacks.getSharedStack({ shareId: 'pub' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await visitor.stacks.getPublicTemplates({})).stacks).toEqual([])
  })

  it.each<[string, (c: Caller) => Promise<unknown>]>([
    ['community.getFeaturedStacks', (c) => c.community.getFeaturedStacks({})],
    ['community.getPopularStacks', (c) => c.community.getPopularStacks({})],
    ['community.searchStacks', (c) => c.community.searchStacks({ query: 'Published' })],
    ['stacks.getPublicTemplates', (c) => c.stacks.getPublicTemplates({})],
    ['stacks.getSharedStack', (c) => c.stacks.getSharedStack({ shareId: 'pub' })],
    ['stacks.get', (c) => c.stacks.get({ id: 'pub' })],
  ])('%s shows the stack without any variable value', async (_name, call) => {
    const view = JSON.stringify(await call(await userCaller('intruder')))
    expect(view).toContain('Published')
    expect(view).not.toContain(SECRET)
  })
})
