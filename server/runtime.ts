import 'server-only'
import { headers } from 'next/headers'
import type { PoolClient } from 'pg'
import type { Db } from '@/types'
import { createSeed, DEMO_COURIER } from '@/data/seed'
import { ensureCourierDemo } from '@/data/courier-demo'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { dbContext, type DbContext, type Sequence } from './services/mock-db'

const DAY_MS = 864e5
const demoFoodIds = new Set(createSeed().foods.map((f) => f.id))

/**
 * Demo listings are stored once with fixed timestamps, so their pickup windows would expire and empty the
 * marketplace. Shift them forward by whole days (keeping the time of day) until the window is open again.
 */
function refreshDemoFoods(doc: Db, now = Date.now()) {
  for (const food of doc.foods) {
    if (!demoFoodIds.has(food.id)) continue
    const end = new Date(food.pickupEnd).getTime()
    if (end > now) continue
    const shift = Math.ceil((now - end) / DAY_MS) * DAY_MS
    food.pickupStart = new Date(new Date(food.pickupStart).getTime() + shift).toISOString()
    food.pickupEnd = new Date(end + shift).toISOString()
  }
}

function normalize(doc: Db): Db {
  doc.refunds ??= []
  if (!doc.users.some((u) => u.id === DEMO_COURIER.id || u.email === DEMO_COURIER.email)) {
    doc.users.push({ ...DEMO_COURIER })
  }
  refreshDemoFoods(doc)
  ensureCourierDemo(doc)
  return doc
}

async function loadDoc(client: PoolClient, lock: boolean): Promise<Db> {
  const res = await client.query<{ doc: Db }>(`SELECT doc FROM app_state WHERE id = 1${lock ? ' FOR UPDATE' : ''}`)
  if (res.rowCount) return normalize(res.rows[0].doc)
  const seed = createSeed()
  seed.session = null
  await client.query(
    'INSERT INTO app_state (id, doc, updated_at) VALUES (1, $1, now()) ON CONFLICT (id) DO NOTHING',
    [JSON.stringify(seed)],
  )
  const again = await client.query<{ doc: Db }>(`SELECT doc FROM app_state WHERE id = 1${lock ? ' FOR UPDATE' : ''}`)
  return normalize(again.rows[0].doc)
}

async function attachSession(db: Db) {
  db.session = null
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return
  const email = session.user.email.toLowerCase()
  const user = db.users.find((u) => u.email.toLowerCase() === email)
  if (user)
    db.session = {
      userId: user.id,
      createdAt: new Date(session.session.createdAt).toISOString(),
      device: session.session.userAgent ?? 'Unknown device',
    }
}

/** Runs a service against the shared document. Writes are serialized by the row lock. */
export async function withAppDb<T>(fn: () => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const db = await loadDoc(client, true)
    await attachSession(db)
    const ctx: DbContext = {
      db,
      dirty: false,
      nextval: async (sequence: Sequence) => {
        const res = await client.query<{ n: string }>('SELECT nextval($1::regclass) AS n', [sequence])
        return Number(res.rows[0].n)
      },
      sql: async <R extends Record<string, unknown>>(text: string, params?: unknown[]) =>
        (await client.query<R>(text, params)).rows,
    }
    const result = await dbContext.run(ctx, fn)
    if (ctx.dirty)
      await client.query('UPDATE app_state SET doc = $1, updated_at = now() WHERE id = 1', [
        JSON.stringify({ ...ctx.db, session: null }),
      ])
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/** Read-only snapshot with the current session attached. */
export async function readAppDb(): Promise<Db> {
  const client = await pool.connect()
  try {
    const db = await loadDoc(client, false)
    await attachSession(db)
    return db
  } finally {
    client.release()
  }
}
