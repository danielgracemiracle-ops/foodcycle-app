'use client'

import { House, Loader2, MapPin, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { DeliveryAddress, User } from '@/types'
import { useAction } from '@/hooks/use-db'
import { validateDeliveryAddress } from '@/lib/delivery'
import { clearHomeAddress, saveHomeAddress } from '@/lib/services/profile-service'
import { DEFAULT_PIN, DeliveryAddressForm } from '@/components/customer/checkout/delivery-address-form'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function HomeAddressCard({ user, saved }: { user: User; saved?: DeliveryAddress }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<DeliveryAddress>()
  const [error, setError] = useState<string>()
  const [save, saving] = useAction(saveHomeAddress, { success: 'Home address saved', onSuccess: () => setOpen(false) })
  const [remove, removing] = useAction(clearHomeAddress, { success: 'Home address removed' })

  const value = draft ?? saved ?? { recipient: user.name, phone: user.phone ?? '', address: '', ...DEFAULT_PIN }

  const openEditor = () => {
    setDraft(saved)
    setError(undefined)
    setOpen(true)
  }

  const submit = () => {
    const invalid = validateDeliveryAddress(value)
    if (invalid) return setError(invalid)
    setError(undefined)
    void save(value)
  }

  return (
    <section aria-labelledby="home-address-heading" className="flex flex-col gap-4 rounded-3xl border bg-card p-5 sm:flex-row sm:items-center md:p-6">
      <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
        <House className="size-6" aria-hidden="true" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id="home-address-heading" className="text-lg font-bold">
          {saved ? 'Home address' : 'Save your home address'}
        </h2>
        {saved ? (
          <p className="flex items-start gap-1.5 text-sm leading-relaxed text-muted-foreground">
            <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="line-clamp-2 text-pretty">
              <span className="font-medium text-foreground">{saved.recipient}</span> · {saved.address}
            </span>
          </p>
        ) : (
          <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
            Pin it once and checkout fills it in when a courier delivers to you.
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        {saved ? (
          <>
            <Button variant="outline" size="sm" onClick={openEditor}>
              <Pencil data-icon="inline-start" />
              Change
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void remove()} disabled={removing} aria-label="Remove home address">
              {removing ? <Loader2 className="animate-spin" /> : <Trash2 />}
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={openEditor}>
            <House data-icon="inline-start" />
            Save address
          </Button>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Home address</DialogTitle>
            <DialogDescription>Search, use your location, or tap the map to pin your front door.</DialogDescription>
          </DialogHeader>
          {open && <DeliveryAddressForm value={value} onChange={setDraft} />}
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} disabled={saving}>
              {saving && <Loader2 data-icon="inline-start" className="animate-spin" />}
              Save home address
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
