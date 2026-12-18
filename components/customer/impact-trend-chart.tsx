'use client'

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Panel } from '@/components/shared/page'

export interface ImpactTrendPoint {
  month: string
  meals: number
  donations: number
  wasteKg: number
}

type ImpactMetric = 'meals' | 'donations' | 'wasteKg'

const metricConfig: Record<ImpactMetric, { title: string; label: string; color: string }> = {
  meals: { title: 'Meals saved over time', label: 'Meals saved', color: 'var(--chart-1)' },
  donations: { title: 'Donations over time', label: 'Donations made', color: 'var(--chart-2)' },
  wasteKg: { title: 'Food waste prevented over time', label: 'Food waste prevented (kg)', color: 'var(--chart-3)' },
}

export function ImpactTrendChart({ data, metric }: { data: ImpactTrendPoint[]; metric: ImpactMetric }) {
  const config = { [metric]: { label: metricConfig[metric].label, color: metricConfig[metric].color } } satisfies ChartConfig

  return (
    <Panel title={metricConfig[metric].title} description="Monthly totals from your completed transactions.">
      <ChartContainer config={config} className="h-56 w-full">
        <LineChart data={data} margin={{ left: -20, right: 8, top: 8 }} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis allowDecimals={metric !== 'meals' && metric !== 'donations'} tickLine={false} axisLine={false} width={40} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Line dataKey={metric} type="monotone" stroke={`var(--color-${metric})`} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        </LineChart>
      </ChartContainer>
    </Panel>
  )
}
