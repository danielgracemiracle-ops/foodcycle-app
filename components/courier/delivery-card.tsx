'use client'

import { useState } from 'react'
import { Building2, ExternalLink, House, MapPin, Package, Phone, Store } from 'lucide-react'
import type { Db, Order } from '@/types'
import { useAction } from '@/hooks/use-db'
import { formatDate, formatRupiah, pickupLabel } from '@/lib/format'
import { courierEarning } from '@/lib/courier-pay'
import { deliveryStage, mapsLink } from '@/lib/delivery'
import { advanceDelivery, claimDelivery, releaseDelivery } from '@/lib/services/order-service'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const STAGE_LABEL = {
  open: 'Available',
  pickup: 'Go to restaurant',
  transit: 'On the way',
  delivered: 'Delivered',
} as const

export function DeliveryCard({ order, db, mode }: { order: Order; db: Db; mode: 'open' | 'mine' }) {
  const [claim, claiming] = useAction(claimDelivery, { success: 'Delivery accepted' })
  const [advance, advancing] = useAction(advanceDelivery, {
    success: (result) =>
      result?.codeIssued
        ? 'A handover code was just sent to the recipient. Ask them for it to finish.'
        : 'Delivery updated',
  })
  const [release, releasing] = useAction(releaseDelivery, { success: 'Delivery released' })
  const [code, setCode] = useState('')

  const restaurant = db.restaurants.find((r) => r.id === order.restaurantId)
  const donation = db.donations.find((d) => d.id === order.donationId)
  const institution = db.institutions.find((i) => i.id === donation?.institutionId)
  const stage = mode === 'open' ? 'open' : order.status === 'Cancelled' ? 'delivered' : deliveryStage(order, db)
  const itemCount = order.items.reduce((n, i) => n + i.quantity, 0)
  const drop = order.type === 'self' ? order.deliveryAddress : undefined

  return (
    <article className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
      <header className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="font-heading font-semibold">{order.id}</h3>
          <p className="text-xs text-muted-foreground">
            {itemCount} pax · {formatDate(order.createdAt)}
          </p>
          {(order.deliveryFee ?? 0) > 0 && (
            <p className="text-sm font-semibold text-primary">You earn {formatRupiah(courierEarning(order))}</p>
          )}
        </div>
        <Badge variant={stage === 'transit' ? 'default' : 'secondary'}>
          {order.status === 'Cancelled' ? 'Cancelled' : STAGE_LABEL[stage]}
        </Badge>
      </header>

      <ol className="flex flex-col gap-3 text-sm">
        <li className="flex gap-3">
          <Store className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">Pick up from</span>
            <span className="font-medium">{restaurant?.name ?? 'Restaurant'}</span>
            {restaurant?.address && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="size-3" aria-hidden="true" />
                {restaurant.address}
              </span>
            )}
            <span className="text-xs text-muted-foreground">Window {pickupLabel(order.pickupStart, order.pickupEnd)}</span>
          </div>
        </li>
        {drop ? (
          <li className="flex gap-3">
            <House className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Deliver to customer</span>
              <span className="font-medium">{drop.recipient}</span>
              <span className="flex items-start gap-1 text-xs text-muted-foreground">
                <MapPin className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                <span className="text-pretty">{drop.address}</span>
              </span>
              {drop.note && <span className="text-xs text-muted-foreground">Note: {drop.note}</span>}
              {mode === 'mine' && (
                <span className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs font-medium">
                  <a href={`tel:${drop.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                    <Phone className="size-3" aria-hidden="true" />
                    {drop.phone}
                  </a>
                  <a
                    href={mapsLink(drop.lat, drop.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    <ExternalLink className="size-3" aria-hidden="true" />
                    Open in Maps
                  </a>
                </span>
              )}
            </div>
          </li>
        ) : (
          <li className="flex gap-3">
            <Building2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="text-xs text-muted-foreground">Deliver to</span>
              <span className="font-medium">{institution?.name ?? 'Social institution'}</span>
              {institution?.address && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3" aria-hidden="true" />
                  {institution.address}
                </span>
              )}
            </div>
          </li>
        )}
      </ol>

      <ul className="flex flex-col gap-1 rounded-xl bg-muted p-3 text-xs text-muted-foreground">
        {order.items.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <Package className="size-3" aria-hidden="true" />
            <span className="font-semibold tabular-nums text-foreground">{i.quantity} pax</span> {i.name}
          </li>
        ))}
      </ul>

      {stage !== 'delivered' && (
        <footer className="flex flex-wrap justify-end gap-2">
          {stage === 'open' && (
            <Button size="sm" disabled={claiming} onClick={() => claim(order.id)}>
              Accept delivery
            </Button>
          )}
          {stage === 'pickup' && (
            <>
              <Button variant="ghost" size="sm" disabled={releasing} onClick={() => release(order.id)}>
                Release
              </Button>
              <Button size="sm" disabled={advancing} onClick={() => advance(order.id)}>
                Confirm picked up
              </Button>
            </>
          )}
          {stage === 'transit' && (
            <form
              className="flex w-full items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                advance(order.id, code)
              }}
            >
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor={`handover-${order.id}`} className="text-xs">
                  Handover code from the {drop ? 'customer' : 'institution'}
                </Label>
                <Input
                  id={`handover-${order.id}`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  placeholder="0000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="h-10 font-mono text-base tracking-widest tabular-nums"
                />
              </div>
              <Button type="submit" className="h-10" disabled={advancing || code.length !== 4}>
                Confirm delivered
              </Button>
            </form>
          )}
        </footer>
      )}
    </article>
  )
}
