'use client'

import { Award, ChevronRight, HandHeart, MapPin, Utensils } from 'lucide-react'
import Link from 'next/link'
import type { FoodCategory, FoodGrade } from '@/types'
import { useCurrentUser, useDb, useHydrated } from '@/hooks/use-db'
import { donationImpact, isDeliveredDonation } from '@/lib/donation-impact'
import { formatDate, formatRupiah } from '@/lib/format'
import { ActivityTabs } from '@/components/customer/activity-tabs'
import { ButtonLink } from '@/components/shared/button-link'
import { EmptyState, PageHeader, Panel, StatCard } from '@/components/shared/page'
import { StatusBadge } from '@/components/shared/status-badge'
import { Progress } from '@/components/ui/progress'

const MILESTONES = [10, 25, 50, 100, 250]
const GRADE_ORDER: FoodGrade[] = ['A', 'B', 'C', 'D', 'E', 'Expired']

const formatPoints = (points: number) => points.toLocaleString('id-ID', { maximumFractionDigits: 0 })

export function DonationsView() {
  const db = useDb()
  const user = useCurrentUser()
  const hydrated = useHydrated()
  if (!hydrated || !user) return <div className="h-96 animate-pulse rounded-3xl bg-muted" />

  const institutions = new Map(db.institutions.map((institution) => [institution.id, institution]))
  const restaurants = new Map(db.restaurants.map((restaurant) => [restaurant.id, restaurant]))
  const donations = db.donations
    .filter((donation) => donation.donorId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const deliveredDonations = donations.filter(isDeliveredDonation)
  const { points, deliveredMeals } = donationImpact(db, user.id)
  const deliveredOrderIds = new Set(deliveredDonations.map((donation) => donation.orderId))
  const donatedItems = db.orders
    .filter((order) => order.customerId === user.id && order.type === 'donation' && deliveredOrderIds.has(order.id))
    .flatMap((order) => order.items)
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
      <ActivityTabs />
      <PageHeader
        title="Donations & Impact"
        description="Riwayat donasimu dan kontribusi yang sudah kamu berikan kepada komunitas."
        actions={<ButtonLink href="/explore?donation=1"><HandHeart data-icon="inline-start" />Donate food</ButtonLink>}
      />

      <section className="flex flex-col gap-5 rounded-3xl bg-primary p-6 text-primary-foreground md:flex-row md:items-center md:justify-between md:p-8" aria-label="Kontribusi total">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium opacity-80">Total poin kontribusi</p>
          <p className="font-heading text-5xl font-bold tabular-nums md:text-6xl">{formatPoints(points)}</p>
          <p className="max-w-xl text-sm leading-relaxed opacity-80">Poin dihitung dari porsi yang tersalurkan, urgensi institusi, dan jumlah kebutuhan saat donasi dibuat.</p>
        </div>
        <div className="flex w-full flex-col gap-2 md:max-w-xs">
          <div className="flex justify-between gap-3 text-sm">
            <span className="opacity-80">{nextMilestone ? 'Menuju pencapaian berikutnya' : 'Semua pencapaian tercapai'}</span>
            <span className="font-semibold tabular-nums">{formatPoints(points)}{nextMilestone ? ` / ${nextMilestone}` : ''}</span>
          </div>
          <Progress value={milestoneProgress} aria-label="Progress menuju pencapaian berikutnya" className="bg-primary-foreground/20" />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Porsi tersalurkan" value={deliveredMeals} icon={Utensils} />
        <StatCard label="Nilai donasi tersalurkan" value={formatRupiah(donationValue)} icon={HandHeart} />
        <StatCard label="Komunitas dijangkau" value={recipients} icon={MapPin} />
        <StatCard label="Donasi tersalurkan" value={deliveredDonations.length} icon={Award} />
      </div>

      <Panel title="Riwayat donasi" description="Ketuk donasi untuk melihat detail pesanan dan status pengiriman.">
        {donations.length === 0 ? (
          <EmptyState
            icon={HandHeart}
            title="Belum ada donasi"
            description="Pilih 'Donate' saat checkout untuk mengirim makanan ke panti asuhan, panti jompo, atau dapur umum."
            action={<ButtonLink href="/explore">Cari makanan yang bisa didonasikan</ButtonLink>}
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {donations.map((donation) => {
              const institution = institutions.get(donation.institutionId)
              return (
                <li key={donation.id}>
                  <Link
                    href={`/orders/${donation.orderId}`}
                    className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40"
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                      <HandHeart className="size-5" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{institution?.name ?? 'Institusi'}</span>
                        <StatusBadge status={donation.status} />
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {donation.quantity} porsi · {donation.foodSummary} · dari {restaurants.get(donation.restaurantId)?.name ?? '—'}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {institution ? `${institution.address}, ${institution.city}` : 'Lokasi tidak tersedia'} · {formatDate(donation.createdAt)}
                      </p>
                    </div>
                    <span className="hidden font-semibold tabular-nums sm:inline">{formatRupiah(donation.value)}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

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

      <Panel title="Cara menghitung poin kontribusi" description="Poin hanya diberikan untuk donasi berstatus Delivered atau Received.">
        <div className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">
          <p><span className="font-semibold text-foreground">Poin = porsi tersalurkan × bobot urgensi × bobot kebutuhan, dibulatkan per donasi.</span></p>
          <ul className="list-inside list-disc">
            <li>Urgensi rendah = 1, sedang = 2, tinggi = 3.</li>
            <li>Bobot kebutuhan = jumlah porsi yang dibutuhkan ÷ 20, dibatasi antara 1× dan 3×.</li>
            <li>Urgensi dan kebutuhan dicatat saat donasi dibuat, sehingga poin lama tidak berubah saat profil institusi diperbarui.</li>
          </ul>
        </div>
      </Panel>
    </div>
  )
}
