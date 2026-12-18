import type { DonationUrgency, EmergencyType, SocialInstitution } from '@/types'

export const EMERGENCY_LABEL: Record<EmergencyType, string> = {
  none: 'Tidak ada',
  bencana: 'Bencana alam',
  musibah: 'Musibah',
  lonjakan: 'Lonjakan penghuni',
}

export const HIGH_PORTION_THRESHOLD = 40
export const MEDIUM_PORTION_THRESHOLD = 20

type UrgencyInput = Pick<SocialInstitution, 'mealsNeeded'> & Partial<Pick<SocialInstitution, 'emergencyType'>>

export function hasEmergency(institution: Partial<Pick<SocialInstitution, 'emergencyType'>>): boolean {
  return Boolean(institution.emergencyType && institution.emergencyType !== 'none')
}

export function computeDonationUrgency(institution: UrgencyInput): DonationUrgency {
  if (hasEmergency(institution)) return 'high'
  if (institution.mealsNeeded >= HIGH_PORTION_THRESHOLD) return 'high'
  if (institution.mealsNeeded >= MEDIUM_PORTION_THRESHOLD) return 'medium'
  return 'low'
}

export const URGENCY_LABEL: Record<DonationUrgency, string> = {
  high: 'Tinggi',
  medium: 'Sedang',
  low: 'Rendah',
}

const URGENCY_RANK: Record<DonationUrgency, number> = { high: 0, medium: 1, low: 2 }

export function sortByUrgency<T extends UrgencyInput>(institutions: T[]): T[] {
  return [...institutions].sort(
    (a, b) =>
      URGENCY_RANK[computeDonationUrgency(a)] - URGENCY_RANK[computeDonationUrgency(b)] ||
      Number(hasEmergency(b)) - Number(hasEmergency(a)) ||
      b.mealsNeeded - a.mealsNeeded,
  )
}
