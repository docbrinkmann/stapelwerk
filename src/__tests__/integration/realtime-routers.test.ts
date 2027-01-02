import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createTRPCContext } from '@/server/trpc'
import { appRouter } from '@/server/root'
import { TRPCError } from '@trpc/server'

// Mock Prisma client
vi.mock('@/lib/db-utils', () => ({
  prisma: {
    terminal_sessions: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    stacks: {
      findUnique: vi.fn(),
    },
  },
}))

import { prisma } from '@/lib/db-utils'

describe('Terminal Router Integration Tests', () => {
  let caller: ReturnType<typeof appRouter.createCaller>
  
  beforeEach(async () => {
    vi.clearAllMocks()
    
    const ctx = await createTRPCContext({
      req: undefined,
      userId: 'test-user-id',
    })
    caller = appRouter.createCaller(ctx)

    // logs.*/terminal.* now verify stack ownership; default the caller as owner
    // (per-test mocks override this for the not-found / unauthorized cases).
    ;(prisma.stacks.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ userId: 'test-user-id' })
  })

  describe('terminal.create', () => {
    it('creates a new terminal session', async () => {
      ;(prisma.stacks.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: 'stack-123',
        userId: 'test-user-id',
      })
      
      const mockSession = {
        id: 'session-123',
        stackId: 'stack-123',
        userId: 'test-user-id',
        containerId: null,
        status: 'active',
        command: '/bin/sh',
        startedAt: new Date(),
        lastActivity: new Date(),
      }
      
      ;(prisma.terminal_sessions.create as ReturnType<typeof vi.fn>).mockResolvedValue(mockSession)
      
      const result = await caller.terminal.create({
        stackId: 'stack-123',
      })
      
      expect(result.id).toBe('session-123')
      expect(result.status).toBe('active')
      expect(result.wsUrl).toBeDefined()
    })

    it('throws error for non-existent stack', async () => {
      ;(prisma.stacks.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null)
      
      await expect(
        caller.terminal.create({ stackId: 'non-existent' })
      ).rejects.toThrow(TRPCError)
    })
  })

  describe('terminal.get', () => {
    it('returns session by ID', async () => {
      const mockSession = {
        id: 'session-123',
        stackId: 'stack-123',
        userId: 'test-user-id',
        containerId: null,
        status: 'active',
        command: '/bin/sh',
        exitCode: null,
        startedAt: new Date(),
        endedAt: null,
        lastActivity: new Date(),
      }
      
      ;(prisma.terminal_sessions.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(mockSession)
      
      const result = await caller.terminal.get({ sessionId: 'session-123' })
      
      expect(result.id).toBe('session-123')
    })

    it('throws error for unauthorized access', async () => {
      const mockSession = {
        id: 'session-123',
        userId: 'other-user-id', // Different user
        // ...
      }
      
      ;(prisma.terminal_sessions.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(mockSession)
      
      await expect(
        caller.terminal.get({ sessionId: 'session-123' })
      ).rejects.toThrow(TRPCError)
    })
  })

  describe('terminal.list', () => {
    it('returns sessions for a stack', async () => {
      const mockSessions = [
        {
          id: 'session-1',
          stackId: 'stack-123',
          userId: 'test-user-id',
          status: 'active',
          command: '/bin/sh',
          startedAt: new Date(),
          lastActivity: new Date(),
        },
      ]
      
      ;(prisma.terminal_sessions.findMany as ReturnType<typeof vi.fn>).mockResolvedValue(mockSessions)
      
      const result = await caller.terminal.list({
        stackId: 'stack-123',
      })
      
      expect(result).toHaveLength(1)
    })
  })

  describe('terminal.close', () => {
    it('closes an active session', async () => {
      const mockSession = {
        id: 'session-123',
        userId: 'test-user-id',
        status: 'active',
      }
      
      ;(prisma.terminal_sessions.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(mockSession)
      ;(prisma.terminal_sessions.update as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockSession,
        status: 'closed',
        exitCode: 0,
        endedAt: new Date(),
      })
      
      const result = await caller.terminal.close({
        sessionId: 'session-123',
        exitCode: 0,
      })
      
      expect(result.status).toBe('closed')
    })
  })

  describe('terminal.connectionInfo', () => {
    it('returns WebSocket connection info', async () => {
      const result = await caller.terminal.connectionInfo()
      
      expect(result.wsUrl).toContain('ws://')
      expect(result.protocol).toBe('terminal')
      expect(result.actions).toBeDefined()
      expect(result.messageFormats).toBeDefined()
    })
  })
})
