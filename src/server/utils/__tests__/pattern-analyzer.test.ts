import { describe, it, expect } from 'vitest'
import type { PrismaClient } from '@prisma/client'
import { PatternAnalyzer } from '../pattern-analyzer'

describe('pattern analysis', () => {
  // Five million combinations used to run the app out of memory.
  it('stays cheap for stacks with the whole catalog', async () => {
    const stack = { stack_services: Array.from({ length: 58 }, (_, i) => ({ serviceId: i + 1 })) }
    const db = { stacks: { findMany: async () => [stack, stack] } } as unknown as PrismaClient
    const started = performance.now()
    await new PatternAnalyzer(db).analyzeStackPatterns()
    expect(performance.now() - started).toBeLessThan(2000)
  })
})
