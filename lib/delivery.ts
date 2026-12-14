import type { Db, DeliveryAddress, Order } from '@/types'

/** Donations and personal orders with a delivery address travel by courier; the rest are picked up. */
export function needsCourier(order: Pick<Order, 'type' | 'deliveryAddress'>) {
  return order.type === 'donation' || !!order.deliveryAddress
}

/** A packed courier order no courier has claimed yet. */
export function isOpenDeliveryJob(order: Order) {
  return needsCourier(order) && order.status === 'Ready for Pickup' && !order.courierId
}

/** Where a courier's delivery stands: waiting at the restaurant, on the road, or handed over. */
export function deliveryStage(order: Order, db: Pick<Db, 'donations'>): 'pickup' | 'transit' | 'delivered' {
  if (order.status === 'Ready for Pickup') return 'pickup'
  if (order.type !== 'donation') return order.status === 'Picked Up' ? 'transit' : 'delivered'
  const donation = db.donations.find((d) => d.id === order.donationId)
  if (order.status === 'Picked Up' && donation?.status === 'Picked Up') return 'transit'
  return 'delivered'
}

/** Orders owned by this courier, split into in-progress and finished. */
export function courierDeliveries(db: Pick<Db, 'orders' | 'donations'>, courierId: string) {
  const mine = db.orders
    .filter((o) => o.courierId === courierId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return {
    active: mine.filter((o) => deliveryStage(o, db) !== 'delivered' && o.status !== 'Cancelled'),
    done: mine.filter((o) => deliveryStage(o, db) === 'delivered' || o.status === 'Cancelled'),
  }
}

export const ADDRESS_LIMITS = { recipient: 80, phone: 20, address: 300, note: 200 } as const

/** Returns an error message, or undefined when the address is usable. Shared by the form and the server. */
export function validateDeliveryAddress(a: Partial<DeliveryAddress> | undefined): string | undefined {
  if (!a) return 'Add a delivery address.'
  const recipient = a.recipient?.trim() ?? ''
  const phone = a.phone?.trim() ?? ''
  const address = a.address?.trim() ?? ''
  if (!recipient) return 'Enter the recipient name.'
  if (recipient.length > ADDRESS_LIMITS.recipient) return 'Recipient name is too long.'
  if (!/^\+?[0-9\s-]{8,20}$/.test(phone)) return 'Enter a valid phone number.'
  if (address.length < 10) return 'Enter the full street address.'
  if (address.length > ADDRESS_LIMITS.address) return 'Address is too long.'
  if ((a.note?.length ?? 0) > ADDRESS_LIMITS.note) return 'Courier note is too long.'
  const { lat, lng } = a
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng))
    return 'Drop a pin on the map.'
  // Service area is Indonesia.
  if (lat < -11.5 || lat > 6.5 || lng < 94 || lng > 141.5) return 'The pin must be inside Indonesia.'
  return undefined
}

export function cleanDeliveryAddress(a: DeliveryAddress): DeliveryAddress {
  return {
    recipient: a.recipient.trim(),
    phone: a.phone.trim(),
    address: a.address.trim(),
    note: a.note?.trim() || undefined,
    lat: Math.round(a.lat * 1e6) / 1e6,
    lng: Math.round(a.lng * 1e6) / 1e6,
  }
}

export const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`

export function googleMapsSearchLink(query: string) {
  const location = query.trim().slice(0, 500)
  if (!location) return undefined
  const url = new URL('https://www.google.com/maps/search/')
  url.searchParams.set('api', '1')
  url.searchParams.set('query', location)
  return url.toString()
}
