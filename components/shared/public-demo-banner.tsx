'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { exitPublicDemo } from '@/app/actions/public-demo'
import { Button } from '@/components/ui/button'
import { refreshState } from '@/lib/services/bridge'

export function PublicDemoBanner() {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const exitDemo = async () => {
    setPending(true)
    setError('')
    try {
      await exitPublicDemo()
      await refreshState()
      router.replace('/login')
      router.refresh()
    } catch {
      setError('Could not exit demo mode. Please try again.')
      setPending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-border bg-secondary px-4 py-2 text-secondary-foreground">
      <p role="status" className="text-sm font-medium">
        Public demo · read-only sample data
      </p>
      <Button type="button" size="sm" variant="outline" onClick={exitDemo} disabled={pending}>
        {pending ? 'Exiting…' : 'Exit demo'}
      </Button>
      {error && <p role="alert" className="w-full text-center text-sm text-destructive">{error}</p>}
    </div>
  )
}
