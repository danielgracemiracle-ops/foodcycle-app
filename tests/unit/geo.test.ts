import { describe, expect, it } from 'vitest'
import { distanceKm } from '@/lib/geo'
import { createSeed } from '@/data/seed'

describe('distanceKm', () => {
  it('returns zero for identical coordinates', () => {
    expect(distanceKm({ latitude: -6.2, longitude: 106.8 }, { latitude: -6.2, longitude: 106.8 })).toBe(0)
  })

  it('calculates great-circle distance in kilometers', () => {
    expect(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 })).toBeCloseTo(111.2, 0)
  })

  it('provides coordinates for every demo restaurant', () => {
    expect(createSeed().restaurants.every((restaurant) => Number.isFinite(restaurant.latitude) && Number.isFinite(restaurant.longitude))).toBe(true)
  })
})
