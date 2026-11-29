'use client'

import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect } from 'react'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'

const pin = L.divIcon({
  className: '',
  html: '<span style="display:block;width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--primary);border:3px solid var(--background);box-shadow:0 4px 10px rgb(0 0 0 / .35)"></span>',
  iconSize: [28, 28],
  iconAnchor: [14, 30],
})

export interface AddressMapProps {
  lat: number
  lng: number
  onPick: (lat: number, lng: number) => void
}

function ClickToPick({ onPick }: Pick<AddressMapProps, 'onPick'>) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) })
  return null
}

/** Pans only when the pin leaves the visible area (search / GPS), so tapping the map doesn't jump around. */
function FollowPin({ lat, lng }: Pick<AddressMapProps, 'lat' | 'lng'>) {
  const map = useMap()
  useEffect(() => {
    if (!map.getBounds().contains([lat, lng])) map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.6 })
  }, [lat, lng, map])
  return null
}

export default function AddressMap({ lat, lng, onPick }: AddressMapProps) {
  return (
    <MapContainer center={[lat, lng]} zoom={15} scrollWheelZoom={false} className="h-64 w-full sm:h-72" attributionControl>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Marker
        position={[lat, lng]}
        icon={pin}
        draggable
        keyboard
        title="Delivery location"
        eventHandlers={{ dragend: (e) => {
          const p = (e.target as L.Marker).getLatLng()
          onPick(p.lat, p.lng)
        } }}
      />
      <ClickToPick onPick={onPick} />
      <FollowPin lat={lat} lng={lng} />
    </MapContainer>
  )
}
