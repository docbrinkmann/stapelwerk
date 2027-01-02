import { createHash } from 'crypto'
import type { PrismaClient } from '@prisma/client'

/** Stands for the password in a session token: a new password gives a new stamp. */
export const passwordStamp = (passwordHash: string): string =>
  createHash('sha256').update(passwordHash).digest('base64url')

/**
 * The account a session token still belongs to, or null once the account is gone
 * or its password changed. The token itself stays valid for 30 days and renews,
 * so every way in (API, page, WebSocket) asks here. The role always comes from
 * the account.
 */
export async function sessionUser(
  prisma: Pick<PrismaClient, 'users'>,
  token: { userId?: unknown; stamp?: unknown } | null,
): Promise<{ id: string; name: string | null; role: string } | null> {
  if (typeof token?.userId !== 'string') return null
  const user = await prisma.users.findUnique({
    where: { id: token.userId },
    select: { id: true, name: true, role: true, passwordHash: true },
  })
  if (!user?.passwordHash || token.stamp !== passwordStamp(user.passwordHash)) return null
  return { id: user.id, name: user.name, role: user.role }
}
