'use client'

import { useJsApiLoader } from '@react-google-maps/api'

export const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ''

export function useGoogleMapsLoader() {
  return useJsApiLoader({
    id: 'foodcycle-google-maps',
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
  })
}
