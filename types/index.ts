// Domain types. Each interface maps 1:1 to a future Supabase table (see comments).

export type Role = 'customer' | 'restaurant' | 'institution' | 'courier' | 'admin'
export type AccountStatus = 'active' | 'suspended'
export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'suspended'
export type DonationUrgency = 'low' | 'medium' | 'high'
export type EmergencyType = 'none' | 'bencana' | 'musibah' | 'lonjakan'

export const FOOD_CATEGORIES = [
  'Rice & Rice Dishes', 'Meat & Poultry', 'Seafood', 'Noodles & Pasta', 'Vegetables & Salad',
  'Bread & Bakery', 'Cakes & Desserts', 'Snacks & Appetizers', 'Fruits', 'Beverages',
  'Soups & Stews', 'Egg-Based Food',
  // Legacy values remain readable for existing listings and filters.
  'Rice', 'Noodles', 'Bakery', 'Snacks', 'Drinks', 'Other',
] as const
export type FoodCategory = (typeof FOOD_CATEGORIES)[number]

export type FoodGrade = 'A' | 'B' | 'C' | 'D' | 'E' | 'Expired'
export type FoodStorageMethod = 'chilled' | 'frozen' | 'hot-held' | 'ambient'

/** table: users */
export interface User {
  id: string
  name: string
  email: string
  role: Role
  phone?: string
  location?: string
  avatarUrl?: string
  status: AccountStatus
  createdAt: string
  restaurantId?: string
  institutionId?: string
}

/** table: restaurants */
export interface Restaurant {
  id: string
  ownerId: string
  name: string
  description: string
  address: string
  city: string
  distanceKm: number
  latitude?: number
  longitude?: number
  openTime: string
  closeTime: string
  phone: string
  email: string
  rating: number
  reviewCount: number
  verification: VerificationStatus
  defaultPickupMinutes: number
  logoColor: string
  legal?: RestaurantLegal
  createdAt: string
}

/** Payout account used for settlements. Account numbers are stored masked in the UI. */
export interface BankAccount {
  bankName: string
  accountNumber: string
  accountHolder: string
}

/** table: restaurant_documents */
/** A scanned legal file in private Blob storage. Served only via /api/legal-docs. */
export interface LegalDocument {
  kind: import('@/lib/legal-docs').DocKind
  pathname: string
  name: string
  contentType: string
  size: number
  uploadedAt: string
}

export interface RestaurantLegal {
  ownerNik: string
  nib: string
  npwp: string
  foodPermit: string
  halalCertificate?: string
  documents?: LegalDocument[]
  bank: BankAccount
  agreedRules: boolean
  submittedAt: string
}

/** table: institution_documents */
export interface InstitutionLegal {
  deedNumber: string
  skKemenkumham: string
  npwp: string
  domicileLetter: string
  picName: string
  picNik: string
  beneficiaries: number
  documents?: LegalDocument[]
  bank: BankAccount
  agreedRules: boolean
  submittedAt: string
}

/** table: social_institutions */
export interface SocialInstitution {
  id: string
  ownerId?: string
  name: string
  description: string
  address: string
  city: string
  phone: string
  email: string
  verification: VerificationStatus
  mealsNeeded: number
  donationUrgency: DonationUrgency
  emergencyType?: EmergencyType
  emergencyNote?: string
  acceptingDonations: boolean
  openTime: string
  closeTime: string
  preferredCategories: FoodCategory[]
  maxDailyCapacity: number
  preferredPickupTime: string
  legal?: InstitutionLegal
  createdAt: string
}

/** table: food_quality */
export interface QualityAssessment {
  freshness: number
  packaging: number
  restaurantRating: number
  customerFeedback: number
  score: number
}

export type FoodStatus = 'active' | 'paused' | 'disabled'

