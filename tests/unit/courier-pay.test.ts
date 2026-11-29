import { describe, expect, it } from 'vitest'
import type { CourierPayout, Donation, Order } from '@/types'
import {
  courierBalance,
  courierEarning,
  DELIVERY_BASE_FEE,
  DELIVERY_FEE_PER_KM,
  deliveryFeeFor,
  donationDeliveryFees,
} from '@/lib/courier-pay'

const order = (over: Partial<Order>): Order =>
  ({
    id: 'ORD-1',
    type: 'donation',
    status: 'Picked Up',
    donationId: 'DON-1',
    courierId: 'u-courier',
    deliveryFee: 10_000,
    createdAt: '2026-11-20T10:00:00Z',
    items: [],
    ...over,
  }) as Order

const delivered = { id: 'DON-1', status: 'Delivered' } as Donation
const payout = (amount: number, status: CourierPayout['status'], userId = 'u-courier') =>
  ({ id: `PO-${amount}-${status}`, userId, amount, status }) as CourierPayout

describe('deliveryFeeFor', () => {
  it('charges at least one km and rounds partial km up', () => {
    expect(deliveryFeeFor({ distanceKm: 0.2 })).toBe(DELIVERY_BASE_FEE + DELIVERY_FEE_PER_KM)
    expect(deliveryFeeFor({ distanceKm: 2.1 })).toBe(DELIVERY_BASE_FEE + DELIVERY_FEE_PER_KM * 3)
    expect(deliveryFeeFor(undefined)).toBe(DELIVERY_BASE_FEE + DELIVERY_FEE_PER_KM)
  })
})

describe('donationDeliveryFees', () => {
  it('charges once per restaurant, not per item', () => {
    const restaurants = [
      { id: 'r1', distanceKm: 1 },
      { id: 'r2', distanceKm: 3 },
    ]
    expect(donationDeliveryFees(['r1', 'r1', 'r2'], restaurants)).toBe(deliveryFeeFor(restaurants[0]) + deliveryFeeFor(restaurants[1]))
  })
})

describe('courierEarning', () => {
  it('keeps 90% of the fee, rounded down', () => {
    expect(courierEarning({ deliveryFee: 10_001 })).toBe(9000)
    expect(courierEarning({ deliveryFee: undefined })).toBe(0)
  })
})

describe('courierBalance', () => {
  const db = {
    donations: [delivered, { id: 'DON-2', status: 'Picked Up' } as Donation],
    orders: [
      order({}),
      order({ id: 'ORD-2', status: 'Cancelled' }),
      order({ id: 'ORD-3', donationId: 'DON-2' }),
      order({ id: 'ORD-4', courierId: 'someone-else' }),
    ],
    courierPayouts: [payout(2000, 'paid'), payout(3000, 'requested'), payout(1000, 'rejected'), payout(500, 'paid', 'someone-else')],
  }

  it('only counts delivered, non-cancelled jobs for this courier', () => {
    expect(courierBalance(db, 'u-courier').earned).toBe(9000)
  })

  it('subtracts paid and pending payouts but not rejected ones', () => {
    expect(courierBalance(db, 'u-courier')).toEqual({ earned: 9000, paid: 2000, requested: 3000, available: 4000 })
  })
})
