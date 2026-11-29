'use client'

import { Crosshair, Loader2, MapPin, Search } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import type { DeliveryAddress } from '@/types'
import { ADDRESS_LIMITS } from '@/lib/delivery'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const AddressMap = dynamic(() => import('./address-map'), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse bg-muted sm:h-72" />,
})

/** Central Jakarta, used until the customer searches or shares their location. */
export const DEFAULT_PIN = { lat: -6.2088, lng: 106.8456 }

const NOMINATIM = 'https://nominatim.openstreetmap.org'

interface SearchHit {
  place_id: number
  display_name: string
  lat: string
  lon: string
}

export function DeliveryAddressForm({
  value,
  onChange,
}: {
  value: DeliveryAddress
  onChange: (next: DeliveryAddress) => void
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const [locating, setLocating] = useState(false)
  const [notice, setNotice] = useState<string>()
  // Reverse-geocoded text only replaces the address while the customer hasn't typed their own.
  const addressTouched = useRef(Boolean(value.address))
  const latest = useRef(value)
  latest.current = value

  const set = (patch: Partial<DeliveryAddress>) => onChange({ ...latest.current, ...patch })

  const movePin = async (lat: number, lng: number, label?: string) => {
    set({ lat, lng, ...(label && !addressTouched.current ? { address: label } : {}) })
    if (label || addressTouched.current) return
    try {
      const res = await fetch(`${NOMINATIM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=id`)
      const data = (await res.json()) as { display_name?: string }
      if (data.display_name && !addressTouched.current) set({ address: data.display_name.slice(0, ADDRESS_LIMITS.address) })
    } catch {
      // The pin is what matters for the courier; a missing street label is fine.
    }
  }

  const search = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (q.length < 3) return
    setSearching(true)
    setNotice(undefined)
    try {
      const res = await fetch(`${NOMINATIM}/search?format=jsonv2&countrycodes=id&limit=5&accept-language=id&q=${encodeURIComponent(q)}`)
      const data = (await res.json()) as SearchHit[]
      setHits(data)
      if (data.length === 0) setNotice('No places found. Try a street or area name, or tap the map.')
    } catch {
      setNotice('Search is unavailable right now. Tap the map to place the pin.')
    } finally {
      setSearching(false)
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
      <form onSubmit={search} role="search" className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="address-search" className="sr-only">Search for a place</label>
        <Input
          id="address-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search street, building, or area"
          className="flex-1"
        />
        <div className="flex gap-2">
          <Button type="submit" variant="secondary" disabled={searching} className="flex-1 sm:flex-none">
            {searching ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Search data-icon="inline-start" />}
            Find
          </Button>
          <Button type="button" variant="outline" onClick={locate} disabled={locating} className="flex-1 sm:flex-none">
            {locating ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Crosshair data-icon="inline-start" />}
            My location
          </Button>
        </div>
      </form>

      {hits.length > 0 && (
        <ul className="flex flex-col overflow-hidden rounded-xl border" aria-label="Search results">
          {hits.map((h) => (
            <li key={h.place_id} className="border-b last:border-b-0">
              <button
                type="button"
                className="flex w-full items-start gap-2 p-3 text-left text-sm hover:bg-muted"
                onClick={() => {
                  setHits([])
                  setQuery('')
                  void movePin(Number(h.lat), Number(h.lon), addressTouched.current ? undefined : h.display_name.slice(0, ADDRESS_LIMITS.address))
                }}
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="line-clamp-2">{h.display_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}

      <div className="relative isolate overflow-hidden rounded-2xl border">
        <AddressMap lat={value.lat} lng={value.lng} onPick={(lat, lng) => void movePin(lat, lng)} />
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
