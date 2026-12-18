'use client'

import { HandHeart, Leaf, MapPin, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import type { DonationUrgency, EmergencyType, SocialInstitution, User } from '@/types'
import { computeDonationUrgency, EMERGENCY_LABEL, HIGH_PORTION_THRESHOLD, MEDIUM_PORTION_THRESHOLD } from '@/lib/urgency'

const URGENCY_LABEL: Record<DonationUrgency, string> = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah' }
import { useAction, useCurrentUser, useDb, useHydrated, useMyInstitution } from '@/hooks/use-db'
import { formatDate } from '@/lib/format'
import { userImpact } from '@/lib/selectors'
import { updateInstitution, updateProfile, updateRestaurant } from '@/lib/services/profile-service'
import { EntityAvatar } from '@/components/shared/entity-avatar'
import { FormField } from '@/components/shared/form-field'
import { PageHeader, Panel, StatCard } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { GoogleAddressSearch } from '@/components/shared/google-address-search'

const PHONE_RE = /^\+?[0-9\s-]{8,16}$/
const DEFAULT_RESTAURANT_PIN = { lat: -6.2088, lng: 106.8456 }
const GoogleCoordinateMap = dynamic(() => import('@/components/shared/google-coordinate-map'), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse bg-muted sm:h-72" />,
})

