'use client'

import { GoogleMap, MarkerF } from '@react-google-maps/api'
import { useEffect, useRef } from 'react'
import { useGoogleMapsLoader } from '@/components/shared/google-maps-loader'

export interface GoogleCoordinateMapProps {
  lat: number
  lng: number
  onPick: (lat: number, lng: number) => void
  markerTitle?: string
}

export default function GoogleCoordinateMap({ lat, lng, onPick, markerTitle = 'Selected location' }: GoogleCoordinateMapProps) {
  const { isLoaded, loadError } = useGoogleMapsLoader()
  const mapRef = useRef<google.maps.Map | null>(null)
  const position = { lat, lng }
  const initialCenter = useRef(position)

  useEffect(() => {
    const map = mapRef.current
    if (!map || map.getBounds()?.contains(position)) return
    map.panTo(position)
    map.setZoom(Math.max(map.getZoom() ?? 15, 16))
  }, [lat, lng])

  if (loadError) {
    return <div role="status" className="flex h-64 items-center justify-center p-4 text-center text-sm text-muted-foreground sm:h-72">Google Maps could not load. You can still enter the coordinates manually or use device location.</div>
  }
  if (!isLoaded) {
    return <div aria-busy="true" className="h-64 w-full animate-pulse bg-muted sm:h-72" />
  }

  return (
    <GoogleMap
      mapContainerClassName="h-64 w-full sm:h-72"
      center={initialCenter.current}
      zoom={15}
      onLoad={(map) => { mapRef.current = map }}
      onUnmount={() => { mapRef.current = null }}
      onClick={(event) => {
        const point = event.latLng?.toJSON()
        if (point) onPick(point.lat, point.lng)
      }}
      options={{ clickableIcons: false, fullscreenControl: false, gestureHandling: 'cooperative', mapTypeControl: false, streetViewControl: false }}
    >
      <MarkerF
        position={position}
        draggable
        title={markerTitle}
        onDragEnd={(event) => {
          const point = event.latLng?.toJSON()
          if (point) onPick(point.lat, point.lng)
        }}
      />
    </GoogleMap>
  )
}
