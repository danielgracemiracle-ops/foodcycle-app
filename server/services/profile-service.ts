import type { Db, DeliveryAddress, EmergencyType, Restaurant, SocialInstitution, User, UserPreferences } from '@/types'
import { cleanDeliveryAddress, validateDeliveryAddress } from '@/lib/delivery'
import { computeDonationUrgency, EMERGENCY_LABEL, hasEmergency } from '@/lib/urgency'
import { commit } from './mock-db'
import { delay, notify, requireUser, ServiceError } from './utils'

const PHONE_RE = /^[+\d][\d\s-]{6,}$/
const EMERGENCY_TYPES: EmergencyType[] = ['none', 'bencana', 'musibah', 'lonjakan']

const RESTAURANT_EDITABLE_FIELDS = [
  'name', 'description', 'address', 'city', 'latitude', 'longitude',
  'openTime', 'closeTime', 'phone', 'email', 'defaultPickupMinutes', 'logoColor',
] as const

const INSTITUTION_EDITABLE_FIELDS = [
  'name', 'description', 'address', 'city', 'phone', 'email', 'mealsNeeded',
  'acceptingDonations', 'emergencyType', 'emergencyNote', 'openTime', 'closeTime', 'preferredCategories',
  'maxDailyCapacity', 'preferredPickupTime',
] as const

function assertAllowedPatchFields(patch: unknown, allowedFields: readonly string[]): void {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new ServiceError('Invalid profile update.')
  }
  if (Object.keys(patch).some((field) => !allowedFields.includes(field))) {
    throw new ServiceError('This profile field cannot be changed.')
  }
}

export async function updateProfile(input: Pick<User, 'name' | 'phone' | 'location' | 'avatarUrl'>) {
  await delay(500)
  const user = requireUser()
  if (input.name.trim().length < 2) throw new ServiceError('Name must be at least 2 characters.')
  if (input.phone && !PHONE_RE.test(input.phone)) throw new ServiceError('Please enter a valid phone number.')
  commit((d) => {
    const u = d.users.find((x) => x.id === user.id)!
    u.name = input.name.trim()
    u.phone = input.phone?.trim()
    u.location = input.location?.trim()
    u.avatarUrl = input.avatarUrl
  })
}

function ensurePreferences(d: Db, userId: string): UserPreferences {
  let prefs = d.preferences.find((p) => p.userId === userId)
  if (!prefs) {
    prefs = {
      userId,
      favoriteCategories: [],
      priceRange: [5000, 50000],
      maxDistance: 5,
      preferredPickupTime: 'any',
      notifications: {},
      privacy: { showProfile: true, shareImpact: true, twoFactor: false },
    }
    d.preferences.push(prefs)
  }
  return prefs
}

export async function updatePreferences(patch: Partial<Omit<UserPreferences, 'userId' | 'homeAddress'>>) {
  await delay(350)
  const user = requireUser()
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) throw new ServiceError('Invalid preferences update.')
  if ('userId' in patch || 'homeAddress' in patch) throw new ServiceError('This preference cannot be changed here.')
  if (patch.priceRange && patch.priceRange[0] > patch.priceRange[1]) throw new ServiceError('Minimum price must be below maximum price.')
  commit((d) => {
    Object.assign(ensurePreferences(d, user.id), patch)
  })
}

export async function saveHomeAddress(input: DeliveryAddress) {
  await delay(350)
  const user = requireUser('customer')
  const invalid = validateDeliveryAddress(input)
  if (invalid) throw new ServiceError(invalid)
  const address = cleanDeliveryAddress(input)
  commit((d) => {
    ensurePreferences(d, user.id).homeAddress = address
  })
}

export async function clearHomeAddress() {
  await delay(250)
  const user = requireUser('customer')
  commit((d) => {
    const prefs = d.preferences.find((p) => p.userId === user.id)
    if (prefs) delete prefs.homeAddress
  })
}

export async function updateRestaurant(patch: Partial<Omit<Restaurant, 'id' | 'ownerId' | 'verification' | 'rating' | 'reviewCount' | 'distanceKm' | 'legal' | 'createdAt'>>) {
  await delay(500)
  const user = requireUser('restaurant')
  assertAllowedPatchFields(patch, RESTAURANT_EDITABLE_FIELDS)
  if (patch.name !== undefined && patch.name.trim().length < 2) throw new ServiceError('Restaurant name is required.')
  if (patch.openTime && patch.closeTime && patch.openTime >= patch.closeTime) throw new ServiceError('Closing time must be after opening time.')
  if (patch.latitude !== undefined && (!Number.isFinite(patch.latitude) || patch.latitude < -90 || patch.latitude > 90)) throw new ServiceError('Restaurant latitude is invalid.')
  if (patch.longitude !== undefined && (!Number.isFinite(patch.longitude) || patch.longitude < -180 || patch.longitude > 180)) throw new ServiceError('Restaurant longitude is invalid.')
  if ((patch.latitude === undefined) !== (patch.longitude === undefined)) throw new ServiceError('Both restaurant coordinates are required.')
  commit((d) => {
    const r = d.restaurants.find((x) => x.id === user.restaurantId)
    if (!r) throw new ServiceError('Restaurant not found.')
    Object.assign(r, patch)
  })
}

export async function updateInstitution(patch: Partial<Omit<SocialInstitution, 'id' | 'ownerId' | 'verification' | 'legal' | 'createdAt'>>) {
  await delay(500)
  const user = requireUser('institution')
  assertAllowedPatchFields(patch, INSTITUTION_EDITABLE_FIELDS)
  if (patch.name !== undefined && patch.name.trim().length < 2) throw new ServiceError('Institution name is required.')
  if (patch.maxDailyCapacity !== undefined && patch.maxDailyCapacity < 1) throw new ServiceError('Capacity must be at least 1 meal.')
  if (patch.mealsNeeded !== undefined && (!Number.isInteger(patch.mealsNeeded) || patch.mealsNeeded < 1)) throw new ServiceError('Meals needed must be a positive whole number.')
  if (patch.emergencyType !== undefined && !EMERGENCY_TYPES.includes(patch.emergencyType)) throw new ServiceError('Choose a valid emergency type.')
  if (patch.emergencyNote !== undefined && (typeof patch.emergencyNote !== 'string' || patch.emergencyNote.length > 200)) throw new ServiceError('Emergency note must be 200 characters or fewer.')
  commit((d) => {
    const i = d.institutions.find((x) => x.id === user.institutionId)
    if (!i) throw new ServiceError('Institution not found.')
    const previousEmergency = i.emergencyType ?? 'none'
    Object.assign(i, patch)
    if (i.emergencyType === 'none') i.emergencyNote = undefined
    else if (i.emergencyNote) i.emergencyNote = i.emergencyNote.trim()
    i.donationUrgency = computeDonationUrgency(i)

    const emergency = i.emergencyType ?? 'none'
    if (hasEmergency(i) && emergency !== previousEmergency && i.acceptingDonations !== false) {
      const detail = i.emergencyNote ? ` ${i.emergencyNote}` : ''
      const message = `${i.name} (${i.city}) membutuhkan ${i.mealsNeeded} porsi makanan.${detail} Kirim makanan ke sana sekarang.`
      for (const customer of d.users.filter((u) => u.role === 'customer' && u.status !== 'suspended')) {
        notify(d, customer.id, 'donation', `${EMERGENCY_LABEL[emergency]}: ${i.name} butuh bantuan`, message, '/explore')
      }
    }
  })
}