function ProfileForm({ user }: { user: User }) {
  const [name, setName] = useState(user.name)
  const [phone, setPhone] = useState(user.phone ?? '')
  const [location, setLocation] = useState(user.location ?? '')
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({})
  const [save, saving] = useAction(updateProfile, { success: 'Profile updated' })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (name.trim().length < 2) next.name = 'Name must be at least 2 characters.'
    if (phone && !PHONE_RE.test(phone)) next.phone = 'Enter a valid phone number.'
    setErrors(next)
    if (Object.keys(next).length) return
    save({ name: name.trim(), phone, location, avatarUrl: user.avatarUrl })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label="Full name" error={errors.name}>
          {(field) => <Input {...field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
        </FormField>
        <FormField label="Email" hint="Contact support to change your email.">
          {(field) => <Input {...field} value={user.email} disabled />}
        </FormField>
        <FormField label="Phone" error={errors.phone}>
          {(field) => <Input {...field} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+62 812 3456 7890" autoComplete="tel" inputMode="tel" />}
        </FormField>
        <FormField className="md:col-span-2" label={user.role === 'customer' ? 'Home address' : 'Location'} hint="Search with Google Maps or enter the address manually.">
          {(field) => (
            <GoogleAddressSearch
              inputId={field.id}
              hideInternalLabel
              inputAriaDescribedBy={field['aria-describedby']}
              inputAriaInvalid={field['aria-invalid']}
              value={location}
              onValueChange={setLocation}
              onSelect={({ address }) => setLocation(address)}
              placeholder="Search your address or area"
            />
          )}
        </FormField>
      </div>
      <Button type="submit" disabled={saving} className="self-start">
        {saving ? 'Saving…' : 'Save changes'}
      </Button>
    </form>
  )
}

function RestaurantLocationForm({ latitude, longitude }: { latitude?: number; longitude?: number }) {
  const [lat, setLat] = useState(latitude === undefined ? '' : String(latitude))
  const [lng, setLng] = useState(longitude === undefined ? '' : String(longitude))
  const [message, setMessage] = useState('')
  const [save, saving] = useAction(updateRestaurant, { success: 'Restaurant location saved' })
  const latitudeValue = Number(lat)
  const longitudeValue = Number(lng)
  const hasValidCoordinates = Boolean(
    lat.trim() && lng.trim() && Number.isFinite(latitudeValue) && Number.isFinite(longitudeValue)
    && Math.abs(latitudeValue) <= 90 && Math.abs(longitudeValue) <= 180,
  )
  const mapPosition = hasValidCoordinates ? { lat: latitudeValue, lng: longitudeValue } : DEFAULT_RESTAURANT_PIN
  const updateCoordinates = (nextLat: number, nextLng: number, nextMessage: string) => {
    setLat(String(nextLat))
    setLng(String(nextLng))
    setMessage(nextMessage)
  }
  const capture = () => {
    if (!navigator.geolocation) return setMessage('Location is not available in this browser.')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => updateCoordinates(coords.latitude, coords.longitude, 'Restaurant coordinates captured. Save to publish them.'),
      () => setMessage('Location permission was denied or unavailable.'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!hasValidCoordinates) {
      setMessage('Choose a valid restaurant location on the map or enter its coordinates.')
      return
    }
    setMessage('')
    save({ latitude: latitudeValue, longitude: longitudeValue })
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-muted-foreground">Search the restaurant address or pin its exact location so customers can find it nearby.</p>
      <div className="flex flex-col gap-2">
        <label htmlFor="restaurant-address-search" className="text-sm font-medium">Search restaurant address</label>
        <GoogleAddressSearch
          inputId="restaurant-address-search"
          hideInternalLabel
          placeholder="Search restaurant address or area"
          onSelect={(place) => updateCoordinates(place.lat, place.lng, 'Location set from Google Maps. Save to publish it.')}
        />
      </div>
      <div className="relative isolate overflow-hidden rounded-2xl border">
        <GoogleCoordinateMap
          lat={mapPosition.lat}
          lng={mapPosition.lng}
          markerTitle="Restaurant location"
          onPick={(nextLat, nextLng) => updateCoordinates(nextLat, nextLng, 'Restaurant pin updated. Save to publish it.')}
        />
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">Tap the map or drag the pin, then save the coordinates.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Latitude">{(field) => <Input {...field} type="number" step="any" value={lat} onChange={(event) => setLat(event.target.value)} />}</FormField>
        <FormField label="Longitude">{(field) => <Input {...field} type="number" step="any" value={lng} onChange={(event) => setLng(event.target.value)} />}</FormField>
      </div>
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={capture}><MapPin data-icon="inline-start" />Use this device location</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save restaurant location'}</Button>
      </div>
    </form>
  )
}

function InstitutionNeedsForm({ institution }: { institution: SocialInstitution }) {
  const [mealsNeeded, setMealsNeeded] = useState(String(institution.mealsNeeded))
  const [emergencyType, setEmergencyType] = useState<EmergencyType>(institution.emergencyType ?? 'none')
  const [emergencyNote, setEmergencyNote] = useState(institution.emergencyNote ?? '')
  const [error, setError] = useState('')
  const [save, saving] = useAction(updateInstitution, { success: 'Institution donation needs updated' })
  const count = Number(mealsNeeded)
  const previewUrgency = computeDonationUrgency({ mealsNeeded: Number.isFinite(count) ? count : 0, emergencyType })
  const urgencyReason = emergencyType !== 'none'
    ? `Ada keadaan darurat (${EMERGENCY_LABEL[emergencyType].toLowerCase()})`
    : count >= HIGH_PORTION_THRESHOLD
      ? `Butuh ${HIGH_PORTION_THRESHOLD}+ porsi`
      : count >= MEDIUM_PORTION_THRESHOLD
        ? `Butuh ${MEDIUM_PORTION_THRESHOLD}–${HIGH_PORTION_THRESHOLD - 1} porsi`
        : `Butuh kurang dari ${MEDIUM_PORTION_THRESHOLD} porsi`

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!Number.isInteger(count) || count < 1) {
      setError('Enter a whole number greater than zero.')
      return
    }
    setError('')
    save({ mealsNeeded: count, emergencyType, emergencyNote: emergencyType === 'none' ? '' : emergencyNote.trim().slice(0, 200) })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <p className="text-sm leading-relaxed text-muted-foreground">Urgensi dihitung otomatis dari jumlah porsi yang dibutuhkan dan keadaan darurat seperti bencana atau musibah.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Porsi dibutuhkan per hari" error={error} hint={`${HIGH_PORTION_THRESHOLD}+ porsi = Tinggi, ${MEDIUM_PORTION_THRESHOLD}+ = Sedang.`}>
          {(field) => <Input {...field} type="number" min={1} step={1} value={mealsNeeded} onChange={(event) => setMealsNeeded(event.target.value)} inputMode="numeric" />}
        </FormField>
        <FormField label="Keadaan darurat" hint="Keadaan darurat langsung membuat urgensi Tinggi.">
          {(field) => (
            <select {...field} value={emergencyType} onChange={(event) => setEmergencyType(event.target.value as EmergencyType)} className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              {(Object.keys(EMERGENCY_LABEL) as EmergencyType[]).map((type) => (
                <option key={type} value={type}>{EMERGENCY_LABEL[type]}</option>
              ))}
            </select>
          )}
        </FormField>
        {emergencyType !== 'none' && (
          <FormField className="sm:col-span-2" label="Keterangan darurat" hint="Contoh: Banjir, dapur terendam. Ditampilkan ke donatur.">
            {(field) => <Input {...field} maxLength={200} value={emergencyNote} onChange={(event) => setEmergencyNote(event.target.value)} placeholder="Ceritakan singkat apa yang terjadi" />}
          </FormField>
        )}
      </div>
      <p role="status" className="text-sm">
        Urgensi: <span className="font-semibold">{URGENCY_LABEL[previewUrgency]}</span>
        <span className="text-muted-foreground">{' · '}{urgencyReason}</span>
      </p>
      <Button type="submit" disabled={saving} className="self-start">{saving ? 'Saving…' : 'Save donation needs'}</Button>
    </form>
  )
}

