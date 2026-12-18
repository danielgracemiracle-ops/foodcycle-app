import 'server-only'
import { headers } from 'next/headers'
import type { PoolClient } from 'pg'
import type { Db, Notification } from '@/types'
import { createSeed, DB_VERSION, DEMO_COURIER } from '@/data/seed'
import { calculateFoodGrade } from '@/lib/quality'
import { computeDonationUrgency } from '@/lib/urgency'
import { ensureCourierDemo } from '@/data/courier-demo'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { sendNotificationEmail } from './notification-email'
import { dbContext, type DbContext, type Sequence } from './services/mock-db'
import { isPublicDemoMode } from './public-demo'

const DAY_MS = 864e5
const demoSeedCreatedAt = Date.now()
const demoSeed = createSeed(demoSeedCreatedAt)
const demoFoodIds = new Set(demoSeed.foods.map((food) => food.id))
/** How long before "now" each demo food was prepared, so grades A–E stay spread out across days. */
const demoFoodAgeMs = new Map(
  demoSeed.foods.map((food) => [food.id, demoSeedCreatedAt - new Date(food.preparedAt ?? food.createdAt).getTime()]),
)
const demoRestaurantLocations = new Map<string, { latitude: number; longitude: number }>()
for (const { id, latitude, longitude } of demoSeed.restaurants) {
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    demoRestaurantLocations.set(id, { latitude: latitude!, longitude: longitude! })
  }
}

function addDemoRestaurantLocations(doc: Db) {
  const userIds = new Set(doc.users.map((user) => user.id))
  const userEmails = new Set(doc.users.map((user) => user.email.toLowerCase()))
  for (const user of demoSeed.users) {
    if (!userIds.has(user.id) && !userEmails.has(user.email.toLowerCase())) doc.users.push({ ...user })
  }
  const foodIds = new Set(doc.foods.map((food) => food.id))
  const seededFoods = new Map(demoSeed.foods.map((food) => [food.id, food]))
  for (const food of doc.foods) {
    const seeded = seededFoods.get(food.id)
    if (!seeded) continue
    if (!food.preparedAt) food.preparedAt = seeded.preparedAt
    // Older stored demo variants copied the wrong source dish, so keep their photo and details in step with the seed.
    if (food.image.startsWith('/foods/') && food.image !== seeded.image) {
      Object.assign(food, {
        image: seeded.image,
        category: seeded.category,
        restaurantId: seeded.restaurantId,
        ingredients: seeded.ingredients,
        allergens: seeded.allergens,
      })
    }
  }
  for (const food of demoSeed.foods) {
    if (!foodIds.has(food.id)) doc.foods.push({ ...food })
  }
  const seededEmergencies = new Map(demoSeed.institutions.map((institution) => [institution.id, institution]))
  for (const institution of doc.institutions) {
    const seeded = seededEmergencies.get(institution.id)
    if (institution.emergencyType === undefined && seeded?.emergencyType) {
      institution.emergencyType = seeded.emergencyType
      institution.emergencyNote = seeded.emergencyNote
    }
    institution.donationUrgency = computeDonationUrgency(institution)
  }
  if (doc.version >= DB_VERSION) return
  const seededInstitutions = new Map(demoSeed.institutions.map((institution) => [institution.id, institution]))
  for (const institution of doc.institutions) {
    const seeded = seededInstitutions.get(institution.id)
    institution.donationUrgency ??= seeded?.donationUrgency ?? 'medium'
  }
  const institutions = new Map(doc.institutions.map((institution) => [institution.id, institution]))
  for (const donation of doc.donations) {
    const institution = institutions.get(donation.institutionId)
    donation.urgencyAtDonation ??= institution?.donationUrgency ?? 'medium'
    donation.needAtDonation ??= institution?.mealsNeeded ?? 20
  }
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
    const ageMs = demoFoodAgeMs.get(food.id)
    if (ageMs !== undefined) food.preparedAt = new Date(now - ageMs).toISOString()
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

function createPublicDemoDb(): Db {
  const db = normalize(createSeed())
  db.session = {
    userId: 'u-cust',
    createdAt: new Date().toISOString(),
    device: 'Public read-only demo',
  }
  return db
}

function runPublicDemo<T>(fn: () => Promise<T>) {
  const ctx: DbContext = { db: createPublicDemoDb(), dirty: false, readOnly: true }
  return dbContext.run(ctx, fn)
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
  if (await isPublicDemoMode()) return runPublicDemo(fn)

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
      { channel: 'email', recipient: user?.email, enabled: preferences?.email === true, send: sendNotificationEmail },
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
  if (await isPublicDemoMode()) return createPublicDemoDb()

  const client = await pool.connect()
  try {
    const db = await loadDoc(client, false)
    await attachSession(db)
    return db
  } finally {
    client.release()
  }
}
