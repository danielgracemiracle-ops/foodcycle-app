import 'server-only'
import type { Db, User } from '@/types'
import { isOpenDeliveryJob } from '@/lib/delivery'

/**
 * Trims the shared document down to what the signed-in viewer may see.
 * Admins get everything; everyone else gets public catalog data plus their own records.
 */
export function scopeForViewer(db: Db): Db {
  const viewer = db.session ? db.users.find((u) => u.id === db.session!.userId) : undefined
  if (viewer?.role === 'admin' && viewer.status !== 'suspended') return db

  const id = viewer?.id
  const myRestaurant = viewer?.restaurantId
  const myInstitution = viewer?.institutionId
  const own = <T extends { userId: string }>(rows: T[]) => (id ? rows.filter((r) => r.userId === id) : [])

  const publicUser = (u: User): User =>
    u.id === id
      ? u
      : {
          id: u.id,
          name: u.name,
          email: '',
          role: u.role,
          avatarUrl: u.avatarUrl,
          location: u.location,
          status: u.status,
          createdAt: u.createdAt,
          restaurantId: u.restaurantId,
          institutionId: u.institutionId,
        }

  const isCourier = viewer?.role === 'courier' && viewer.status !== 'suspended'
  const courierOrderIds = new Set(
    isCourier ? db.orders.filter((o) => isOpenDeliveryJob(o) || o.courierId === id).map((o) => o.id) : [],
  )

  const donations = db.donations.filter(
    (d) =>
      courierOrderIds.has(d.orderId) ||
      (id && d.donorId === id) ||
      (myRestaurant && d.restaurantId === myRestaurant) ||
      (myInstitution && d.institutionId === myInstitution),
  )
  const visibleDonationIds = new Set(donations.map((d) => d.id))

  return {
    ...db,
    users: db.users.map(publicUser),
    restaurants: db.restaurants.map((r) => (r.id === myRestaurant ? r : { ...r, legal: undefined })),
    institutions: db.institutions.map((i) => (i.id === myInstitution ? i : { ...i, legal: undefined })),
    orders: db.orders.filter(
      (o) =>
        courierOrderIds.has(o.id) ||
        (id && o.customerId === id) ||
        (myRestaurant && o.restaurantId === myRestaurant) ||
        (o.donationId !== undefined && visibleDonationIds.has(o.donationId)),
    ).map((o) =>
      o.handoverCode &&
      !(myInstitution && donations.some((d) => d.id === o.donationId && d.institutionId === myInstitution)) &&
      !(o.type === 'self' && id && o.customerId === id)
        ? { ...o, handoverCode: undefined }
        : o,
    ),
    payments: own(db.payments),
    refunds: own(db.refunds ?? []),
    couriers: own(db.couriers ?? []),
    courierPayouts: own(db.courierPayouts ?? []),
    donations,
    notifications: own(db.notifications),
    favorites: own(db.favorites),
    complaints: own(db.complaints),
    preferences: own(db.preferences),
    carts: id ? { [id]: db.carts[id] ?? [] } : {},
    checkoutDrafts: id ? { [id]: db.checkoutDrafts[id] } : {},
  }
}
