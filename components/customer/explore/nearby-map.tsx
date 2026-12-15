'use client'

import { GoogleMap, InfoWindowF, MarkerF } from '@react-google-maps/api'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Food, Restaurant } from '@/types'
import { distanceKm } from '@/lib/geo'
import { formatRupiah } from '@/lib/format'
import { useGoogleMapsLoader } from '@/components/shared/google-maps-loader'

function restaurantDistanceKm(restaurant: Restaurant, center?: { latitude: number; longitude: number }) {
  return center
    ? distanceKm(center, { latitude: restaurant.latitude!, longitude: restaurant.longitude! })
    : restaurant.distanceKm
}

type RouteEstimate = {
  distanceMeters: number
  durationMillis: number
}

type RouteEstimateStatus = 'idle' | 'loading' | 'ready' | 'error'

function formatWalkingDuration(durationMillis: number) {
  const totalMinutes = Math.max(1, Math.round(durationMillis / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  if (!hours) return `${totalMinutes} min walk`
  return minutes ? `${hours} hr ${minutes} min walk` : `${hours} hr walk`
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
  const [routeEstimates, setRouteEstimates] = useState<Record<string, RouteEstimate>>({})
  const [routeStatus, setRouteStatus] = useState<RouteEstimateStatus>('idle')
  const located = useMemo(
    () => restaurants.filter((restaurant) => Number.isFinite(restaurant.latitude) && Number.isFinite(restaurant.longitude)),
    [restaurants],
  )
  const focus = center
    ? [center.latitude, center.longitude] as [number, number]
    : located.length
      ? [located[0].latitude!, located[0].longitude!] as [number, number]
      : [-6.2088, 106.8456] as [number, number]
  const initialCenter = useRef<google.maps.LatLngLiteral>({ lat: focus[0], lng: focus[1] })
  const restaurantById = useMemo(() => new Map(located.map((restaurant) => [restaurant.id, restaurant])), [located])
  const mappedFoods = useMemo(() => foods.filter((food) => restaurantById.has(food.restaurantId)), [foods, restaurantById])
  const foodsByRestaurant = useMemo(() => {
    const groupedFoods = new Map<string, Food[]>()
    for (const food of mappedFoods) {
      const restaurantFoods = groupedFoods.get(food.restaurantId) ?? []
      restaurantFoods.push(food)
      groupedFoods.set(food.restaurantId, restaurantFoods)
    }
    return groupedFoods
  }, [mappedFoods])
  const mappedRestaurants = useMemo(() => Array.from(foodsByRestaurant, ([restaurantId, restaurantFoods]) => ({
    restaurant: restaurantById.get(restaurantId)!,
    foods: restaurantFoods,
  })), [foodsByRestaurant, restaurantById])
  const selectedRestaurant = mappedRestaurants.find(({ restaurant }) => restaurant.id === selectedRestaurantId)
  const selectedRestaurantLatitude = selectedRestaurant?.restaurant.latitude
  const selectedRestaurantLongitude = selectedRestaurant?.restaurant.longitude

  useEffect(() => {
    mapRef.current?.panTo({ lat: focus[0], lng: focus[1] })
  }, [focus[0], focus[1]])

  useEffect(() => {
    if (
      !isLoaded || !center || !selectedRestaurantId ||
      !Number.isFinite(selectedRestaurantLatitude) || !Number.isFinite(selectedRestaurantLongitude)
    ) {
      setRouteEstimates({})
      setRouteStatus('idle')
      return
    }

    let cancelled = false
    setRouteEstimates({})
    setRouteStatus('loading')

    const loadRouteEstimate = async () => {
      try {
        const { RouteMatrix } = await google.maps.importLibrary('routes') as google.maps.RoutesLibrary
        const { matrix } = await RouteMatrix.computeRouteMatrix({
          origins: [{ lat: center.latitude, lng: center.longitude }],
          destinations: [{ lat: selectedRestaurantLatitude!, lng: selectedRestaurantLongitude! }],
          travelMode: google.maps.TravelMode.WALKING,
          fields: ['condition', 'distanceMeters', 'durationMillis'],
          language: 'id',
          units: google.maps.UnitSystem.METRIC,
        })
        const item = matrix.rows[0]?.items[0]
        const estimate = item?.condition === 'ROUTE_EXISTS' && Number.isFinite(item.distanceMeters) && Number.isFinite(item.durationMillis)
          ? { [selectedRestaurantId]: { distanceMeters: item.distanceMeters!, durationMillis: item.durationMillis! } }
          : {}

        if (!cancelled) {
          setRouteEstimates(estimate)
          setRouteStatus('ready')
        }
      } catch {
        if (!cancelled) {
          setRouteEstimates({})
          setRouteStatus('error')
        }
      }
    }

    void loadRouteEstimate()
    return () => { cancelled = true }
  }, [isLoaded, center?.latitude, center?.longitude, selectedRestaurantId, selectedRestaurantLatitude, selectedRestaurantLongitude])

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
              const estimate = routeEstimates[restaurant.id]
              const distance = estimate ? estimate.distanceMeters / 1000 : restaurantDistanceKm(restaurant, center)
              const routeLabel = estimate
                ? `${distance.toFixed(1)} km by walking, about ${formatWalkingDuration(estimate.durationMillis)}`
                : center
                  ? selectedRestaurantId === restaurant.id && routeStatus === 'error'
                    ? 'Google Maps route estimate unavailable'
                    : selectedRestaurantId === restaurant.id && routeStatus === 'loading'
                      ? 'Calculating Google Maps walking estimate'
                      : 'Select for Google Maps walking estimate'
                  : `${distance.toFixed(1)} km away; use your location for a route estimate`
              return (
                <MarkerF
                  key={restaurant.id}
                  position={{ lat: restaurant.latitude!, lng: restaurant.longitude! }}
                  title={`${restaurant.name}: ${routeLabel}; ${restaurantFoods.length} available food items`}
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
                    {routeEstimates[selectedRestaurant.restaurant.id]
                      ? `${(routeEstimates[selectedRestaurant.restaurant.id].distanceMeters / 1000).toFixed(1)} km · ${formatWalkingDuration(routeEstimates[selectedRestaurant.restaurant.id].durationMillis)}`
                      : routeStatus === 'loading'
                        ? 'Getting Google Maps walking estimate…'
                        : routeStatus === 'error'
                          ? 'Route estimate unavailable. Google Maps Routes API may need to be enabled.'
                          : center
                            ? 'Walking route not available for this restaurant.'
                            : `Distance only: ${restaurantDistanceKm(selectedRestaurant.restaurant).toFixed(1)} km · Enable location for a route estimate.`}
                  </p>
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
          <p role="note" className="border-t bg-background px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            {center
              ? `Select a restaurant for a Google Maps walking estimate. Walking routes are beta; sidewalks or pedestrian paths may be missing or unclear.${routeStatus === 'error' ? ' Route estimates are unavailable; check that Google Maps Routes API is enabled for this key.' : ''}`
              : 'Use “Use my location” to get Google Maps walking estimates.'}
          </p>
        </div>
      )}
    </div>
  )
}
