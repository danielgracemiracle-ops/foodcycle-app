import { describe, expect, it } from 'vitest'
import {
  calculateFoodGrade,
  calculateQualityScore,
  discountPercent,
  feedbackFromReviews,
  qualityLabel,
  ratingToScore,
} from '@/lib/quality'
import type { FoodCategory, Review } from '@/types'
import { createSeed } from '@/data/seed'
import { NOW } from '../fixtures'

describe('Quality score & food grade (lib/quality.ts)', () => {
  it('UT-Q01: weighted score = 40% freshness + 20% packaging + 20% rating + 20% feedback', () => {
    const r = calculateQualityScore({ freshness: 100, packaging: 50, restaurantRating: 50, customerFeedback: 50 })
    expect(r.score).toBe(70)
  })

  it('UT-Q02: values are clamped to 0..100', () => {
    const r = calculateQualityScore({ freshness: 150, packaging: -20, restaurantRating: 100, customerFeedback: 100 })
    expect(r.freshness).toBe(100)
    expect(r.packaging).toBe(0)
    expect(r.score).toBeLessThanOrEqual(100)
  })

  it('UT-Q03: rating 5 stars maps to 100, 2.5 to 50', () => {
    expect(ratingToScore(5)).toBe(100)
    expect(ratingToScore(2.5)).toBe(50)
  })

  it('UT-Q04: feedback falls back when there are no reviews, otherwise averages them', () => {
    expect(feedbackFromReviews([], 77)).toBe(77)
    const reviews = [{ foodQuality: 5, packaging: 5, experience: 5 }, { foodQuality: 3, packaging: 3, experience: 3 }] as Review[]
    expect(feedbackFromReviews(reviews, 0)).toBe(80)
  })

  it('UT-Q05: label boundaries', () => {
    expect(qualityLabel(90)).toBe('Excellent')
    expect(qualityLabel(75)).toBe('Good')
    expect(qualityLabel(60)).toBe('Fair')
    expect(qualityLabel(59)).toBe('Review Needed')
  })

  it('UT-Q06: grade is based on elapsed share of the category reference duration', () => {
    const food = { category: 'Bread & Bakery' as FoodCategory, foodCategories: ['Bread & Bakery'] as FoodCategory[], createdAt: new Date(NOW - 12 * 3600_000).toISOString() }
    expect(calculateFoodGrade(food, NOW)).toMatchObject({ grade: 'B', percentUsed: 25, referenceHours: 48 })
  })

  it('UT-Q07: the shortest selected category duration is the grade reference', () => {
    const food = { category: 'Bread & Bakery' as FoodCategory, foodCategories: ['Bread & Bakery', 'Seafood'] as FoodCategory[], createdAt: new Date(NOW - 3 * 3600_000).toISOString() }
    expect(calculateFoodGrade(food, NOW)).toMatchObject({ grade: 'C', percentUsed: 50, referenceHours: 6 })
  })

  it('UT-Q08: a listing is expired once its category reference duration has elapsed', () => {
    const food = { category: 'Seafood' as FoodCategory, foodCategories: ['Seafood'] as FoodCategory[], createdAt: new Date(NOW - 6 * 3600_000).toISOString() }
    expect(calculateFoodGrade(food, NOW)).toMatchObject({ grade: 'Expired', percentUsed: 100, referenceHours: 6 })
  })

  it('UT-Q10: demo seed keeps accounts and covers varied non-expired grade labels', () => {
    const seed = createSeed(NOW)
    const grades = new Set(seed.foods.map((food) => calculateFoodGrade(food, NOW).grade))
    expect(seed.users.some((user) => user.email === 'customer@foodcycle.id')).toBe(true)
    expect(seed.users.some((user) => user.email === 'admin@foodcycle.id')).toBe(true)
    expect(seed.foods.length).toBeGreaterThan(20)
    expect(grades).toEqual(new Set(['A', 'B', 'C', 'D', 'E']))
    expect(grades.has('Expired')).toBe(false)
  })

  it('UT-Q09: discount percent, and 0 for invalid prices', () => {
    expect(discountPercent(30000, 15000)).toBe(50)
    expect(discountPercent(0, 10)).toBe(0)
    expect(discountPercent(10000, 12000)).toBe(0)
  })
})
