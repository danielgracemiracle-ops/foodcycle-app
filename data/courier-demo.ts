import type { Db, Donation, DonationStatus, Order, OrderStatus } from '@/types'
import { calculateGrade } from '@/lib/quality'
import { isOpenDeliveryJob } from '@/lib/delivery'
import { deliveryFeeFor } from '@/lib/courier-pay'
import { DEMO_COURIER } from './seed'

/** Handover code for the seeded in-transit delivery, shown to Panti Asuhan Harapan. */
export const DEMO_HANDOVER_CODE = '2468'
const MIN_OPEN_JOBS = 2
const JOB_PREFIX = 'ORD-J'

const ORDER_STEPS: OrderStatus[] = ['Pending', 'Payment Confirmed', 'Restaurant Confirmed', 'Preparing', 'Ready for Pickup', 'Picked Up', 'Completed']
const DONATION_STEPS: DonationStatus[] = ['Purchased', 'Accepted', 'Restaurant Confirmed', 'Preparing', 'Picked Up', 'Delivered', 'Received']

type Spec = {
  id: string
  donationId: string
  foodId: string
  qty: number
  institutionId: string
  donorId: string
  orderStatus: OrderStatus
  donationStatus: DonationStatus
  createdAt: number
  courierId?: string
  handoverCode?: string
  message?: string
}

function build(doc: Db, s: Spec, nowMs: number): { order: Order; donation: Donation } | null {
  const food = doc.foods.find((f) => f.id === s.foodId)
  const restaurant = food && doc.restaurants.find((r) => r.id === food.restaurantId)
  if (!food || !restaurant) return null
  const at = (i: number) => new Date(s.createdAt + i * 12 * 60000).toISOString()
  const total = food.price * s.qty
  const subtotal = food.originalPrice * s.qty
  const order: Order = {
    id: s.id,
    customerId: s.donorId,
    restaurantId: restaurant.id,
    items: [
      {
        id: `oi-${s.id}`,
        foodId: food.id,
        name: food.name,
        image: food.image,
        price: food.price,
        originalPrice: food.originalPrice,
        quantity: s.qty,
        grade: calculateGrade(food, nowMs),
        category: food.category,
        weightKg: food.weightKg,
      },
    ],
    type: 'donation',
    status: s.orderStatus,
    history: ORDER_STEPS.slice(0, ORDER_STEPS.indexOf(s.orderStatus) + 1).map((status, i) => ({ status, at: at(i) })),
    subtotal,
    discount: subtotal - total,
    total,
    pickupStart: at(0),
    pickupEnd: new Date(Math.max(s.createdAt + 3 * 36e5, nowMs + 2 * 36e5)).toISOString(),
    paymentId: `pay-${s.id}`,
    donationId: s.donationId,
    courierId: s.courierId,
    deliveryFee: deliveryFeeFor(restaurant),
    handoverCode: s.handoverCode,
    reviewed: false,
    createdAt: at(0),
  }
  const donation: Donation = {
    id: s.donationId,
    orderId: s.id,
    donorId: s.donorId,
    restaurantId: restaurant.id,
    institutionId: s.institutionId,
    foodSummary: food.name,
    quantity: s.qty,
    value: total,
    message: s.message,
    status: s.donationStatus,
    history: DONATION_STEPS.slice(0, DONATION_STEPS.indexOf(s.donationStatus) + 1).map((status, i) => ({ status, at: at(i) })),
    createdAt: at(0),
  }
  return { order, donation }
}

function add(doc: Db, s: Spec, nowMs: number) {
  if (doc.orders.some((o) => o.id === s.id)) return
  const built = build(doc, s, nowMs)
  if (!built) return
  doc.orders.push(built.order)
  doc.donations.push(built.donation)
}

const JOB_TEMPLATES = [
  { foodId: 'f-nasi-goreng', qty: 6, institutionId: 'i-harapan', donorId: 'u-cust', message: 'Untuk makan malam adik-adik.' },
  { foodId: 'f-croissant', qty: 3, institutionId: 'i-pelita', donorId: 'u-c2', message: 'Sarapan besok pagi ya!' },
  { foodId: 'f-gado', qty: 5, institutionId: 'i-kasih', donorId: 'u-c3' },
  { foodId: 'f-chicken-rice', qty: 4, institutionId: 'i-harapan', donorId: 'u-c2' },
]

