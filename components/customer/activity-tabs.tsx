'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { HandHeart, ShoppingBag, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'

const TABS = [
  { href: '/orders', label: 'Orders', icon: ShoppingBag },
  { href: '/donations', label: 'Donations & Impact', icon: HandHeart },
  { href: '/refunds', label: 'Refund', icon: Undo2 },
]

export function ActivityTabs() {
  const pathname = usePathname()

  return (
    <nav aria-label="Transactions & Impact" className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 rounded-xl bg-muted p-1">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