/** table: foods */
export interface Food {
  id: string
  restaurantId: string
  name: string
  category: FoodCategory
  /** Additional classification tags; older records fall back to `category`. */
  foodCategories?: FoodCategory[]
  preparedAt?: string
  storageMethod?: FoodStorageMethod
  storageTempC?: number
  safeHandlingConfirmed?: boolean
  /** Recomputed by the server whenever app state is read. */
  gradeSnapshot?: { grade: FoodGrade; percentUsed: number; elapsedHours: number; referenceHours: number; computedAt: string }
  description: string
  image: string
  originalPrice: number
  price: number
  quantity: number
  pickupStart: string
  pickupEnd: string
  ingredients: string[]
  /** Main-ingredient tags (nasi, ayam, ...) used for filtering. Optional for legacy listings. */
  mainIngredients?: import('@/lib/food-tags').MainIngredient[]
  allergens: string[]
  donationAvailable: boolean
  rating: number
  ratingCount: number
  soldCount: number
  weightKg: number
  quality: QualityAssessment
  status: FoodStatus
  createdAt: string
}

export type OrderStatus =
  | 'Pending'
  | 'Payment Confirmed'
  | 'Restaurant Confirmed'
  | 'Preparing'
  | 'Ready for Pickup'
  | 'Picked Up'
  | 'Completed'
  | 'Cancelled'

export type OrderType = 'self' | 'donation'

/** Where a courier drops off a personal order; lat/lng come from the map pin. */
export interface DeliveryAddress {
  recipient: string
  phone: string
  address: string
  note?: string
  lat: number
  lng: number
}

export interface StatusEvent<S extends string> {
  status: S
  at: string
}

/** table: order_items */
export interface OrderItem {
  id: string
  foodId: string
  name: string
  image: string
  price: number
  originalPrice: number
  quantity: number
  grade: FoodGrade
  category: FoodCategory
  weightKg: number
}

/** table: orders */
export interface Order {
  id: string
  customerId: string
  restaurantId: string
  items: OrderItem[]
  type: OrderType
  status: OrderStatus
  history: StatusEvent<OrderStatus>[]
  subtotal: number
  discount: number
  total: number
  pickupStart: string
  pickupEnd: string
  paymentId: string
  donationId?: string
  /** Courier who claimed this donation delivery. */
  courierId?: string
  /** Delivery fee paid by the buyer on top of the food total (donations and delivered personal orders). */
  deliveryFee?: number
  /** Set when a personal order is delivered by courier instead of picked up. */
  deliveryAddress?: DeliveryAddress
  /** 4-digit code only the receiving institution sees; the courier enters it to finish the delivery. */
  handoverCode?: string
  reviewed: boolean
  createdAt: string
}

export type PaymentMethod = 'E-Wallet' | 'Bank Transfer' | 'Virtual Account'

/** table: payments */
export interface Payment {
  id: string
  orderIds: string[]
  userId: string
  amount: number
  /** Legacy seed rows use PaymentMethod; Duitku payments store the channel name, e.g. "BCA VA". */
  method: PaymentMethod | string
  status: 'success' | 'failed'
  /** Duitku merchantOrderId and gateway reference, for reconciliation. */
  gatewayOrderId?: string
  gatewayReference?: string
  createdAt: string
}

/** table: refunds — Duitku has no refund API, so an admin settles these from the Duitku dashboard. */
export interface Refund {
  id: string
  orderId: string
  paymentId: string
  userId: string
  amount: number
  reason: string
  /** requested: customer asked, awaiting admin review · pending: approved, money to send · completed: sent · rejected: declined */
  status: 'requested' | 'pending' | 'completed' | 'rejected'
  createdAt: string
  completedAt?: string
  note?: string
  /** Customer's photo evidence, stored in private Blob storage. */
  photos?: RefundPhoto[]
}

export interface RefundPhoto {
  pathname: string
  contentType: string
  size: number
  uploadedAt: string
}

export type DonationStatus =
  | 'Purchased'
  | 'Accepted'
  | 'Restaurant Confirmed'
  | 'Preparing'
  | 'Picked Up'
  | 'Delivered'
  | 'Received'
  | 'Rejected'

/** table: donations */
export interface Donation {
  id: string
  orderId: string
  donorId: string
  restaurantId: string
  institutionId: string
  foodSummary: string
  quantity: number
  value: number
  urgencyAtDonation?: DonationUrgency
  needAtDonation?: number
  message?: string
  status: DonationStatus
  history: StatusEvent<DonationStatus>[]
  createdAt: string
}

/** table: reviews */
export interface Review {
  id: string
  orderId?: string
  foodId: string
  restaurantId: string
  userId: string
  userName: string
  foodQuality: number
  packaging: number
  experience: number
  comment: string
  createdAt: string
}

