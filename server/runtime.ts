import 'server-only'
import { headers } from 'next/headers'
import type { PoolClient } from 'pg'
import type { Db, Notification } from '@/types'
import { createSeed, DB_VERSION, DEMO_COURIER } from '@/data/seed'
import { calculateFoodGrade } from '@/lib/quality'
import { ensureCourierDemo } from '@/data/courier-demo'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { dbContext, type DbContext, type Sequence } from './services/mock-db'

const DAY_MS = 864e5
const demoSeed = createSeed()
const demoFoodIds = new Set(demoSeed.foods.map((food) => food.id))
const demoRestaurantLocations = new Map<string, { latitude: number; longitude: number }>()
for (const { id, latitude, longitude } of demoSeed.restaurants) {
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    demoRestaurantLocations.set(id, { latitude: latitude!, longitude: longitude! })
  }
}

function addDemoRestaurantLocations(doc: Db) {
  if (doc.version >= DB_VERSION) return
  for (const restaurant of doc.restaurants) {
    if (restaurant.latitude !== undefined || restaurant.longitude !== undefined) continue
    const location = demoRestaurantLocations.get(restaurant.id)
    if (location) Object.assign(restaurant, location)
  }
  doc.version = DB_VERSION
}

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
  addDemoRestaurantLocations(doc)
  doc.refunds ??= []
  if (!doc.users.some((u) => u.id === DEMO_COURIER.id || u.email === DEMO_COURIER.email)) {
    doc.users.push({ ...DEMO_COURIER })
  }
  refreshDemoFoods(doc)
  ensureCourierDemo(doc)
  const computedAt = new Date().toISOString()
  for (const food of doc.foods) food.gradeSnapshot = { ...calculateFoodGrade(food), computedAt }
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
    const existingNotificationIds = new Set(db.notifications.map((notification) => notification.id))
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
    if (ctx.dirty) {
      const added = ctx.db.notifications.filter((notification) => !existingNotificationIds.has(notification.id))
      if (added.length) {
        try {
          await deliverNotifications(added, ctx.db)
        } catch (error) {
          console.error('[notifications] delivery pipeline failed', error)
        }
      }
    }
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

type DeliveryChannel = 'email' | 'whatsapp'
type DeliveryState = NonNullable<Notification['delivery']>[DeliveryChannel]

async function setDeliveryState(notificationId: string, channel: DeliveryChannel, state: DeliveryState, expected?: DeliveryState) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const db = await loadDoc(client, true)
    const notification = db.notifications.find((item) => item.id === notificationId)
    if (!notification) {
      await client.query('ROLLBACK')
      return false
    }
    notification.delivery ??= { email: 'pending', whatsapp: 'pending' }
    if (expected && notification.delivery[channel] !== expected) {
      await client.query('ROLLBACK')
      return false
    }
    notification.delivery[channel] = state
    notification.delivery.checkedAt = new Date().toISOString()
    await client.query('UPDATE app_state SET doc = $1, updated_at = now() WHERE id = 1', [JSON.stringify({ ...db, session: null })])
    await client.query('COMMIT')
    return true
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

async function sendEmail(notification: Notification, recipient: string) {
  const apiKey = process.env.RESEND_API_KEY
  const domain = process.env.RESEND_EMAIL_DOMAIN
  if (!apiKey || !domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return 'skipped' as const

  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL
    ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined)
    ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)
  let actionHref: string | undefined
  if (configuredOrigin && notification.href?.startsWith('/') && !notification.href.startsWith('//')) {
    try {
      const origin = new URL(configuredOrigin)
      if (origin.protocol === 'https:' || origin.hostname === 'localhost') {
        actionHref = new URL(notification.href, origin).toString()
      }
    } catch {
      actionHref = undefined
    }
  }

  const orderEmail = notification.type === 'order'
  const heading = orderEmail ? 'Your FoodCycle order update' : notification.title
  const text = `${heading}\n\n${notification.title}\n${notification.message}${actionHref ? `\n\nView your order: ${actionHref}` : ''}`
  const html = `<main style="max-width:560px;margin:0 auto;padding:32px 24px;font-family:Arial,sans-serif;color:#17211c;line-height:1.6"><p style="margin:0 0 20px;font-size:13px;font-weight:700;letter-spacing:1px;color:#28764b">FOODCYCLE</p><h1 style="margin:0 0 12px;font-size:24px;line-height:1.3">${escapeHtml(heading)}</h1><p style="margin:0 0 8px;font-weight:700">${escapeHtml(notification.title)}</p><p style="margin:0 0 24px">${escapeHtml(notification.message)}</p>${actionHref ? `<p style="margin:0 0 28px"><a href="${escapeHtml(actionHref)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#28764b;color:#ffffff;text-decoration:none;font-weight:700">${orderEmail ? 'View order details' : 'Open FoodCycle'}</a></p>` : ''}<hr style="border:0;border-top:1px solid #e2e8e4;margin:24px 0"><p style="margin:0;font-size:13px;color:#526158">You received this email because email notifications are enabled for your account.</p></main>`

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${notification.id}-email` },
    body: JSON.stringify({
      from: `FoodCycle <notifications@${domain}>`,
      to: [recipient],
      subject: notification.title.slice(0, 180),
      text,
      html,
    }),
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`Resend request failed (${response.status}).`)
  return 'sent' as const
}

async function sendWhatsApp(notification: Notification, recipient: string) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID
  const version = process.env.WHATSAPP_API_VERSION
  const phone = recipient.replace(/[^\d]/g, '')
  if (!token || !phoneNumberId || !version || !/^v\d{2,3}\.\d$/.test(version) || phone.length < 8 || phone.length > 15) return 'skipped' as const
  const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: `${notification.title}\n\n${notification.message}`.slice(0, 4000) } }),
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`WhatsApp request failed (${response.status}).`)
  return 'sent' as const
}

async function deliverNotifications(notifications: Notification[], db: Db) {
  await Promise.all(notifications.map(async (notification) => {
    const user = db.users.find((item) => item.id === notification.userId)
    const preferences = db.preferences.find((item) => item.userId === notification.userId)?.notifications
    const channels: Array<{ channel: DeliveryChannel; recipient?: string; enabled: boolean; send: (notice: Notification, to: string) => Promise<'sent' | 'skipped'> }> = [
      { channel: 'email', recipient: user?.email, enabled: preferences?.email === true, send: sendEmail },
      { channel: 'whatsapp', recipient: user?.phone, enabled: preferences?.whatsapp === true, send: sendWhatsApp },
    ]
    await Promise.all(channels.map(async ({ channel, recipient, enabled, send }) => {
      if (!await setDeliveryState(notification.id, channel, 'processing', 'pending')) return
      try {
        const status = enabled && recipient ? await send(notification, recipient) : 'skipped'
        await setDeliveryState(notification.id, channel, status, 'processing')
      } catch (error) {
        console.error(`[notifications] ${channel} delivery failed`, error)
        await setDeliveryState(notification.id, channel, 'failed', 'processing')
      }
    }))
  }))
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
