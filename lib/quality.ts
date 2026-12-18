import type { Food, FoodGrade, QualityAssessment, Review } from '@/types'

export const QUALITY_WEIGHTS = {
  freshness: 0.4,
  packaging: 0.2,
  restaurantRating: 0.2,
  customerFeedback: 0.2,
} as const

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

export function calculateQualityScore(input: Omit<QualityAssessment, 'score'>): QualityAssessment {
  const score =
    input.freshness * QUALITY_WEIGHTS.freshness +
    input.packaging * QUALITY_WEIGHTS.packaging +
    input.restaurantRating * QUALITY_WEIGHTS.restaurantRating +
    input.customerFeedback * QUALITY_WEIGHTS.customerFeedback
  return {
    freshness: clamp(input.freshness),
    packaging: clamp(input.packaging),
    restaurantRating: clamp(input.restaurantRating),
    customerFeedback: clamp(input.customerFeedback),
    score: clamp(score),
  }
}

export function ratingToScore(rating: number) {
  return clamp((rating / 5) * 100)
}

export function feedbackFromReviews(reviews: Review[], fallback: number) {
  if (reviews.length === 0) return fallback
  const avg =
    reviews.reduce((sum, r) => sum + (r.foodQuality + r.packaging + r.experience) / 3, 0) / reviews.length
  return ratingToScore(avg)
}

export type QualityLabel = 'Excellent' | 'Good' | 'Fair' | 'Review Needed'

export function qualityLabel(score: number): QualityLabel {
  if (score >= 90) return 'Excellent'
  if (score >= 75) return 'Good'
  if (score >= 60) return 'Fair'
  return 'Review Needed'
}

export const GRADE_INFO: Record<FoodGrade, { label: string; shortLabel: string; description: string }> = {
  A: { label: 'Baru disiapkan', shortLabel: 'Baru', description: '0–20% dari durasi acuan kategori makanan telah berlalu sejak makanan disiapkan.' },
  B: { label: 'Awal masa acuan', shortLabel: 'Awal acuan', description: '20–40% dari durasi acuan kategori makanan telah berlalu sejak makanan disiapkan.' },
  C: { label: 'Pertengahan masa acuan', shortLabel: 'Tengah acuan', description: '40–60% dari durasi acuan kategori makanan telah berlalu sejak makanan disiapkan.' },
  D: { label: 'Mendekati batas acuan', shortLabel: 'Menjelang batas', description: '60–80% dari durasi acuan kategori makanan telah berlalu sejak makanan disiapkan.' },
  E: { label: 'Acuan hampir tercapai', shortLabel: 'Akhir acuan', description: '80–100% dari durasi acuan kategori makanan telah berlalu sejak makanan disiapkan.' },
  Expired: { label: 'Acuan terlampaui', shortLabel: 'Lewat acuan', description: 'Durasi acuan kategori telah berlalu. Ini bukan hasil pemeriksaan keamanan atau tanggal kedaluwarsa.' },
}

export const GRADE_DISCLAIMER =
  'Food Grade memperkirakan berapa banyak waktu acuan kategori yang telah berlalu sejak makanan disiapkan—bukan persentase makanan yang tersisa, tanggal kedaluwarsa, atau sertifikasi keamanan pangan. Durasi ini hanya acuan; kondisi penyimpanan dan keamanan tetap perlu diperiksa.'

export const FOOD_REFERENCE_HOURS: Record<string, number> = {
  'Rice & Rice Dishes': 8, 'Meat & Poultry': 8, Seafood: 6, 'Noodles & Pasta': 9,
  'Vegetables & Salad': 8, 'Bread & Bakery': 48, 'Cakes & Desserts': 72,
  'Snacks & Appetizers': 8, Fruits: 4, Beverages: 7, 'Soups & Stews': 8, 'Egg-Based Food': 7,
  Rice: 8, Noodles: 9, Bakery: 48, Snacks: 8, Drinks: 7, Other: 8,
}

export function hoursUntil(iso: string, now = Date.now()) {
  return (new Date(iso).getTime() - now) / 36e5
}

export function getEffectiveReferenceHours(categories: string[] | undefined, fallback?: string) {
  const references = (categories?.length ? categories : [fallback ?? 'Other'])
    .map((category) => FOOD_REFERENCE_HOURS[category])
    .filter((hours): hours is number => Number.isFinite(hours))
  return references.length ? Math.min(...references) : 8
}

export function calculateFoodGrade(food: Pick<Food, 'category' | 'foodCategories' | 'preparedAt' | 'createdAt'>, now = Date.now()) {
  const preparedAt = food.preparedAt ?? food.createdAt
  const elapsedHours = Math.max(0, (now - new Date(preparedAt).getTime()) / 36e5)
  const referenceHours = getEffectiveReferenceHours(food.foodCategories, food.category)
  const percentUsed = Math.max(0, (elapsedHours / referenceHours) * 100)
  const grade: FoodGrade = percentUsed >= 100 ? 'Expired' : percentUsed < 20 ? 'A' : percentUsed < 40 ? 'B' : percentUsed < 60 ? 'C' : percentUsed < 80 ? 'D' : 'E'
  return { grade, percentUsed: Math.min(100, Math.round(percentUsed * 10) / 10), elapsedHours, referenceHours }
}

/** Compatibility export used by existing cards and order snapshots. */
export function calculateGrade(food: Food, now = Date.now()): FoodGrade {
  return calculateFoodGrade(food, now).grade
}

export function discountPercent(original: number, price: number) {
  if (!original || original <= 0 || price >= original) return 0
  return Math.round(((original - price) / original) * 100)
}
