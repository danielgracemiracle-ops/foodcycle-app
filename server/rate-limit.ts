import 'server-only'
import { headers } from 'next/headers'
import { pool } from '@/lib/db'

export class RateLimitError extends Error {
  constructor(message = 'Too many attempts. Please wait a few minutes and try again.') {
    super(message)
    this.name = 'RateLimitError'
  }
}

export interface RateRule {
  /** Short name of the protected action, e.g. `login`. */
  name: string
  limit: number
  windowSeconds: number
}

export const RULES = {
  login: { name: 'login', limit: 8, windowSeconds: 10 * 60 },
  register: { name: 'register', limit: 5, windowSeconds: 60 * 60 },
  password: { name: 'password', limit: 6, windowSeconds: 15 * 60 },
  upload: { name: 'upload', limit: 30, windowSeconds: 10 * 60 },
  checkout: { name: 'checkout', limit: 10, windowSeconds: 10 * 60 },
  refund: { name: 'refund', limit: 5, windowSeconds: 60 * 60 },
  payout: { name: 'payout', limit: 5, windowSeconds: 60 * 60 },
  rating: { name: 'rating', limit: 20, windowSeconds: 60 * 60 },
  handover: { name: 'handover', limit: 6, windowSeconds: 15 * 60 },
} satisfies Record<string, RateRule>

let ready: Promise<unknown> | null = null
function ensureTable() {
  ready ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS rate_limits (
         key text PRIMARY KEY,
         window_start timestamptz NOT NULL,
         hits integer NOT NULL
       )`,
    )
    .catch((error) => {
      ready = null
      throw error
    })
  return ready
}

/** Best-effort client address from the proxy headers Vercel sets. */
export async function clientIp(source?: Headers) {
  const h = source ?? (await headers())
  return h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}

/**
 * Fixed-window counter stored in Postgres so it holds across serverless instances.
 * Throws `RateLimitError` once `rule.limit` hits are used in the current window.
 */
export async function hit(rule: RateRule, subject: string) {
  await ensureTable()
  const key = `${rule.name}:${subject.toLowerCase().slice(0, 200)}`
  const { rows } = await pool.query<{ hits: number }>(
    `INSERT INTO rate_limits (key, window_start, hits) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       hits = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN 1 ELSE rate_limits.hits + 1 END,
       window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN now() ELSE rate_limits.window_start END
     RETURNING hits`,
    [key, rule.windowSeconds],
  )
  if (rows[0].hits > rule.limit) throw new RateLimitError()
}

/** Limits by the caller's IP and, when given, by a second subject such as an email or user id. */
export async function limit(rule: RateRule, subject?: string, source?: Headers) {
  await hit(rule, `ip:${await clientIp(source)}`)
  if (subject) await hit(rule, `id:${subject}`)
}
