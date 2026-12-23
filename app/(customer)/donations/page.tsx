import type { Metadata } from 'next'
import { DonationsView } from '@/components/customer/donations-view'

export const metadata: Metadata = { title: 'Donations & impact' }

export default function Page() {
  return <DonationsView />
}
