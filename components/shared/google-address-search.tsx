'use client'

import { useState } from 'react'
import { ExternalLink, Loader2, MapPin, Search } from 'lucide-react'
import { googleMapsSearchLink } from '@/lib/delivery'
import { useGoogleMapsLoader } from './google-maps-loader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export interface GoogleAddressResult {
  placeId: string
  address: string
  lat: number
  lng: number
}

export function GoogleAddressSearch({
  onSelect,
  onValueChange,
  value,
  placeholder = 'Search street, building, or area',
  inputId = 'google-address-search',
  hideInternalLabel = false,
  inputAriaDescribedBy,
  inputAriaInvalid,
}: {
  onSelect: (result: GoogleAddressResult) => void
  onValueChange?: (value: string) => void
  value?: string
  placeholder?: string
  inputId?: string
  hideInternalLabel?: boolean
  inputAriaDescribedBy?: string
  inputAriaInvalid?: boolean
}) {
  const { isLoaded, loadError } = useGoogleMapsLoader()
  const [query, setQuery] = useState(value ?? '')
  const [results, setResults] = useState<GoogleAddressResult[]>([])
  const [searching, setSearching] = useState(false)
  const [notice, setNotice] = useState('')
  const [searchUnavailable, setSearchUnavailable] = useState(false)
  const fallbackHref = googleMapsSearchLink(query)

  const search = async () => {
    const address = query.trim()
    if (address.length < 3) {
      setNotice('Enter at least 3 characters to search.')
      return
    }
    if (!isLoaded) {
      setNotice('Google Maps is still loading. Try again in a moment.')
      return
    }

    setSearching(true)
    setNotice('')
    setSearchUnavailable(false)
    try {
      const response = await new google.maps.Geocoder().geocode({
        address,
        componentRestrictions: { country: 'ID' },
        region: 'ID',
      })
      const matches = response.results.slice(0, 5).map((result) => {
        const position = result.geometry.location.toJSON()
        return {
          placeId: result.place_id,
          address: result.formatted_address,
          lat: position.lat,
          lng: position.lng,
        }
      })
      setResults(matches)
      if (matches.length === 0) setNotice('No places found. Try a street or area name.')
    } catch {
      setResults([])
      setSearchUnavailable(true)
      setNotice('Google Maps could not return address suggestions. You can enter the address manually or open this query in Google Maps.')
    } finally {
      setSearching(false)
    }
  }

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      void search()
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div role="search" className="flex min-w-0 gap-2">
        {!hideInternalLabel && <label htmlFor={inputId} className="sr-only">Search address with Google Maps</label>}
        <Input
          id={inputId}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            onValueChange?.(event.target.value)
            setResults([])
            setNotice('')
            setSearchUnavailable(false)
          }}
          onKeyDown={onInputKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={results.length > 0}
          aria-controls={`${inputId}-results`}
          aria-describedby={inputAriaDescribedBy}
          aria-invalid={inputAriaInvalid}
          className="min-w-0 flex-1"
        />
        <Button type="button" variant="secondary" onClick={() => void search()} disabled={searching || !isLoaded}>
          {searching ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Search data-icon="inline-start" />}
          Find
        </Button>
      </div>
      {results.length > 0 && (
        <ul id={`${inputId}-results`} role="listbox" aria-label="Google Maps address results" className="flex flex-col overflow-hidden rounded-xl border">
          {results.map((result) => (
            <li key={result.placeId} role="none" className="border-b last:border-b-0">
              <button
                type="button"
                role="option"
                aria-selected="false"
                className="flex w-full items-start gap-2 p-3 text-left text-sm hover:bg-muted"
                onClick={() => {
                  setQuery(result.address)
                  onValueChange?.(result.address)
                  setResults([])
                  onSelect(result)
                }}
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="line-clamp-2">{result.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(notice || loadError) && (
        <div role="status" className="flex flex-col gap-2 text-sm text-muted-foreground">
          <p>{loadError ? 'Google Maps could not load. You can still enter the address manually.' : notice}</p>
          {(searchUnavailable || loadError) && fallbackHref && (
            <a href={fallbackHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4">
              <ExternalLink data-icon="inline-start" />
              Open search in Google Maps
            </a>
          )}
        </div>
      )}
    </div>
  )
}
