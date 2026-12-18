import 'server-only'
import { betterAuth } from 'better-auth'
import { nextCookies } from 'better-auth/next-js'
import { Resend } from 'resend'
import { pool } from '@/lib/db'

const toOrigin = (value?: string) => {
  if (!value) return undefined
  const url = value.startsWith('http') ? value : `https://${value}`
  try {
    return new URL(url).origin
  } catch {
    return undefined
  }
}

const isDev = process.env.NODE_ENV === 'development'
export const requireVerification = process.env.NODE_ENV === 'production'

const baseURL =
  process.env.BETTER_AUTH_URL ||
  toOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
  toOrigin(process.env.VERCEL_URL) ||
  process.env.V0_RUNTIME_URL

const trustedOrigins = (
  isDev
    ? [
        'http://localhost:3000',
        toOrigin(process.env.V0_RUNTIME_URL),
        toOrigin(process.env.V0_DEV_APP_URL),
        toOrigin(process.env.V0_BUILD_URL),
        toOrigin(process.env.V0_SANDBOX_URL),
      ]
    : [toOrigin(process.env.VERCEL_URL), toOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL)]
).filter((o): o is string => Boolean(o))

export const auth = betterAuth({
  database: pool,
  baseURL,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: requireVerification,
    sendResetPassword: async ({ user, url }) => {
      const domain = process.env.RESEND_EMAIL_DOMAIN
      if (!process.env.RESEND_API_KEY || !domain) {
        throw new Error('Password reset email is not configured.')
      }
      const resend = new Resend(process.env.RESEND_API_KEY)
      const { error } = await resend.emails.send({
        from: `FoodCycle <no-reply@${domain}>`,
        to: [user.email],
        subject: 'Reset your FoodCycle password',
        text: `Use this link to reset your FoodCycle password. The link expires in one hour.\n\n${url}\n\nIf you did not request this, you can ignore this email.`,
      })
      if (error) throw new Error('Password reset email could not be sent.')
    },
  },
  emailVerification: {
    expiresIn: 60 * 60,
    sendOnSignUp: requireVerification,
    sendOnSignIn: requireVerification,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      const domain = process.env.RESEND_EMAIL_DOMAIN
      if (!process.env.RESEND_API_KEY || !domain) {
        throw new Error('Email verification is not configured.')
      }
      const resend = new Resend(process.env.RESEND_API_KEY)
      const { error } = await resend.emails.send({
        from: `FoodCycle <no-reply@${domain}>`,
        to: [user.email],
        subject: 'Verify your FoodCycle email address',
        text: `Confirm that this email belongs to you by opening the link below. The link expires in one hour.\n\n${url}\n\nIf you did not create a FoodCycle account, you can ignore this email.`,
      })
      if (error) throw new Error('Email verification could not be sent.')
    },
  },
  ...(isDev
    ? {
        advanced: {
          // Required by the cross-site v0 preview iframe. Without these
          // attributes, login succeeds but the next request appears signed out.
          defaultCookieAttributes: {
            sameSite: 'none' as const,
            secure: true,
          },
        },
      }
    : {}),
  plugins: [nextCookies()],
})
