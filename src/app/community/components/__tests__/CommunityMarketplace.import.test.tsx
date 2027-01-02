import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { parse } from 'yaml'
import { api } from '@/trpc/client'
import { useStackBuilderStore } from '@/stores/stack-builder'

vi.mock('@/utils/trpc', () => ({
  trpc: {
    community: {
      searchStacks: { useQuery: () => ({ data: [], isLoading: false }) },
      trackImport: { useMutation: () => ({ mutate: () => {} }) },
    },
  },
}))
vi.mock('@/trpc/client', () => ({ api: { stacks: { getSharedStack: { query: vi.fn() } } } }))
vi.mock('@tanstack/react-query', async () => ({
  ...(await vi.importActual<any>('@tanstack/react-query')),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}))

import CommunityMarketplace from '../CommunityMarketplace'

// The list knows names and images only. Imported from that, a database came
// without a password and a download client without its VPN.
const listed = {
  id: 'p1', name: 'Media', description: '', createdAt: new Date(), updatedAt: new Date(),
  stack_services: [
    { services: { id: 1, name: 'Gluetun', slug: 'gluetun', dockerImage: 'qmcgaw/gluetun:v3', categories: { name: 'Net' } } },
    { services: { id: 2, name: 'Client', slug: 'client', dockerImage: 'acme/client:latest', categories: { name: 'Media' } } },
  ],
}
const shared = {
  id: 'p1', name: 'Media', dockerCompose: 'services: {}',
  services: [
    { ...listed.stack_services[0].services, category: 'Net', ports: [], environmentVariables: '[]', configuration: { portMappings: [], volumeMounts: [], dependsOn: [] } },
    {
      ...listed.stack_services[1].services,
      category: 'Media', // as text, next to the relation
      ports: [80],
      environmentVariables: JSON.stringify([{ name: 'DB_PASSWORD', required: true, secret: true }]),
      configuration: {
        networkMode: 'service:gluetun', imageTag: '9.1', dependsOn: [],
        portMappings: [{ containerPort: 80, hostPort: 8080 }],
        volumeMounts: [{ containerPath: '/data', hostPath: './client_data' }],
      },
    },
  ],
}

describe('importing from the community', () => {
  beforeEach(() => {
    useStackBuilderStore.getState().clearStack()
    vi.mocked(api.stacks.getSharedStack.query).mockResolvedValue(shared as never)
    render(
      <CommunityMarketplace initialFeatured={[]} initialPopular={[listed] as any} categories={[]}
        marketplaceStats={{ totalStacks: 1, totalDownloads: 0, activeContributors: 1, featuredStacks: 0 }} />,
    )
  })

  it('takes the whole stack, not what the card shows', async () => {
    await userEvent.click(screen.getByRole('button', { name: /^import/i }))
    await waitFor(() => expect(useStackBuilderStore.getState().services).toHaveLength(2))
    const { client, gluetun } = parse(useStackBuilderStore.getState().exportDockerCompose()).services
    expect(client).toMatchObject({ image: 'acme/client:9.1', network_mode: 'service:gluetun', volumes: ['./client_data:/data'] })
    expect(client.environment.DB_PASSWORD).toMatch(/.{20,}/)
    expect(gluetun.ports).toEqual(['8080:80'])
    expect(useStackBuilderStore.getState().services[1].service.category?.name).toBe('Media')
  })
})
