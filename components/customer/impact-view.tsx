'use client'

import { Award, Cloud, HandHeart, Leaf, Soup, Wallet } from 'lucide-react'
import { useCurrentUser, useDb, useHydrated } from '@/hooks/use-db'
import { formatRupiah } from '@/lib/format'
import { userImpact } from '@/lib/selectors'
import { PageHeader, Panel, StatCard } from '@/components/shared/page'
import { Progress } from '@/components/ui/progress'
import { ImpactTrendChart, type ImpactTrendPoint } from '@/components/customer/impact-trend-chart'

/** Roughly 2.5 kg CO2e is avoided per kg of food not sent to landfill. */
const CO2_PER_KG = 2.5
const MILESTONES = [5, 10, 25, 50, 100, 250]

export function ImpactView() {
  const db = useDb()
  const user = useCurrentUser()
  const hydrated = useHydrated()
  if (!hydrated || !user) return <div className="h-96 animate-pulse rounded-3xl bg-muted" />

  const impact = userImpact(db, user.id)
  const savings = db.orders
    .filter((o) => o.customerId === user.id && o.status !== 'Cancelled')
    .reduce((s, o) => s + o.discount, 0)
  const next = MILESTONES.find((m) => m > impact.meals) ?? MILESTONES.at(-1)!
  const prev = [...MILESTONES].reverse().find((m) => m <= impact.meals) ?? 0
  const progress = next === prev ? 100 : ((impact.meals - prev) / (next - prev)) * 100

  const now = new Date()
  const trends: ImpactTrendPoint[] = Array.from({ length: 6 }, (_, i) => {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
    const records = impact.records.filter((record) => {
      const recordDate = new Date(record.createdAt)
      return recordDate.getFullYear() === monthDate.getFullYear() && recordDate.getMonth() === monthDate.getMonth()
    })
    return {
      month: monthDate.toLocaleDateString('en-US', { month: 'short' }),
      meals: records.reduce((sum, record) => sum + record.meals, 0),
      donations: records.filter((record) => record.isDonation).length,
      wasteKg: Number(records.reduce((sum, record) => sum + record.wasteKg, 0).toFixed(2)),
    }
  })
  const achievements = [
    { title: 'First Donation', detail: 'Make your first donation', unlocked: impact.donations >= 1 },
    { title: '10 Meals Saved', detail: 'Rescue 10 meals', unlocked: impact.meals >= 10 },
    { title: 'FoodCycle Supporter', detail: 'Complete 5 donations', unlocked: impact.donations >= 5 },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Your Impact" description="Every rescued meal keeps good food out of the landfill." />

      <section className="flex flex-col gap-5 rounded-3xl bg-primary p-6 text-primary-foreground md:flex-row md:items-center md:justify-between md:p-8">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium opacity-80">Total pax rescued</p>
          <p className="font-heading text-5xl font-bold tabular-nums md:text-6xl">{impact.meals}</p>
          <p className="text-sm opacity-80">
            That&apos;s {impact.wasteKg.toFixed(1)} kg of food and about {(impact.wasteKg * CO2_PER_KG).toFixed(1)} kg CO2e avoided.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 md:max-w-xs">
          <div className="flex justify-between text-sm">
            <span className="opacity-80">Next milestone</span>
            <span className="font-semibold tabular-nums">{impact.meals}/{next} pax</span>
          </div>
          <Progress value={progress} aria-label="Progress to next milestone" className="bg-primary-foreground/20" />
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Food waste reduced" value={`${impact.wasteKg.toFixed(1)} kg`} icon={Leaf} />
        <StatCard label="CO2e avoided" value={`${(impact.wasteKg * CO2_PER_KG).toFixed(1)} kg`} icon={Cloud} />
        <StatCard label="Donations made" value={impact.donations} icon={HandHeart} hint={formatRupiah(impact.donationValue)} />
        <StatCard label="Money saved" value={formatRupiah(savings)} icon={Wallet} />
      </div>

      <section aria-label="Impact trends" className="grid gap-4 lg:grid-cols-2">
        <ImpactTrendChart data={trends} metric="meals" />
        <ImpactTrendChart data={trends} metric="donations" />
        <ImpactTrendChart data={trends} metric="wasteKg" />
      </section>

      <Panel title="Achievements" description="Earned from your completed orders and donations.">
        <ul className="grid gap-3 sm:grid-cols-3">
          {achievements.map((achievement) => (
            <li
              key={achievement.title}
              className={achievement.unlocked ? 'flex items-center gap-3 rounded-2xl bg-accent p-4 text-accent-foreground' : 'flex items-center gap-3 rounded-2xl border border-dashed p-4 text-muted-foreground'}
              aria-label={`${achievement.title}: ${achievement.unlocked ? 'unlocked' : 'locked'}`}
            >
              <Award className="size-6 shrink-0" aria-hidden="true" />
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold">{achievement.title}</span>
                <span className="text-xs">{achievement.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Meal milestones">
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {MILESTONES.map((m) => {
            const reached = impact.meals >= m
            return (
              <li
                key={m}
                className={reached ? 'flex flex-col items-center gap-1 rounded-2xl bg-accent p-3 text-accent-foreground' : 'flex flex-col items-center gap-1 rounded-2xl border border-dashed p-3 text-muted-foreground'}
              >
                <Soup className="size-5" aria-hidden="true" />
                <span className="font-heading text-lg font-bold tabular-nums">{m}</span>
                <span className="text-xs">{reached ? 'Reached' : 'meals'}</span>
              </li>
            )
          })}
        </ul>
      </Panel>
    </div>
  )
}
