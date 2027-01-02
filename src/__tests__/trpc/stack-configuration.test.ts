import { describe, it, expect, beforeEach } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { parse } from 'yaml'
import { createTRPCContext } from '@/server/trpc'
import { appRouter } from '@/server/root'
import { generateComposeWithSecrets, stackConfigToApiShape } from '@/lib/stack-persistence'
import { createTestData } from '../helpers/test-data-factory'

const prisma: any = new PrismaClient()
type Caller = ReturnType<typeof appRouter.createCaller>
const callerOf = async (userId?: string): Promise<Caller> => appRouter.createCaller(await createTRPCContext({ userId }))

// A field that one of these ways forgets is gone for good: that is how downloads
// lost their VPN and stacks the version somebody had pinned.
describe('what the builder configured survives every way to save it', () => {
  const configuration = {
    environmentVariables: { TOKEN: 'only-for-the-owner' },
    portMappings: { '80': '8080', '53': '53', '53/udp': '53' },
    volumeMounts: { '/data': '/mnt/anna/films', '/zones': '/mnt/anna/zones:ro' },
    networkMode: 'service:gluetun',
    imageTag: '9.1-alpine',
  }
  let owner: Caller
  let client: { id: number; slug: string }
  let other: { id: number }

  beforeEach(async () => {
    for (const table of ['stack_service_configurations', 'stack_services', 'stacks', 'services']) await prisma[table].deleteMany({})
    const category = await createTestData.category({ name: `C ${Math.random()}` })
    client = await createTestData.service({ name: 'Client', slug: 'client', categoryId: category.id, dockerImage: 'acme/client:latest' })
    other = await createTestData.service({ name: 'Gluetun', slug: 'gluetun', categoryId: category.id, dockerImage: 'qmcgaw/gluetun:v3' })
    owner = await callerOf('owner')
  })

  type Save = (c: typeof configuration) => Promise<string>
  const gluetun = (): { serviceId: number } => ({ serviceId: other.id })
  const ways: Array<[string, Save]> = [
    ['create', async (c) => (await owner.stacks.create({ name: 'S1', services: [gluetun(), { serviceId: client.id, configuration: c }] })).id],
    ['update', async (c) => {
      const { id } = await owner.stacks.create({ name: 'S1' })
      await owner.stacks.update({ id, services: [gluetun(), { serviceId: client.id, configuration: c }] })
      return id
    }],
    ['addService', async (c) => {
      const { id } = await owner.stacks.create({ name: 'S1', services: [gluetun()] })
      await owner.stacks.addService({ stackId: id, serviceId: client.id, order: 2, configuration: c })
      return id
    }],
    ['updateServiceConfig', async (c) => {
      const { id } = await owner.stacks.create({ name: 'S1', services: [gluetun(), { serviceId: client.id }] })
      await owner.stacks.updateServiceConfig({ stackId: id, serviceId: client.id, configuration: c })
      return id
    }],
  ]

  it.each(ways)('%s', async (_name, save) => {
    const compose = parse(await owner.deployments.exportCompose({ stackId: await save(configuration) }))
    expect(compose.services.client).toMatchObject({
      image: 'acme/client:9.1-alpine',
      network_mode: 'service:gluetun',
      environment: { TOKEN: 'only-for-the-owner' },
      volumes: ['/mnt/anna/films:/data', '/mnt/anna/zones:/zones:ro'],
    })
    expect(compose.services.gluetun.ports.sort()).toEqual(['53:53', '53:53/udp', '8080:80'])
  })

  it('a saved stack exports what the builder showed', async () => {
    const service = { ...client, dockerImage: 'acme/client:latest' } as any
    const inBuilder = {
      environmentVariables: { TOKEN: 'x' }, dependsOn: [], imageTag: '2',
      portMappings: [{ containerPort: 53, hostPort: 53 }, { containerPort: 53, hostPort: 53, protocol: 'udp' as const }],
      volumeMounts: [{ hostPath: '/srv/zones', containerPath: '/zones', readOnly: true }],
    }
    const shown = generateComposeWithSecrets({ name: 'x', description: '', isPublic: false, services: [{ id: 'a', serviceId: client.id, order: 0, service, configuration: inBuilder }] })
    const { id } = await owner.stacks.create({ name: 'S1', services: [{ serviceId: client.id, configuration: stackConfigToApiShape(inBuilder) }] })
    const { ports, volumes } = parse(shown.yaml).services.client
    expect([ports, volumes]).toEqual([['53:53', '53:53/udp'], ['/srv/zones:/zones:ro']])
    expect(parse(await owner.deployments.exportCompose({ stackId: id })).services.client).toMatchObject({ ports, volumes })
  })

  it.each(ways)('%s says what is wrong', async (_name, save) => {
    await expect(save({ ...configuration, imageTag: '18 alpine' })).rejects.toThrow(/not a valid image version/i)
    await expect(save({ ...configuration, volumeMounts: { '/data': '/srv:/etc' } })).rejects.toThrow(/must not contain/)
  })

  // Importing a shared stack used to start over with the catalog's defaults
  it('a shared stack tells how it is wired, not what its owner typed', async () => {
    const id = await ways[0][1](configuration)
    await owner.stacks.update({ id, isPublic: true })
    const shared = await (await callerOf()).stacks.getSharedStack({ shareId: id })
    expect(shared.services.find((s: any) => s.slug === 'client')).toMatchObject({
      configuration: {
        networkMode: 'service:gluetun',
        imageTag: '9.1-alpine',
        portMappings: expect.arrayContaining([{ containerPort: 53, hostPort: 53, protocol: 'udp' }]),
        volumeMounts: [
          { containerPath: '/data', hostPath: '/srv/client_data', readOnly: false },
          { containerPath: '/zones', hostPath: '/srv/client_zones', readOnly: true },
        ],
      },
    })
    expect(JSON.stringify(shared)).not.toMatch(/anna|only-for-the-owner/)
  })

  // What services share stays shared: a media stack moves files between them
  it('an imported stack can be saved, and its folders keep their relations', async () => {
    const { id } = await owner.stacks.create({
      name: 'S1', isPublic: true,
      services: [
        { serviceId: other.id, configuration: { volumeMounts: { '/movies/data': '/mnt/anna', '/old/movies/data': '/mnt/old' } } },
        { serviceId: client.id, configuration: { volumeMounts: { '/data': '/mnt/anna' } } },
      ],
    })
    const visitor = await callerOf('visitor')
    const shared = await visitor.stacks.getSharedStack({ shareId: id })
    const saved = await visitor.stacks.create({
      name: 'Mine',
      services: shared.services.map((s: any) => ({ serviceId: s.id, configuration: stackConfigToApiShape(s.configuration) })),
    })
    const { gluetun: first, client: second } = parse(await visitor.deployments.exportCompose({ stackId: saved.id })).services
    const folder = (mount: string): string => mount.split(':')[0]
    expect(new Set(first.volumes.map(folder)).size).toBe(2)
    expect(folder(second.volumes[0])).toBe(folder(first.volumes[0]))
    expect(parse(shared.dockerCompose!).services.client.volumes).toEqual(second.volumes)
  })

  it('an approved template keeps the folders of its owner to itself', async () => {
    const id = await ways[0][1](configuration)
    await prisma.stacks.update({ where: { id }, data: { status: 'public', isPublic: true } })
    const seen = await (await callerOf('visitor')).stacks.get({ id })
    expect(JSON.stringify(seen)).not.toMatch(/anna|only-for-the-owner/)
    expect(JSON.stringify(await owner.stacks.get({ id }))).toMatch(/anna/)
  })
})
