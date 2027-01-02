import { render, screen } from '@testing-library/react'
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { I18nProvider } from '@/lib/i18n/client'

// Same tRPC / React-Query mocks as src/__tests__/integration/community.marketplace.test.tsx
// (that file stays untouched — it runs in the integration suite, this one in test:unit).
vi.mock('@/utils/trpc', () => ({
  trpc: {
    community: {
      searchStacks: { useQuery: () => ({ data: [], isLoading: false }) },
      trackImport: { useMutation: () => ({ mutate: () => {} }) },
    },
  },
}))

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<any>('@tanstack/react-query')
  return { ...actual, useQueryClient: () => ({ invalidateQueries: vi.fn() }) }
})

import CommunityMarketplace from '../CommunityMarketplace'

/**
 * Raw tRPC row (the real server shape): the card's download counter comes from
 * `importCount`; `stats.downloads` is set too so the assertion holds whichever
 * field the card reads.
 */
const rawRow = (): any => ({
  id: 'p1',
  name: 'Demo: Nextcloud + Postgres',
  description: 'Self-hosted cloud',
  userId: 'u1',
  importCount: 1234567,
  stats: { downloads: 1234567 },
  tags: ['storage', 'database'],
  stack_services: [
    { services: { id: 1, name: 'Nextcloud', categories: { name: 'Storage' } } },
    { services: { id: 2, name: 'PostgreSQL', categories: { name: 'Database' } } },
  ],
  createdAt: new Date(),
  updatedAt: new Date(),
})

const marketplaceStats = {
  totalStacks: 3,
  totalDownloads: 1500,
  activeContributors: 12,
  featuredStacks: 4,
}

const renderInLocale = (locale: 'de' | 'en'): void => {
  render(
    <I18nProvider initialLocale={locale}>
      <CommunityMarketplace
        initialFeatured={[]}
        initialPopular={[rawRow()]}
        categories={['Storage']}
        marketplaceStats={marketplaceStats}
      />
    </I18nProvider>,
  )
}

describe('CommunityMarketplace — numbers follow the app language', () => {
  it('groups the hero stat and the card counter the German way', () => {
    renderInLocale('de')

    expect(screen.getByText('1.500')).toBeInTheDocument()
    expect(screen.getByText('1.234.567 Importe')).toBeInTheDocument()
    // Nothing on the page may fall back to the browser/runtime language.
    expect(screen.queryByText('1,500')).toBeNull()
    expect(screen.queryByText('1,234,567 imports')).toBeNull()
  })

  it('groups the same card the English way', () => {
    renderInLocale('en')

    expect(screen.getByText('1,500')).toBeInTheDocument()
    expect(screen.getByText('1,234,567 imports')).toBeInTheDocument()
    expect(screen.queryByText('1.500')).toBeNull()
    expect(screen.queryByText('1.234.567 Importe')).toBeNull()
  })
})
