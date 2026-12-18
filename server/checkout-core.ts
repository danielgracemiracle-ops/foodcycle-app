import 'server-only'
import type { Db, Donation, Order, OrderItem } from '@/types'
import { calculateGrade } from '@/lib/quality'
import { isPurchasable } from '@/lib/recommendation'
import { formatDateTime, formatRupiah, formatTime } from '@/lib/format'
import { deliveryFeeFor, donationDeliveryFees } from '@/lib/courier-pay'
import { commit, getDb, nextNumber, txQuery } from './services/mock-db'
import { confirmCheckout } from './services/stock-api'
import { notify, notifyAdmins, ServiceError, uid } from './services/utils'

/**
 * Not part of the client-callable services: fulfilment only runs after Duitku confirms the
 * money has arrived (signed callback or server-side status check).
 */

export function validateCart(db: Db, userId: string, stockHeld = false) {
  const cart = db.carts[userId] ?? []
  if (cart.length === 0) throw new ServiceError('Your cart is empty. Add at least one item to check out.')
  for (const item of cart) {
    const food = db.foods.find((f) => f.id === item.foodId)
    if (!food || !(stockHeld ? food.status === 'active' && new Date(food.pickupEnd).getTime() > Date.now() : isPurchasable(food)))
      throw new ServiceError(`${food?.name ?? 'An item'} is no longer available. Please remove it.`)
    if (!stockHeld && item.quantity > food.quantity) throw new ServiceError(`Only ${food.quantity} pax of ${food.name} left.`)
  }
  return cart
}

/** Prices always come from the server's food records, never from the browser. */
export function cartTotal(db: Db, userId: string, type: Order['type'] = 'self', delivered = false) {
  const cart = db.carts[userId] ?? []
  const food = cart.reduce((s, c) => s + (db.foods.find((f) => f.id === c.foodId)?.price ?? 0) * c.quantity, 0)
  if (type !== 'donation' && !delivered) return food
  const restaurantIds = cart.map((c) => db.foods.find((f) => f.id === c.foodId)?.restaurantId).filter((id): id is string => !!id)
  return food + donationDeliveryFees(restaurantIds, db.restaurants)
}

export interface PaymentRow extends Record<string, unknown> {
  merchant_order_id: string
  user_id: string
  hold_key: string
  amount: number
  method_label: string
  status: 'pending' | 'paid' | 'failed' | 'unfulfilled'
  order_ids: string[]
  reference: string | null
}

export async function lockPayment(merchantOrderId: string) {
  const [row] = await txQuery<PaymentRow>('SELECT * FROM duitku_payments WHERE merchant_order_id = $1 FOR UPDATE', [merchantOrderId])
  return row
}

async function markUnfulfilled(row: PaymentRow, reason: string) {
  await txQuery("UPDATE duitku_payments SET status = 'unfulfilled', paid_at = now() WHERE merchant_order_id = $1", [row.merchant_order_id])
  commit((d) => {
    const paymentId = uid('pay')
    const now = new Date().toISOString()
    d.payments.unshift({
      id: paymentId,
      orderIds: [],
      userId: row.user_id,
      amount: row.amount,
      method: row.method_label,
      status: 'success',
      gatewayOrderId: row.merchant_order_id,
      gatewayReference: row.reference ?? undefined,
      createdAt: now,
    })
    d.refunds.unshift({ id: uid('rf'), paymentId, userId: row.user_id, orderId: row.merchant_order_id, amount: row.amount, reason, status: 'pending', createdAt: now })
    notify(d, row.user_id, 'order', 'Payment received, order not placed', `${reason} A full refund of ${formatRupiah(row.amount)} will be sent back to you.`, '/refunds')
    notifyAdmins(d, 'system', 'Refund needed', `${row.merchant_order_id}: ${formatRupiah(row.amount)} paid but not fulfilled. ${reason}`, '/admin/refunds')
  })
}

/**
 * Turns a verified Duitku payment into orders. Idempotent: the payment row is locked and
 * a row that is already settled returns its existing result.
 */
