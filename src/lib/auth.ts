import { getServerSession } from "next-auth/next"
import type { NextAuthOptions } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import { prisma } from "./prisma"
import { verifyPassword } from "./password"
import { isLockedOut, MAX_FAILURES_TOTAL, recordFailure, recordSuccess, senderKey, takeBack } from "./auth-throttle"
import { getClientIdentifier } from "./rate-limiter"
import { passwordStamp, sessionUser } from "./session-user"

/** No password matches it. Checked where there is none, so that takes just as long. */
const NO_PASSWORD = `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`

/**
 * NextAuth configuration: credentials (email + password) against the users
 * table, JWT sessions carrying the user id for the tRPC context.
 */
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) return null
        const email = credentials.email.toLowerCase().trim()
        if (email.length > 254 || !/^\S+@\S+$/.test(email)) return null // no address, and the throttle would keep it
        // Throttle online brute force / credential stuffing per email and sender.
        const sender = senderKey(email, getClientIdentifier({ headers: req?.headers ?? {} }))
        if (isLockedOut(sender) || isLockedOut(email, Date.now(), MAX_FAILURES_TOTAL)) return null
        // Counted before the first await, or tries at the same moment would all pass
        recordFailure(sender)
        recordFailure(email)
        const user = await prisma.users.findUnique({ where: { email } }).catch((error) => {
          takeBack(sender)
          takeBack(email)
          throw error
        })
        const valid = verifyPassword(credentials.password, user?.passwordHash ?? NO_PASSWORD)
        if (!user?.passwordHash || !valid) return null
        recordSuccess(sender)
        recordSuccess(email)
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: (user as any).role ?? 'user',
          stamp: passwordStamp(user.passwordHash),
        }
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: {
    signIn: "/auth/signin",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.userId = (user as any).id
        token.role = (user as any).role ?? 'user'
        token.stamp = user.stamp
        return token
      }
      // Every later read: end the session with its account or password, keep name
      // and role current. A database failure signs nobody out, the API asks again.
      const current = await sessionUser(prisma, token).catch(() => undefined)
      if (current === null) throw new Error('Session ended: account gone or password changed')
      if (current) {
        token.name = current.name
        token.role = current.role
      }
      return token
    },
    session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.userId
        ;(session.user as any).role = token.role ?? 'user'
      }
      return session
    },
  },
}

// Backwards-compatible aliases (older imports used these names)
export const defaultAuthOptions = authOptions
export const auth = authOptions

export const getPageSession = () => getServerSession(authOptions)
