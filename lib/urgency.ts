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
