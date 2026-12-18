'use client'

import { Award, HandHeart, MapPin, Utensils } from 'lucide-react'
import type { Donation, FoodCategory, FoodGrade } from '@/types'
import { useCurrentUser, useDb, useHydrated } from '@/hooks/use-db'
import { formatDate, formatRupiah } from '@/lib/format'
import { PageHeader, Panel, StatCard } from '@/components/shared/page'
import { StatusBadge } from '@/components/shared/status-badge'
import { Progress } from '@/components/ui/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const URGENCY_WEIGHT: Record<NonNullable<Donation['urgencyAtDonation']>, number> = {
  low: 1,
  medium: 2,
  high: 3,
}
const MILESTONES = [10, 25, 50, 100, 250]
const GRADE_ORDER: FoodGrade[] = ['A', 'B', 'C', 'D', 'E', 'Expired']

function contributionPoints(donation: Donation, currentUrgency?: Donation['urgencyAtDonation'], currentNeed?: number) {
  const urgency = donation.urgencyAtDonation ?? currentUrgency ?? 'medium'
  const mealsNeeded = donation.needAtDonation ?? currentNeed ?? 20
  const needWeight = Math.min(3, Math.max(1, mealsNeeded / 20))
  return donation.quantity * URGENCY_WEIGHT[urgency] * needWeight
}

function Loading() {
  return <div className="h-96 animate-pulse rounded-3xl bg-muted" />
}

