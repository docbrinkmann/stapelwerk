import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { parse as parseYaml } from 'yaml'
import type { PersistedStack } from '@/lib/stack-persistence'

const drafts = ['db', 'web'].map((slug, i): PersistedStack => ({
  id: i + 1,
  name: `My ${slug}`,
  description: '',
  isPublic: false,
  secrets: { [`${slug}.PASSWORD`]: `made-up-for-${slug}` },
  services: [{
    id: slug, serviceId: i + 1, order: 0,
    service: {
      id: i + 1, name: slug, slug, description: '', dockerImage: slug, version: '1', ports: [], environmentVariables: {},
      category: { id: 1, name: 'Tools', slug: 'tools' },
      env: [{ name: 'PASSWORD', description: '', required: true, secret: true }],
    },
    configuration: { environmentVariables: {}, portMappings: [], volumeMounts: [], dependsOn: [] },
  }],
}))
vi.mock('@/lib/stack-persistence', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/stack-persistence')>()
  actual.stackPersistence.getLocalStacks = () => drafts
  return actual
})
vi.mock('@/components/ui/use-toast', () => ({ useToast: () => ({ toast: () => undefined }) }))

import BulkImportExportManager from '../BulkImportExportManager'

describe('bulk export', () => {
  const files: string[] = []
  beforeEach(() => {
    files.length = 0
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    vi.stubGlobal('Blob', class { constructor([text]: string[]) { files.push(text) } })
    Object.assign(URL, { createObjectURL: () => 'blob:', revokeObjectURL: () => undefined })
  })

  const exportAs = async (format: 'JSON' | 'YAML', separate = true): Promise<void> => {
    const user = userEvent.setup()
    render(<BulkImportExportManager isOpen onClose={() => undefined} mode="export" />)
    await user.click(screen.getByRole('button', { name: format }))
    if (separate) await user.click(screen.getAllByRole('checkbox').at(-1)!)
    await user.click(screen.getAllByRole('button').at(-1)!)
  }

  // Without "separate files" it used to report success and write nothing
  it.each([true, false])('writes every draft into its own compose, with its own passwords (separate: %s)', async (separate) => {
    await exportAs('YAML', separate)
    expect(files.map((yaml) => parseYaml(yaml).services)).toMatchObject([
      { db: { environment: { PASSWORD: 'made-up-for-db' } } },
      { web: { environment: { PASSWORD: 'made-up-for-web' } } },
    ])
  })

  it('leaves the made-up passwords out of JSON', async () => {
    await exportAs('JSON')
    expect(files).toHaveLength(2)
    expect(files.join()).not.toContain('made-up')
  })
})