export function ProfileView() {
  const db = useDb()
  const user = useCurrentUser()
  const institution = useMyInstitution()
  const hydrated = useHydrated()
  if (!hydrated || !user) return <div className="h-80 animate-pulse rounded-3xl bg-muted" />

  const impact = userImpact(db, user.id)
  const orders = db.orders.filter((o) => o.customerId === user.id).length
  const restaurant = user.role === 'restaurant' ? db.restaurants.find((item) => item.id === user.restaurantId) : undefined

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Profile" description="Manage your personal information." />

      <section className="flex items-center gap-4 rounded-2xl border bg-card p-5">
        <EntityAvatar name={user.name} src={user.avatarUrl} size="xl" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate font-heading text-xl font-bold">{user.name}</p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          <p className="text-xs capitalize text-muted-foreground">
            {user.role} · Member since {formatDate(user.createdAt)}
          </p>
        </div>
      </section>

      {user.role === 'customer' && (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Orders" value={orders} icon={ShoppingBag} />
          <StatCard label="Pax rescued" value={impact.meals} icon={Leaf} />
          <StatCard label="Donations" value={impact.donations} icon={HandHeart} />
        </div>
      )}

      <Panel title="Personal information">
        <ProfileForm key={user.id} user={user} />
      </Panel>
      {user.role === 'restaurant' && restaurant && (
        <Panel title="Restaurant location" description="Coordinates power the customer nearby search and distance sorting.">
          <RestaurantLocationForm key={`${restaurant.latitude ?? ''}-${restaurant.longitude ?? ''}`} latitude={restaurant.latitude} longitude={restaurant.longitude} />
        </Panel>
      )}
      {user.role === 'institution' && institution && (
        <Panel title="Donation needs" description="Urgency and daily meal requirements help prioritize community support.">
          <InstitutionNeedsForm key={`${institution.id}-${institution.mealsNeeded}-${institution.emergencyType ?? 'none'}-${institution.emergencyNote ?? ''}`} institution={institution} />
        </Panel>
      )}
    </div>
  )
}
