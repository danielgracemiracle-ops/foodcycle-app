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
  const foodsByRestaurant = new Map<string, Food[]>()

  for (const food of mappedFoods) {
    const restaurantFoods = foodsByRestaurant.get(food.restaurantId) ?? []
    restaurantFoods.push(food)
    foodsByRestaurant.set(food.restaurantId, restaurantFoods)
  }

  const mappedRestaurants = Array.from(foodsByRestaurant, ([restaurantId, restaurantFoods]) => ({
    restaurant: restaurantById.get(restaurantId)!,
    foods: restaurantFoods,
  }))

  return (
    <div className="overflow-hidden rounded-2xl border">
      {!mappedRestaurants.length ? (
        <div className="flex min-h-64 items-center justify-center p-6 text-center text-sm text-muted-foreground">
          {located.length === 0
            ? 'No restaurants have shared map coordinates yet. Restaurant owners can add a location from their profile.'
            : 'No matching food from restaurants with map coordinates. Try adjusting your search or filters.'}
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
            {mappedRestaurants.map(({ restaurant, foods: restaurantFoods }) => (
              <Marker
                key={restaurant.id}
                position={[restaurant.latitude!, restaurant.longitude!]}
                icon={foodPin}
                title={`${restaurant.name}: ${restaurantFoods.length} available food items`}
              >
                <Popup>
                  <div className="flex max-h-60 max-w-64 flex-col gap-3 overflow-y-auto text-sm">
                    <p className="font-semibold">{restaurant.name}</p>
                    {restaurantFoods.map((food) => (
                      <div key={food.id} className="flex flex-col gap-1 border-t pt-2">
                        <p className="font-medium">{food.name}</p>
                        <p>{formatRupiah(food.price)} · {food.quantity} pax</p>
                        <Link href={`/food/${food.id}`} className="font-medium text-primary underline">View food</Link>
                      </div>
                    ))}
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>
      )}
    </div>
  )
}
