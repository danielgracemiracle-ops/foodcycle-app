import type { Db, Donation } from '@/types'

type Urgency = NonNullable<Donation['urgencyAtDonation']>

const URGENCY_WEIGHT: Record<Urgency, number> = {
  low: 1,
  medium: 2,
  high: 3,
}

export function contributionPoints(donation: Donation, currentUrgency?: Urgency, currentNeed?: number) {
  const urgency = donation.urgencyAtDonation ?? currentUrgency ?? 'medium'
  const mealsNeeded = donation.needAtDonation ?? currentNeed ?? 20
  const needWeight = Math.min(3, Math.max(1, mealsNeeded / 20))
  return Math.round(donation.quantity * URGENCY_WEIGHT[urgency] * needWeight)
}

export function isDeliveredDonation(donation: Donation) {
  return donation.status === 'Delivered' || donation.status === 'Received'
}

export function donationImpact(db: Db, userId: string) {
  const institutions = new Map(db.institutions.map((institution) => [institution.id, institution]))
  const delivered = db.donations.filter((donation) => donation.donorId === userId && isDeliveredDonation(donation))
  const points = delivered.reduce((sum, donation) => {
    const institution = institutions.get(donation.institutionId)
    return sum + contributionPoints(donation, institution?.donationUrgency, institution?.mealsNeeded)
  }, 0)
  return {
    delivered,
    points,
    deliveredMeals: delivered.reduce((sum, donation) => sum + donation.quantity, 0),
    deliveredCount: delivered.length,
  }
}
