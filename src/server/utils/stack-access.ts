import type { PrismaClient } from '@prisma/client'

/** Whether someone may see what is in a stack: their own, or one its owner shared. */
export async function canReadStack(
  db: Pick<PrismaClient, 'stacks'>,
  stackId: string,
  userId: string | undefined,
): Promise<boolean> {
  const stack = await db.stacks.findUnique({ where: { id: stackId }, select: { userId: true, isPublic: true } })
  return !!stack && (stack.isPublic || (!!userId && stack.userId === userId))
}
