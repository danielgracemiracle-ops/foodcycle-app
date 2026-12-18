'use client'

import { Crosshair, Loader2 } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import type { DeliveryAddress } from '@/types'
import { ADDRESS_LIMITS } from '@/lib/delivery'
import { useGoogleMapsLoader } from '@/components/shared/google-maps-loader'
import { GoogleAddressSearch } from '@/components/shared/google-address-search'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const GoogleCoordinateMap = dynamic(() => import('@/components/shared/google-coordinate-map'), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse bg-muted sm:h-72" />,
})

/** Central Jakarta, used until the customer searches or shares their location. */
export const DEFAULT_PIN = { lat: -6.2088, lng: 106.8456 }

export function DeliveryAddressForm({
  value,
  onChange,
}: {
  value: DeliveryAddress
  onChange: (next: DeliveryAddress) => void
}) {
  const { isLoaded } = useGoogleMapsLoader()
  const [locating, setLocating] = useState(false)
  const [notice, setNotice] = useState<string>()
  // Reverse-geocoded text only replaces the address while the customer hasn't typed their own.
  const addressTouched = useRef(Boolean(value.address))
  const latest = useRef(value)
  latest.current = value

  const set = (patch: Partial<DeliveryAddress>) => onChange({ ...latest.current, ...patch })

  const movePin = async (lat: number, lng: number, label?: string) => {
    set({ lat, lng, ...(label && !addressTouched.current ? { address: label } : {}) })
    if (label || addressTouched.current || !isLoaded) return
    try {
      const { results } = await new google.maps.Geocoder().geocode({
        location: { lat, lng },
        language: 'id',
        region: 'ID',
      })
      const address = results[0]?.formatted_address
      if (address && !addressTouched.current) set({ address: address.slice(0, ADDRESS_LIMITS.address) })
    } catch {
      // The pin is what matters for the courier; a missing street label is fine.
    }
  }

  const locate = () => {
    if (!navigator.geolocation) return setNotice('Your browser cannot share location. Tap the map instead.')
    setLocating(true)
    setNotice(undefined)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        void movePin(pos.coords.latitude, pos.coords.longitude)
      },
      () => {
        setLocating(false)
        setNotice('Location permission was denied. Search or tap the map instead.')
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <GoogleAddressSearch
            inputId="address-search"
            onSelect={(place) => void movePin(place.lat, place.lng, addressTouched.current ? undefined : place.address.slice(0, ADDRESS_LIMITS.address))}
          />
        </div>
        <Button type="button" variant="outline" onClick={locate} disabled={locating} className="sm:mt-0.5">
          {locating ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Crosshair data-icon="inline-start" />}
          My location
        </Button>
      </div>

      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}

      <div className="relative isolate overflow-hidden rounded-2xl border">
        <GoogleCoordinateMap lat={value.lat} lng={value.lng} onPick={(lat, lng) => void movePin(lat, lng)} markerTitle="Delivery location" />
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        Tap the map or drag the pin to the exact drop-off point.{' '}
        <span className="font-mono tabular-nums">{value.lat.toFixed(5)}, {value.lng.toFixed(5)}</span>
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="addr-recipient" className="text-sm font-medium">Recipient name</label>
          <Input id="addr-recipient" autoComplete="name" maxLength={ADDRESS_LIMITS.recipient} value={value.recipient} onChange={(e) => set({ recipient: e.target.value })} />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="addr-phone" className="text-sm font-medium">Phone number</label>
          <Input id="addr-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={ADDRESS_LIMITS.phone} placeholder="0812 3456 7890" value={value.phone} onChange={(e) => set({ phone: e.target.value })} />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="addr-full" className="text-sm font-medium">Full address</label>
        <Textarea
          id="addr-full"
          rows={3}
          autoComplete="street-address"
          maxLength={ADDRESS_LIMITS.address}
          placeholder="Street, number, RT/RW, district"
          value={value.address}
          onChange={(e) => {
            addressTouched.current = true
            set({ address: e.target.value })
          }}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="addr-note" className="text-sm font-medium">Note for the courier (optional)</label>
        <Input id="addr-note" maxLength={ADDRESS_LIMITS.note} placeholder="Green gate, next to the mosque" value={value.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
      </div>
    </div>
  )
}