export type NotificationType = 'order' | 'donation' | 'system' | 'promo' | 'review' | 'stock' | 'impact'

/** table: notifications */
export interface NotificationEmailContent {
  subject?: string
  heading?: string
  details?: Array<{ label: string; value: string }>
  links?: Array<{ label: string; href: string }>
  maps?: Array<{ label: string; query: string }>
}

export interface Notification {
  id: string
  userId: string
  type: NotificationType
  title: string
  message: string
  href?: string
  emailContent?: NotificationEmailContent
  read: boolean
  createdAt: string
  delivery?: { email: 'pending' | 'sent' | 'skipped' | 'failed' | 'processing'; whatsapp: 'pending' | 'sent' | 'skipped' | 'failed' | 'processing'; checkedAt?: string }
}

/** table: favorites */
export interface Favorite {
  id: string
  userId: string
  targetType: 'food' | 'restaurant'
  targetId: string
  createdAt: string
}

/** table: impact_records */
export interface ImpactRecord {
  id: string
  userId: string
  orderId?: string
  meals: number
  wasteKg: number
  donationValue: number
  isDonation: boolean
  createdAt: string
}

export const COMPLAINT_CATEGORIES = [
  'Food quality issue',
  'Order problem',
  'Restaurant problem',
  'Donation problem',
  'Technical problem',
] as const
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number]
export type ComplaintStatus = 'Open' | 'In Progress' | 'Resolved'

/** table: complaints */
export interface Complaint {
  id: string
  userId: string
  userName: string
  category: ComplaintCategory
  subject: string
  description: string
  status: ComplaintStatus
  responses: { author: string; message: string; at: string }[]
  createdAt: string
}

export type PickupPreference = 'any' | 'afternoon' | 'evening' | 'night'

/** table: user_preferences */
export interface UserPreferences {
  userId: string
  favoriteCategories: FoodCategory[]
  priceRange: [number, number]
  maxDistance: number
  preferredPickupTime: PickupPreference
  notifications: Record<string, boolean>
  privacy: { showProfile: boolean; shareImpact: boolean; twoFactor: boolean }
  /** Saved from the home page; pre-fills courier delivery at checkout. */
  homeAddress?: DeliveryAddress
}

export interface CartItem {
  foodId: string
  quantity: number
  donate: boolean
}

export interface CheckoutDraft {
  type: OrderType
  institutionId?: string
  message?: string
  /** Personal orders only: present when the customer wants courier delivery instead of pickup. */
  deliveryAddress?: DeliveryAddress
  /** Idempotency key of the server-side 10-minute stock hold. */
  holdKey?: string
  holdExpiresAt?: string
}

export interface SystemSettings {
  platformFeePercent: number
  maintenanceMode: boolean
  autoApproveInstitutions: boolean
  minDiscountPercent: number
  supportEmail: string
}

export interface Session {
  userId: string
  createdAt: string
  device: string
}

export type VehicleType = 'motorcycle' | 'car'

export interface CourierProfile {
  userId: string
  nik: string
  simNumber: string
  vehicleType: VehicleType
  vehiclePlate: string
  documents: LegalDocument[]
  bank: BankAccount
  agreedRules: boolean
  verification: VerificationStatus
  submittedAt: string
}

export interface CourierPayout {
  id: string
  userId: string
  amount: number
  bank: BankAccount
  /** requested: waiting for admin transfer · paid: money sent · rejected: declined, balance returned */
  status: 'requested' | 'paid' | 'rejected'
  createdAt: string
  resolvedAt?: string
  note?: string
}

export interface Db {
  version: number
  couriers: CourierProfile[]
  courierPayouts: CourierPayout[]
  users: User[]
  restaurants: Restaurant[]
  institutions: SocialInstitution[]
  foods: Food[]
  orders: Order[]
  payments: Payment[]
  refunds: Refund[]
  donations: Donation[]
  reviews: Review[]
  notifications: Notification[]
  favorites: Favorite[]
  impactRecords: ImpactRecord[]
  complaints: Complaint[]
  preferences: UserPreferences[]
  carts: Record<string, CartItem[]>
  checkoutDrafts: Record<string, CheckoutDraft | undefined>
  systemSettings: SystemSettings
  session: Session | null
}