/**
 * Keeps the demo courier account presentable: an approved profile, past deliveries with earnings, one delivery
 * on the road, and open jobs that refill whenever one is taken so the "Accept" flow can always be shown.
 */
export function ensureCourierDemo(doc: Db, nowMs = Date.now()) {
  doc.couriers ??= []
  doc.courierPayouts ??= []
  const courierId = DEMO_COURIER.id
  const h = (hours: number) => nowMs + hours * 36e5

  if (!doc.couriers.some((c) => c.userId === courierId)) {
    doc.couriers.push({
      userId: courierId,
      nik: '3174051206900003',
      simNumber: '1206-9001-234567',
      vehicleType: 'motorcycle',
      vehiclePlate: 'B 4521 TJK',
      documents: [],
      bank: { bankName: 'BCA', accountNumber: '5271089934', accountHolder: DEMO_COURIER.name },
      agreedRules: true,
      verification: 'approved',
      submittedAt: new Date(h(-24 * 30)).toISOString(),
    })
  }

  const history: Omit<Spec, 'courierId'>[] = [
    { id: 'ORD-D905', donationId: 'DON-D905', foodId: 'f-rendang', qty: 4, institutionId: 'i-harapan', donorId: 'u-cust', orderStatus: 'Picked Up', donationStatus: 'Received', createdAt: h(-26) },
    { id: 'ORD-D904', donationId: 'DON-D904', foodId: 'f-roti-pandan', qty: 6, institutionId: 'i-pelita', donorId: 'u-c2', orderStatus: 'Picked Up', donationStatus: 'Received', createdAt: h(-50) },
    { id: 'ORD-D903', donationId: 'DON-D903', foodId: 'f-mie-ayam', qty: 3, institutionId: 'i-kasih', donorId: 'u-c3', orderStatus: 'Picked Up', donationStatus: 'Received', createdAt: h(-74) },
    { id: 'ORD-D902', donationId: 'DON-D902', foodId: 'f-nasi-uduk', qty: 5, institutionId: 'i-harapan', donorId: 'u-cust', orderStatus: 'Picked Up', donationStatus: 'Received', createdAt: h(-120) },
    { id: 'ORD-D901', donationId: 'DON-D901', foodId: 'f-pisang', qty: 8, institutionId: 'i-pelita', donorId: 'u-c2', orderStatus: 'Picked Up', donationStatus: 'Delivered', createdAt: h(-8) },
  ]
  for (const s of history) add(doc, { ...s, courierId }, nowMs)

  add(
    doc,
    {
      id: 'ORD-D906',
      donationId: 'DON-D906',
      foodId: 'f-chicken-rice',
      qty: 3,
      institutionId: 'i-harapan',
      donorId: 'u-cust',
      orderStatus: 'Picked Up',
      donationStatus: 'Picked Up',
      createdAt: h(-1.2),
      courierId,
      handoverCode: DEMO_HANDOVER_CODE,
      message: 'Selamat makan siang!',
    },
    nowMs,
  )

  if (!doc.courierPayouts.some((p) => p.id === 'PO-D901')) {
    doc.courierPayouts.push({
      id: 'PO-D901',
      userId: courierId,
      amount: 10000,
      bank: { bankName: 'BCA', accountNumber: '5271089934', accountHolder: DEMO_COURIER.name },
      status: 'paid',
      createdAt: new Date(h(-96)).toISOString(),
      resolvedAt: new Date(h(-90)).toISOString(),
      note: 'Transfer BCA',
    })
  }

  let open = doc.orders.filter(isOpenDeliveryJob).length
  let seq = doc.orders.filter((o) => o.id.startsWith(JOB_PREFIX)).length
  while (open < MIN_OPEN_JOBS) {
    seq += 1
    const t = JOB_TEMPLATES[(seq - 1) % JOB_TEMPLATES.length]
    add(
      doc,
      {
        ...t,
        id: `${JOB_PREFIX}${String(seq).padStart(3, '0')}`,
        donationId: `DON-J${String(seq).padStart(3, '0')}`,
        orderStatus: 'Ready for Pickup',
        donationStatus: 'Preparing',
        createdAt: h(-0.6 - (seq % 3) * 0.2),
      },
      nowMs,
    )
    open += 1
  }
  return doc
}
