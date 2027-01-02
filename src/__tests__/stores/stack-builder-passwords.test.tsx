import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { parse as parseYaml } from 'yaml'
import type { Service } from '@/types/service'

vi.unmock('zustand/middleware') // the setup switches persistence off, here it counts

// A database takes its password only when it creates its volume. The export used
// to make up new ones after every change and reload, and whoever started again
// with the newer file was locked out of their own data.
const service = (id: number, slug: string, env: Service['env'] = []): Service => ({
  id, slug, env,
  name: slug,
  description: '',
  dockerImage: `${slug}:1`,
  version: '1',
  category: { id: 1, name: 'Tools', slug: 'tools' },
  ports: [],
  environmentVariables: {},
})
const database = service(1, 'db', [
  { name: 'DB_PASSWORD', description: '', required: true, secret: true },
  { name: 'DB_NAME', description: '', required: false, secret: false, default: 'app' },
])
const web = service(2, 'web')

type Store = typeof import('@/stores/stack-builder').useStackBuilderStore
/** What a page load does: modules from scratch, state from localStorage. */
const openPage = async (): Promise<Store> => {
  vi.resetModules()
  return (await import('@/stores/stack-builder')).useStackBuilderStore
}
const password = (store: Store): string =>
  parseYaml(store.getState().exportDockerCompose()).services.db.environment.DB_PASSWORD

describe('generated passwords in the builder', () => {
  beforeEach(() => localStorage.clear())

  it('stay the same through every change and a reload', async () => {
    const store = await openPage()
    store.getState().addService(database)
    const first = password(store)
    expect(first).toMatch(/^[\w-]{32}$/)

    const { configuration } = store.getState().services[0]
    store.getState().updateName('Shop')
    store.getState().addService(web)
    store.getState().updateServiceConfiguration(1, {
      ...configuration,
      environmentVariables: { ...configuration.environmentVariables, DB_NAME: 'shop' },
    })
    store.getState().removeService(1)
    store.getState().addService(database)
    expect(password(store)).toBe(first)

    expect(password(await openPage())).toBe(first)
  })

  it('are made up once for a draft from before this fix', async () => {
    const draft = { id: 's', serviceId: 1, order: 0, service: database, configuration: { environmentVariables: { DB_PASSWORD: '' }, portMappings: [], volumeMounts: [], dependsOn: [] } }
    localStorage.setItem('stack-builder-state', JSON.stringify({ state: { name: 'Old', services: [draft] }, version: 0 }))
    const first = password(await openPage())
    expect(password(await openPage())).toBe(first)
  })

  it('are made up once for a saved draft from before this fix', async () => {
    const entry = { id: 's', serviceId: 1, order: 0, service: database, configuration: { environmentVariables: { DB_PASSWORD: '' }, portMappings: [], volumeMounts: [], dependsOn: [] } }
    localStorage.setItem('buildMyStack_localStacks', JSON.stringify([{ id: 17, name: 'Old', description: '', isPublic: false, services: [entry] }]))
    const store = await openPage()
    const { stackPersistence } = await import('@/lib/stack-persistence')
    const exported = (): string =>
      parseYaml(stackPersistence.exportToDockerCompose(stackPersistence.getLocalStacks()[0])).services.db.environment.DB_PASSWORD
    const first = exported()
    expect(exported()).toBe(first)
    store.getState().loadStack(stackPersistence.getLocalStacks()[0] as never)
    expect(password(store)).toBe(first)
  })

  // Imported from a shared page: the server sends the variables as text there, which
  // nobody understood, so these drafts were stored without a password.
  it('are made up once for an imported draft from before, and known ones stay', async () => {
    const imported = { ...database, environmentVariables: JSON.stringify((database as any).env ?? (database as any).environmentVariables), env: undefined }
    const services = [{ id: 's', serviceId: 1, order: 0, service: imported, configuration: { environmentVariables: { DB_PASSWORD: '' }, portMappings: [], volumeMounts: [], dependsOn: [] } }]
    const draft = (secrets: object): object => ({ id: 17, name: 'Old', description: '', isPublic: false, services, secrets })
    localStorage.setItem('stack-builder-state', JSON.stringify({ version: 1, state: draft({}) }))
    localStorage.setItem('buildMyStack_localStacks', JSON.stringify([draft({}), draft({ 'db.DB_PASSWORD': 'known' })]))
    const store = await openPage()
    const first = password(store)
    expect(first).toMatch(/.{20,}/)
    expect(password(store)).toBe(first)
    const { stackPersistence } = await import('@/lib/stack-persistence')
    const exported = (index: number): string =>
      parseYaml(stackPersistence.exportToDockerCompose(stackPersistence.getLocalStacks()[index])).services.db.environment.DB_PASSWORD
    expect(exported(0)).toMatch(/.{20,}/)
    expect(exported(0)).toBe(exported(0))
    expect(exported(1)).toBe('known')
  })

  it('belong to one stack: clearing and importing start over', async () => {
    const store = await openPage()
    store.getState().addService(database)
    const first = password(store)
    store.getState().clearStack()
    store.getState().addService(database)
    const second = password(store)
    expect(second).not.toBe(first)
    store.getState().importFromJSON(JSON.stringify({ services: [database] }))
    expect(password(store)).not.toBe(second)
  })

  it('come back with a saved draft, but never leave with the JSON for others', async () => {
    const store = await openPage()
    store.getState().updateName('Shop')
    store.getState().addService(database)
    const first = password(store)
    await store.getState().saveAsDraft()
    expect(store.getState().exportAsJSON()).not.toContain(first)

    store.getState().clearStack()
    const { stackPersistence } = await import('@/lib/stack-persistence')
    store.getState().loadStack(stackPersistence.getLocalStack('Shop') as never)
    expect(password(store)).toBe(first)
  })

  it('give way to a typed one', async () => {
    const store = await openPage()
    store.getState().addService(database)
    const { configuration } = store.getState().services[0]
    store.getState().updateServiceConfiguration(1, { ...configuration, environmentVariables: { DB_PASSWORD: 'typed by me' } })
    expect(password(store)).toBe('typed by me')
  })

  it('are the ones the preview shows', async () => {
    const store = await openPage()
    store.getState().addService(database)
    const first = password(store)
    const { StackComposePreview } = await import('@/app/stack-builder/components/StackComposePreview')
    render(<StackComposePreview />)
    expect(screen.getByTestId('generated-secrets')).toHaveTextContent(`db.DB_PASSWORD = ${first}`)
    expect(screen.getByTestId('compose-preview')).toHaveTextContent(first)
  })
})

// A download client routed through the VPN must not lose that on the way: its
// port would be open and its address visible, with the kill-switch still promised.
describe('VPN routing and image version', () => {
  beforeEach(() => localStorage.clear())
  const exported = (store: Store): { network_mode?: string; image: string } =>
    parseYaml(store.getState().exportDockerCompose()).services.web

  it('survive a reload, and the routing survives saving', async () => {
    const store = await openPage()
    store.getState().addService(service(3, 'gluetun'))
    store.getState().addService(web)
    const { configuration } = store.getState().services[1]
    store.getState().updateServiceConfiguration(2, { ...configuration, networkMode: 'service:gluetun', imageTag: '9' })
    expect(exported(store)).toMatchObject({ network_mode: 'service:gluetun', image: 'web:9' })
    expect(exported(await openPage())).toMatchObject({ network_mode: 'service:gluetun', image: 'web:9' })

    const { stackConfigToApiShape } = await import('@/lib/stack-persistence')
    expect(stackConfigToApiShape(store.getState().services[1].configuration).networkMode).toBe('service:gluetun')
  })
})
