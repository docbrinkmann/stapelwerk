import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApplyPanel } from '../ApplyPanel'
import { api } from '@/trpc/client'

vi.mock('@/trpc/client', () => ({
  api: {
    deployments: {
      deployStack: { mutate: vi.fn() },
      getJobStatus: { query: vi.fn(async () => ({ status: 'succeeded', mode: 'apply', updatedAt: new Date() })) },
      getJobLogs: { query: vi.fn(async () => ({ logs: [] })) },
    },
  },
}))
const deployStack = api.deployments.deployStack.mutate as unknown as ReturnType<typeof vi.fn>

// The button used to note down a job that nothing ever ran: "running" for good.
describe('ApplyPanel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('deploys the chosen stack and shows its job', async () => {
    deployStack.mockResolvedValue({ id: 'job-1' })
    render(<ApplyPanel stackId="s-1" targetId="t-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Deploy' }))
    expect(deployStack).toHaveBeenCalledWith({ stackId: 's-1', targetId: 't-1' })
    expect(await screen.findByTestId('job-status-panel')).toBeInTheDocument()
  })

  it('says why it may not', async () => {
    deployStack.mockRejectedValue(new Error('Only an admin can deploy directly on this instance.'))
    render(<ApplyPanel stackId="s-1" />)
    await userEvent.click(screen.getByRole('button', { name: 'Deploy' }))
    expect(await screen.findByText(/Only an admin/)).toBeInTheDocument()
  })

  it('needs a stack', () => {
    render(<ApplyPanel />)
    expect(screen.getByRole('button', { name: 'Deploy' })).toBeDisabled()
  })
})
