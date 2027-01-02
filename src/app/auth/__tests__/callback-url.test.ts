import { describe, it, expect } from 'vitest'
import { localPath } from '../callback-url'

const ORIGIN = 'https://app.stapelwerk.dev'

// The address comes from whoever sent the link to the sign-in page.
describe('where sign-in leads', () => {
  it.each([
    ['/stacks/1?tab=logs#end', '/stacks/1?tab=logs#end'],
    [`${ORIGIN}/settings`, '/settings'],
    [null, '/dashboard'],
    ['', '/dashboard'],
  ])('%j leads to %s', (value, path) => expect(localPath(value, ORIGIN)).toBe(path))

  it.each([
    'https://evil.example/login', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'http://', `${ORIGIN}.evil.example`,
    `${ORIGIN}@evil.example`, '/.//evil.example/login', `${ORIGIN}//evil.example`, '/x/..//evil.example', '/%2e//evil.example',
  ])(
    '%j leads to the dashboard',
    (value) => expect(localPath(value, ORIGIN)).toBe('/dashboard'),
  )
})
