'use client'

import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import Link from 'next/link'
import { useEffect } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import type { Food, Restaurant } from '@/types'
import { formatRupiah } from '@/lib/format'

const foodPin = L.divIcon({
  className: '',
  html: '<span style="display:block;width:22px;height:22px;border-radius:50%;background:var(--primary);border:3px solid var(--background);box-shadow:0 2px 8px rgb(0 0 0 / .3)"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
})
const userPin = L.divIcon({
  className: '',
  html: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:var(--destructive);border:3px solid var(--background);box-shadow:0 2px 8px rgb(0 0 0 / .3)"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

function FollowCenter({ center }: { center: [number, number] }) {
  const map = useMap()
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: true })
  }, [center, map])
  return null
}

export default function NearbyMap({
  foods,
  restaurants,
  center,
}: {
  foods: Food[]
  restaurants: Restaurant[]
  center?: { latitude: number; longitude: number }
}) {
  const located = restaurants.filter((restaurant) => Number.isFinite(restaurant.latitude) && Number.isFinite(restaurant.longitude))
  const focus = center
    ? [center.latitude, center.longitude] as [number, number]
    : located.length
      ? [located[0].latitude!, located[0].longitude!] as [number, number]
      : [-6.2088, 106.8456] as [number, number]
  const restaurantById = new Map(located.map((restaurant) => [restaurant.id, restaurant]))
  const mappedFoods = foods.filter((food) => restaurantById.has(food.restaurantId))

  return (
    <div className="overflow-hidden rounded-2xl border">
      {!mappedFoods.length ? (
        <div className="flex min-h-64 items-center justify-center p-6 text-center text-sm text-muted-foreground">
          No restaurants have shared map coordinates yet. Restaurant owners can add a location from their profile.
        </div>
      ) : (
        <div role="region" aria-label="Nearby surplus food map">
        <MapContainer center={focus} zoom={12} scrollWheelZoom={false} className="h-[28rem] w-full">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {center && <Marker position={focus} icon={userPin} title="Your location"><Popup>Your location</Popup></Marker>}
          {center && <FollowCenter center={focus} />}
          {mappedFoods.map((food) => {
            const restaurant = restaurantById.get(food.restaurantId)!
            return (
              <Marker key={food.id} position={[restaurant.latitude!, restaurant.longitude!]} icon={foodPin} title={`${food.name} at ${restaurant.name}`}>
                <Popup>
                  <div className="flex max-w-56 flex-col gap-1.5 text-sm">
                    <p className="font-semibold">{food.name}</p>
                    <p>{restaurant.name}</p>
                    <p className="font-semibold">{formatRupiah(food.price)} · {food.quantity} pax</p>
                    <Link href={`/food/${food.id}`} className="font-medium text-primary underline">View food</Link>
                  </div>
                </Popup>
              </Marker>
            )
          })}
        </MapContainer>
        </div>
      )}
    </div>
  )
}
