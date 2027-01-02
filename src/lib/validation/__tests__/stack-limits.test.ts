import { describe, it, expect } from 'vitest'
import { StackCreateSchema, StackUpdateSchema } from '../stack-schemas'
import { StackServiceConfigValidator } from '../stack-config-validator'

// One request must not keep the server busy or fill the database: 100,000
// dependencies used to block every other visitor for ten seconds.
const entries = (n: number, value: string, key = (i: number): string => `V${i}`): Record<string, string> =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [key(i), value]))
const withConfig = (configuration: object): object => ({ name: 'Big', services: [{ serviceId: 1, configuration }] })

describe.each([
  ['create', StackCreateSchema],
  ['update', StackUpdateSchema],
])('stacks.%s', (_name, schema) => {
  it.each<[string, object]>([
    ['more services than any catalog has', { name: 'Big', services: Array.from({ length: 201 }, (_, i) => ({ serviceId: i + 1 })) }],
    ['101 dependencies', withConfig({ dependsOn: Array.from({ length: 101 }, (_, i) => `d${i}`) })],
    ['a dependency with a 256 character name', withConfig({ dependsOn: ['d'.repeat(256)] })],
    ['201 variables', withConfig({ environmentVariables: entries(201, 'v') })],
    ['a variable with 10,001 characters', withConfig({ environmentVariables: { V: 'v'.repeat(10_001) } })],
    ['201 ports', withConfig({ portMappings: entries(201, '80', (i) => String(i + 1)) })],
    ['a port with 100 digits', withConfig({ portMappings: { ['0'.repeat(99) + '1']: '80' } })],
    ['101 mounts', withConfig({ volumeMounts: entries(101, '/h', (i) => `/c${i}`) })],
    ['a mount path with 1,025 characters', withConfig({ volumeMounts: { '/c': '/'.repeat(1025) } })],
  ])('refuses %s', (_case, input) => {
    expect(schema.safeParse(input).success).toBe(false)
  })

  it('accepts a large real stack', () => {
    const configuration = {
      environmentVariables: entries(200, 'v'.repeat(10_000)),
      portMappings: entries(200, '65535', (i) => String(i + 1)),
      volumeMounts: entries(100, '/host', (i) => `/c${i}`),
      dependsOn: Array.from({ length: 100 }, (_, i) => `d${i}`),
    }
    expect(schema.safeParse(withConfig(configuration)).success).toBe(true)
  })
})

// Said in words, a schema error reaches the user as "VALIDATION_ERROR" only
describe('mount paths compose would read differently', () => {
  const errors = (volumeMounts: Record<string, string>): string[] =>
    StackServiceConfigValidator.validateServiceConfiguration({ volumeMounts }).errors.map((e) => e.message)

  it.each(['/srv:/etc', '/opt/../etc', '/srv/..', '/srv/a\nb'])('%j is refused on both sides', (path) => {
    expect(errors({ '/data': path }).join()).toMatch(/must not contain/)
    expect(errors({ [path]: '/srv/x' }).join()).toMatch(/must not contain/)
  })

  // On the user's own machine that is their variable; this server refuses it when deploying
  it('a variable in the host path is fine', () => {
    expect(errors({ '/data': '/mnt/${DISK}/media' })).toEqual([])
  })
})
