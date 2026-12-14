'use client'

import { HandHeart, Leaf, Recycle, Utensils } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { useRestaurantData } from '@/hooks/use-restaurant'
import { formatDate } from '@/lib/format'
import { PageHeader, Panel, StatCard } from '@/components/shared/page'
import { StatusBadge } from '@/components/shared/status-badge'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'

const CO2_PER_KG = 2.5
const impactChartConfig = { meals: { label: 'Pax rescued', color: 'var(--chart-1)' } } satisfies ChartConfig

export function RestaurantImpactView() {
  const data = useRestaurantData()
  if (!data) return <div className="h-96 animate-pulse rounded-3xl bg-muted" />
  const { meals, wasteKg, donations, db, paid } = data
  const donatedMeals = donations.reduce((s, d) => s + d.quantity, 0)
  const now = new Date()
  const monthlyMeals = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1)
    const pax = paid.filter((order) => {
      const date = new Date(order.createdAt)
      return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth()
    }).reduce((sum, order) => sum + order.items.reduce((count, item) => count + item.quantity, 0), 0)
    return { month: month.toLocaleDateString('en-US', { month: 'short' }), meals: pax }
  })
  const categoryImpact = new Map<string, number>()
  for (const order of paid) for (const item of order.items) categoryImpact.set(item.category, (categoryImpact.get(item.category) ?? 0) + item.quantity)
  const categoryRows = [...categoryImpact.entries()].sort((a, b) => b[1] - a[1])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Impact" description="The waste your kitchen kept out of landfill." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Pax rescued" value={meals} icon={Utensils} />
        <StatCard label="Food saved" value={`${wasteKg.toFixed(1)} kg`} icon={Recycle} />
        <StatCard label="CO2e avoided" value={`${(wasteKg * CO2_PER_KG).toFixed(1)} kg`} icon={Leaf} hint="Estimate: 2.5 kg CO2e per kg food" />
        <StatCard label="Pax donated" value={donatedMeals} icon={HandHeart} />
      </div>

      <Panel title="Pax rescued by month" description="Based on paid orders in the last six calendar months.">
        <ChartContainer config={impactChartConfig} className="h-64 w-full">
          <BarChart data={monthlyMeals} margin={{ left: -20 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="meals" fill="var(--color-meals)" radius={6} />
          </BarChart>
        </ChartContainer>
      </Panel>

      <Panel title="Rescued by category" description="Pax counted from confirmed, non-cancelled orders.">
        {categoryRows.length ? (
          <ul className="flex flex-col gap-3">
            {categoryRows.map(([category, count]) => (
              <li key={category} className="flex items-center justify-between gap-4 text-sm">
                <span>{category}</span><span className="font-semibold tabular-nums">{count} pax</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No completed transaction data yet.</p>}
      </Panel>

      <Panel title="Donations" description="Meals customers bought from you for social institutions.">
        {donations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No donations yet. Enable donations on your listings to receive them.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {donations.map((d) => {
              const inst = db.institutions.find((i) => i.id === d.institutionId)
              return (
                <li key={d.id} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm font-medium">{inst?.name ?? 'Institution'}</p>
                    <p className="text-xs text-muted-foreground">{d.quantity} meals &middot; {formatDate(d.createdAt)}</p>
                  </div>
                  <StatusBadge status={d.status} />
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </div>
  )
}
