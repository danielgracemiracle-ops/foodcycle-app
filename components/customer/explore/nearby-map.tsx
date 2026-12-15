'use client'

import { GoogleMap, InfoWindowF, MarkerF } from '@react-google-maps/api'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { Food, Restaurant } from '@/types'
import { distanceKm } from '@/lib/geo'
import { formatRupiah } from '@/lib/format'
import { useGoogleMapsLoader } from '@/components/shared/google-maps-loader'

function restaurantDistanceKm(restaurant: Restaurant, center?: { latitude: number; longitude: number }) {
  return center
    ? distanceKm(center, { latitude: restaurant.latitude!, longitude: restaurant.longitude! })
    : restaurant.distanceKm
}

function estimatedWalkingMinutes(distance: number) {
  return Math.max(1, Math.round(distance * 12))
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
  const { isLoaded, loadError } = useGoogleMapsLoader()
  const mapRef = useRef<google.maps.Map | null>(null)
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string>()
  const located = restaurants.filter((restaurant) => Number.isFinite(restaurant.latitude) && Number.isFinite(restaurant.longitude))
  const focus = center
    ? [center.latitude, center.longitude] as [number, number]
    : located.length
      ? [located[0].latitude!, located[0].longitude!] as [number, number]
      : [-6.2088, 106.8456] as [number, number]
  const initialCenter = useRef<google.maps.LatLngLiteral>({ lat: focus[0], lng: focus[1] })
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
  const selectedRestaurant = mappedRestaurants.find(({ restaurant }) => restaurant.id === selectedRestaurantId)

  useEffect(() => {
    mapRef.current?.panTo({ lat: focus[0], lng: focus[1] })
  }, [focus[0], focus[1]])

  return (
    <div className="overflow-hidden rounded-2xl border">
      {!mappedRestaurants.length ? (
        <div className="flex min-h-64 items-center justify-center p-6 text-center text-sm text-muted-foreground">
          {located.length === 0
            ? 'No restaurants have shared map coordinates yet. Restaurant owners can add a location from their profile.'
            : 'No matching food from restaurants with map coordinates. Try adjusting your search or filters.'}
        </div>
      ) : loadError ? (
        <div role="status" className="flex min-h-64 items-center justify-center p-6 text-center text-sm text-muted-foreground">
          Google Maps could not load. Please try again later.
        </div>
      ) : !isLoaded ? (
        <div aria-busy="true" className="h-[28rem] w-full animate-pulse bg-muted" />
      ) : (
        <div role="region" aria-label="Nearby surplus food map">
          <GoogleMap
            mapContainerClassName="h-[28rem] w-full"
            center={initialCenter.current}
            zoom={12}
            onLoad={(map) => { mapRef.current = map }}
            onUnmount={() => { mapRef.current = null }}
            options={{ clickableIcons: false, fullscreenControl: false, gestureHandling: 'cooperative', mapTypeControl: false, streetViewControl: false }}
          >
            {center && <MarkerF position={{ lat: center.latitude, lng: center.longitude }} title="Your location" />}
            {mappedRestaurants.map(({ restaurant, foods: restaurantFoods }) => {
              const distance = restaurantDistanceKm(restaurant, center)
              return (
                <MarkerF
                  key={restaurant.id}
                  position={{ lat: restaurant.latitude!, lng: restaurant.longitude! }}
                  title={`${restaurant.name}: ${distance.toFixed(1)} km away, about ${estimatedWalkingMinutes(distance)} min walk; ${restaurantFoods.length} available food items`}
                  onClick={() => setSelectedRestaurantId(restaurant.id)}
                />
              )
            })}
            {selectedRestaurant && (
              <InfoWindowF
                position={{ lat: selectedRestaurant.restaurant.latitude!, lng: selectedRestaurant.restaurant.longitude! }}
                onCloseClick={() => setSelectedRestaurantId(undefined)}
              >
                <div className="flex max-h-60 max-w-64 flex-col gap-3 overflow-y-auto text-sm">
                  <p className="font-semibold">{selectedRestaurant.restaurant.name}</p>
                  <p className="text-muted-foreground">
                    {center ? 'From your location' : 'Distance'} ·{' '}
                    {restaurantDistanceKm(selectedRestaurant.restaurant, center).toFixed(1)} km · ~
                    {estimatedWalkingMinutes(restaurantDistanceKm(selectedRestaurant.restaurant, center))} min walk
                  </p>
                  <p className="text-xs text-muted-foreground">Estimated walking time; actual route may vary.</p>
                  {selectedRestaurant.foods.map((food) => (
                    <div key={food.id} className="flex flex-col gap-1 border-t pt-2">
                      <p className="font-medium">{food.name}</p>
                      <p>{formatRupiah(food.price)} · {food.quantity} pax</p>
                      <Link href={`/food/${food.id}`} className="font-medium text-primary underline">View food</Link>
                    </div>
                  ))}
                </div>
              </InfoWindowF>
            )}
          </GoogleMap>
        </div>
      )}
    </div>
  )
}