export async function fulfillPayment(merchantOrderId: string, verified: { amount: number; reference: string | null }) {
  const row = await lockPayment(merchantOrderId)
  if (!row) throw new ServiceError('Payment not found.')
  if (row.status === 'paid') return { status: 'paid' as const, orderIds: row.order_ids }
  if (row.status === 'unfulfilled') return { status: 'unfulfilled' as const, orderIds: [] }
  if (verified.reference) row.reference = verified.reference

  if (verified.amount !== row.amount) {
    console.error('[duitku] amount mismatch', merchantOrderId, verified.amount, row.amount)
    await markUnfulfilled(row, 'The paid amount did not match the order total.')
    return { status: 'unfulfilled' as const, orderIds: [] }
  }

  const db = getDb()
  const userId = row.user_id
  const user = db.users.find((u) => u.id === userId)
  const draft = db.checkoutDrafts[userId]
  if (!user || !draft || draft.holdKey !== row.hold_key) {
    await markUnfulfilled(row, 'Your cart changed while the payment was in progress.')
    return { status: 'unfulfilled' as const, orderIds: [] }
  }
  let cart
  try {
    cart = validateCart(db, userId, true)
  } catch (e) {
    await markUnfulfilled(row, e instanceof ServiceError ? e.message : 'An item became unavailable.')
    return { status: 'unfulfilled' as const, orderIds: [] }
  }
  if (cartTotal(db, userId, draft.type, !!draft.deliveryAddress) !== row.amount) {
    await markUnfulfilled(row, 'Prices changed while the payment was in progress.')
    return { status: 'unfulfilled' as const, orderIds: [] }
  }

  const byRestaurant = new Map<string, typeof cart>()
  for (const c of cart) {
    const restaurantId = db.foods.find((f) => f.id === c.foodId)!.restaurantId
    byRestaurant.set(restaurantId, [...(byRestaurant.get(restaurantId) ?? []), c])
  }
  const plannedIds: string[] = []
  for (const _ of byRestaurant.keys()) plannedIds.push(`ORD-${await nextNumber('order_number_seq')}`)
  const donationIds: string[] = []
  if (draft.type === 'donation' && draft.institutionId)
    for (const _ of byRestaurant.keys()) donationIds.push(`DON-${await nextNumber('donation_number_seq')}`)

  try {
    await confirmCheckout(row.hold_key, userId, plannedIds)
  } catch (e) {
    await markUnfulfilled(row, e instanceof ServiceError ? e.message : 'The stock reservation expired.')
    commit((d) => {
      d.checkoutDrafts[userId] = undefined
    })
    return { status: 'unfulfilled' as const, orderIds: [] }
  }

  const orderIds: string[] = []
  commit((d) => {
    const now = new Date().toISOString()
    const paymentId = uid('pay')

    for (const [index, [restaurantId, lines]] of [...byRestaurant].entries()) {
      const orderId = plannedIds[index]
      const items: OrderItem[] = lines.map((c) => {
        const food = d.foods.find((f) => f.id === c.foodId)!
        food.soldCount += c.quantity
        return {
          id: uid('oi'),
          foodId: food.id,
          name: food.name,
          image: food.image,
          price: food.price,
          originalPrice: food.originalPrice,
          quantity: c.quantity,
          grade: calculateGrade(food),
          category: food.category,
          weightKg: food.weightKg,
        }
      })
      const subtotal = items.reduce((s, i) => s + i.originalPrice * i.quantity, 0)
      const orderTotal = items.reduce((s, i) => s + i.price * i.quantity, 0)
      const foods = lines.map((c) => d.foods.find((f) => f.id === c.foodId)!)
      const order: Order = {
        id: orderId,
        customerId: userId,
        restaurantId,
        items,
        type: draft.type,
        status: 'Payment Confirmed',
        history: [
          { status: 'Pending', at: now },
          { status: 'Payment Confirmed', at: now },
        ],
        subtotal,
        discount: subtotal - orderTotal,
        total: orderTotal,
        pickupStart: foods.reduce((a, f) => (f.pickupStart > a ? f.pickupStart : a), foods[0].pickupStart),
        pickupEnd: foods.reduce((a, f) => (f.pickupEnd < a ? f.pickupEnd : a), foods[0].pickupEnd),
        paymentId,
        reviewed: false,
        createdAt: now,
      }
      if (draft.type === 'self' && draft.deliveryAddress) order.deliveryAddress = draft.deliveryAddress
      if (draft.type === 'donation' || order.deliveryAddress)
        order.deliveryFee = deliveryFeeFor(d.restaurants.find((r) => r.id === restaurantId))

      const restaurant = d.restaurants.find((r) => r.id === restaurantId)
      if (draft.type === 'donation' && draft.institutionId) {
        const donation: Donation = {
          id: donationIds[index],
          orderId,
          donorId: userId,
          restaurantId,
          institutionId: draft.institutionId,
          foodSummary: items.map((i) => i.name).join(', '),
          quantity: items.reduce((s, i) => s + i.quantity, 0),
          value: orderTotal,
          urgencyAtDonation: d.institutions.find((institution) => institution.id === draft.institutionId)?.donationUrgency ?? 'medium',
          needAtDonation: d.institutions.find((institution) => institution.id === draft.institutionId)?.mealsNeeded ?? 20,
          message: draft.message?.trim() || undefined,
          status: 'Purchased',
          history: [{ status: 'Purchased', at: now }],
          createdAt: now,
        }
        order.donationId = donation.id
        d.donations.unshift(donation)
        const inst = d.institutions.find((i) => i.id === draft.institutionId)
        notify(d, inst?.ownerId, 'donation', 'New donation available', `${donation.quantity} pax · ${donation.foodSummary} from ${restaurant?.name}. Please accept or decline.`, '/institution/donations')
      }

      d.orders.unshift(order)
      orderIds.push(orderId)
      notify(d, restaurant?.ownerId, 'order', 'New order received', `${orderId} — ${items.map((i) => `${i.quantity} pax ${i.name}`).join(', ')}.`, '/restaurant/orders')
      for (const food of foods)
        if (food.quantity > 0 && food.quantity <= 2)
          notify(d, restaurant?.ownerId, 'stock', 'Stock running low', `${food.name} has only ${food.quantity} pax left.`, '/restaurant/listings')
    }

    d.payments.unshift({
      id: paymentId,
      orderIds,
      userId,
      amount: row.amount,
      method: row.method_label,
      status: 'success',
      gatewayOrderId: row.merchant_order_id,
      gatewayReference: row.reference ?? undefined,
      createdAt: now,
    })
    d.carts[userId] = []
    d.checkoutDrafts[userId] = undefined
    const confirmedOrders = orderIds.flatMap((orderId) => {
      const order = d.orders.find((item) => item.id === orderId)
      return order ? [order] : []
    })
    const emailContent = {
      subject: orderIds.length === 1 ? `Payment received — ${orderIds[0]}` : `Payment received — ${orderIds.length} orders`,
      heading: orderIds.length === 1 ? 'Payment received — your order is confirmed' : 'Payment received — your orders are confirmed',
      details: [
        { label: 'Total paid', value: formatRupiah(row.amount) },
        { label: 'Payment method', value: row.method_label },
        ...confirmedOrders.flatMap((order) => {
          const restaurant = d.restaurants.find((item) => item.id === order.restaurantId)
          const fulfillment = order.type === 'donation' ? 'Donation delivery' : order.deliveryAddress ? 'Courier delivery' : 'Restaurant pickup'
          return [
            { label: 'Order', value: order.id },
            { label: 'Restaurant', value: restaurant?.name ?? 'FoodCycle partner' },
            { label: 'Items', value: order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ') },
            { label: 'Fulfillment', value: fulfillment },
            ...(fulfillment === 'Restaurant pickup' && restaurant
              ? [{ label: 'Pickup address', value: `${restaurant.address}, ${restaurant.city}` }]
              : []),
            { label: 'Pickup window', value: `${formatDateTime(order.pickupStart)}–${formatTime(order.pickupEnd)}` },
          ]
        }),
      ],
      links: confirmedOrders.map((order) => ({ label: `View order ${order.id}`, href: `/orders/${encodeURIComponent(order.id)}` })),
      maps: confirmedOrders.flatMap((order) => {
        const restaurant = d.restaurants.find((item) => item.id === order.restaurantId)
        const isRestaurantPickup = order.type !== 'donation' && !order.deliveryAddress
        return isRestaurantPickup && restaurant
          ? [{ label: `Open ${restaurant.name} in Google Maps`, query: `${restaurant.address}, ${restaurant.city}` }]
          : []
      }),
    }
    notify(d, userId, 'order', 'Payment successful', `${formatRupiah(row.amount)} paid via ${row.method_label}. ${orderIds.length} ${orderIds.length === 1 ? 'order' : 'orders'} confirmed.`, `/orders/${orderIds[0]}`, emailContent)
  })

  await txQuery("UPDATE duitku_payments SET status = 'paid', order_ids = $2, reference = $3, paid_at = now() WHERE merchant_order_id = $1", [
    merchantOrderId,
    orderIds,
    row.reference,
  ])
  return { status: 'paid' as const, orderIds }
}

export async function markPaymentFailed(merchantOrderId: string) {
  const [payment] = await txQuery<{ user_id: string; amount: number; method_label: string }>(
    "UPDATE duitku_payments SET status = 'failed' WHERE merchant_order_id = $1 AND status = 'pending' RETURNING user_id, amount, method_label",
    [merchantOrderId],
  )
  if (!payment) return

  commit((d) => {
    notify(
      d,
      payment.user_id,
      'order',
      'Payment failed',
      `Your payment of ${formatRupiah(Number(payment.amount))} via ${payment.method_label} was not completed. You can try again from your cart.`,
      '/cart',
    )
  })
}

/** Queues a manual refund for a paid order (Duitku has no refund API). */
export function queueRefund(d: Db, order: Order, reason: string) {
  const payment = d.payments.find((p) => p.id === order.paymentId)
  if (!payment || payment.status !== 'success') return
  if (d.refunds.some((r) => r.orderId === order.id)) return
  d.refunds.unshift({
    id: uid('rf'),
    orderId: order.id,
    paymentId: payment.id,
    userId: order.customerId,
    amount: order.total + (order.deliveryFee ?? 0),
    reason,
    status: 'pending',
    createdAt: new Date().toISOString(),
  })
  notifyAdmins(d, 'system', 'Refund needed', `${order.id}: refund ${formatRupiah(order.total + (order.deliveryFee ?? 0))} — ${reason}`, '/admin/refunds')
}
