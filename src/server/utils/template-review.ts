import type { Prisma, PrismaClient } from '@prisma/client'

/**
 * An admin approves a public template as it is at that moment. Every change to
 * its content calls this first: the template leaves the community until it is
 * approved again. Does nothing for a stack that is not approved.
 */
export async function backToReview(
  db: PrismaClient | Prisma.TransactionClient,
  stackId: string,
): Promise<void> {
  await db.stacks.updateMany({
    where: { id: stackId, status: 'public' },
    data: { status: 'pending_approval', isTemplate: true, updatedAt: new Date() },
  })
}