export function ImpactView() {
  const db = useDb()
  const user = useCurrentUser()
  const hydrated = useHydrated()
  if (!hydrated || !user) return <Loading />

  const institutions = new Map(db.institutions.map((institution) => [institution.id, institution]))
  const restaurants = new Map(db.restaurants.map((restaurant) => [restaurant.id, restaurant]))
  const donations = db.donations
    .filter((donation) => donation.donorId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const deliveredDonations = donations.filter((donation) => donation.status === 'Delivered' || donation.status === 'Received')
  const points = deliveredDonations.reduce((sum, donation) => {
    const institution = institutions.get(donation.institutionId)
    return sum + contributionPoints(donation, institution?.donationUrgency, institution?.mealsNeeded)
  }, 0)
  const deliveredMeals = deliveredDonations.reduce((sum, donation) => sum + donation.quantity, 0)
  const donationOrderIds = new Set(deliveredDonations.map((donation) => donation.orderId))
  const completedOrders = db.orders.filter((order) =>
    order.customerId === user.id && (order.type === 'self' ? order.status === 'Completed' : donationOrderIds.has(order.id)),
  )
  const menuItems = new Map<string, { quantity: number; category: FoodCategory }>()
  for (const order of completedOrders) {
    for (const item of order.items) {
      const previous = menuItems.get(item.name)
      menuItems.set(item.name, { quantity: (previous?.quantity ?? 0) + item.quantity, category: item.category })
    }
  }
  const donatedItems = completedOrders.filter((order) => order.type === 'donation').flatMap((order) => order.items)
  const categoryCounts = new Map<FoodCategory, number>()
  for (const item of donatedItems) categoryCounts.set(item.category, (categoryCounts.get(item.category) ?? 0) + item.quantity)
  const sortedCategories = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1])
  const gradeCounts = new Map<FoodGrade, number>()
  for (const item of donatedItems) gradeCounts.set(item.grade, (gradeCounts.get(item.grade) ?? 0) + item.quantity)
  const totalGraded = [...gradeCounts.values()].reduce((sum, quantity) => sum + quantity, 0)
  const donationValue = deliveredDonations.reduce((sum, donation) => sum + donation.value, 0)
  const recipients = new Set(deliveredDonations.map((donation) => donation.institutionId)).size
  const nextMilestone = MILESTONES.find((milestone) => milestone > points)
  const previousMilestone = [...MILESTONES].reverse().find((milestone) => milestone <= points) ?? 0
  const milestoneProgress = nextMilestone
    ? ((points - previousMilestone) / (nextMilestone - previousMilestone)) * 100
    : 100

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dampak Donasi" description="Lihat makanan yang sudah tersalurkan dan kontribusi yang kamu berikan kepada komunitas." />

      <section className="flex flex-col gap-5 rounded-3xl bg-primary p-6 text-primary-foreground md:flex-row md:items-center md:justify-between md:p-8" aria-label="Kontribusi total">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium opacity-80">Total contribution points</p>
          <p className="font-heading text-5xl font-bold tabular-nums md:text-6xl">{points.toFixed(1)}</p>
          <p className="max-w-xl text-sm leading-relaxed opacity-80">Poin dihitung dari porsi yang tersalurkan, urgensi institusi, dan jumlah kebutuhan saat donasi dibuat.</p>
        </div>
        <div className="flex w-full flex-col gap-2 md:max-w-xs">
          <div className="flex justify-between gap-3 text-sm">
            <span className="opacity-80">{nextMilestone ? 'Menuju pencapaian berikutnya' : 'Semua pencapaian tercapai'}</span>
            <span className="font-semibold tabular-nums">{points.toFixed(1)}{nextMilestone ? ` / ${nextMilestone}` : ''}</span>
          </div>
          <Progress value={milestoneProgress} aria-label="Progress menuju pencapaian berikutnya" className="bg-primary-foreground/20" />
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Porsi tersalurkan" value={deliveredMeals} icon={Utensils} />
        <StatCard label="Nilai donasi tersalurkan" value={formatRupiah(donationValue)} icon={HandHeart} />
        <StatCard label="Komunitas dijangkau" value={recipients} icon={MapPin} />
        <StatCard label="Donasi tersalurkan" value={deliveredDonations.length} icon={Award} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Donasi berdasarkan jenis makanan" description="Jumlah porsi dari donasi yang sudah sampai ke penerima.">
          {sortedCategories.length ? (
            <ul className="flex flex-col gap-4">
              {sortedCategories.map(([category, quantity]) => (
                <li key={category} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="font-medium">{category}</span>
                    <span className="tabular-nums text-muted-foreground">{quantity} porsi</span>
                  </div>
                  <Progress value={(quantity / deliveredMeals) * 100} aria-label={`${category}: ${quantity} porsi`} />
                </li>
              ))}
            </ul>
          ) : <p className="text-sm leading-relaxed text-muted-foreground">Jenis makanan akan muncul setelah donasimu diterima institusi.</p>}
        </Panel>

        <Panel title="Food grade yang disalurkan" description="Kualitas makanan dari pesanan donasi yang sudah diterima.">
          {totalGraded ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {GRADE_ORDER.map((grade) => {
                const quantity = gradeCounts.get(grade) ?? 0
                return (
                  <li key={grade} className="flex flex-col gap-1 rounded-2xl border bg-card p-4">
                    <span className="text-sm text-muted-foreground">{grade === 'Expired' ? 'Kedaluwarsa' : `Grade ${grade}`}</span>
                    <span className="font-heading text-2xl font-bold tabular-nums">{quantity}</span>
                    <span className="text-xs text-muted-foreground">{((quantity / totalGraded) * 100).toFixed(0)}% porsi</span>
                  </li>
                )
              })}
            </ul>
          ) : <p className="text-sm leading-relaxed text-muted-foreground">Ringkasan food grade akan tersedia setelah pesanan donasi tersalurkan.</p>}
        </Panel>
      </div>

      <Panel title="Menu yang pernah dipesan atau disalurkan" description="Riwayat menu dari pesanan selesai dan donasi yang diterima.">
        {menuItems.size ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...menuItems.entries()].sort((a, b) => b[1].quantity - a[1].quantity).map(([name, item]) => (
              <li key={name} className="flex items-start justify-between gap-3 rounded-2xl border bg-card p-4">
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="truncate font-medium">{name}</span>
                  <span className="text-xs text-muted-foreground">{item.category}</span>
                </span>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{item.quantity} porsi</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm leading-relaxed text-muted-foreground">Menu akan muncul setelah pesanan selesai atau donasi diterima.</p>}
      </Panel>

      <Panel title="Riwayat donasi" description="Institusi tujuan, lokasi, restoran, dan status setiap donasi.">
        {donations.length ? (
          <div className="overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Institusi / lokasi</TableHead>
                  <TableHead>Restoran</TableHead>
                  <TableHead>Menu</TableHead>
                  <TableHead className="text-right">Porsi</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {donations.map((donation) => {
                  const institution = institutions.get(donation.institutionId)
                  return (
                    <TableRow key={donation.id}>
                      <TableCell className="whitespace-nowrap">{formatDate(donation.createdAt)}</TableCell>
                      <TableCell>
                        <span className="flex flex-col gap-0.5">
                          <span className="font-medium">{institution?.name ?? 'Institusi'}</span>
                          <span className="text-xs text-muted-foreground">{institution ? `${institution.address}, ${institution.city}` : 'Lokasi tidak tersedia'}</span>
                        </span>
                      </TableCell>
                      <TableCell>{restaurants.get(donation.restaurantId)?.name ?? '—'}</TableCell>
                      <TableCell className="max-w-52 truncate">{donation.foodSummary}</TableCell>
                      <TableCell className="text-right tabular-nums">{donation.quantity}</TableCell>
                      <TableCell><StatusBadge status={donation.status} /></TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        ) : <p className="text-sm leading-relaxed text-muted-foreground">Donasi yang kamu buat akan tampil di sini.</p>}
      </Panel>

      <Panel title="Cara menghitung contribution" description="Skor hanya diberikan untuk donasi berstatus Delivered atau Received.">
        <div className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">
          <p><span className="font-semibold text-foreground">Poin = porsi tersalurkan × bobot urgensi × bobot kebutuhan.</span></p>
          <ul className="list-inside list-disc">
            <li>Urgensi rendah = 1, sedang = 2, tinggi = 3.</li>
            <li>Bobot kebutuhan = jumlah porsi yang dibutuhkan ÷ 20, dibatasi antara 1× dan 3×.</li>
            <li>Urgensi dan kebutuhan dicatat saat donasi dibuat, sehingga skor lama tidak berubah saat profil institusi diperbarui.</li>
          </ul>
        </div>
      </Panel>
    </div>
  )
}
