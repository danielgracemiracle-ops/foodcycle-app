'use client'

import { AlertTriangle, ArrowRight, Building2, Check, HandHeart, SearchX, Search, Siren, SlidersHorizontal, X, MapPin, LocateFixed } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EMERGENCY_LABEL, hasEmergency } from '@/lib/urgency'
import { ButtonLink } from '@/components/shared/button-link'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useMemo, useState } from 'react'
import type { DonationUrgency, FoodCategory } from '@/types'
import { useCurrentUser, useDb, useHydrated } from '@/hooks/use-db'
import { getRecommendations } from '@/lib/recommendation'
import { cartLines, marketplaceFoods } from '@/lib/selectors'
import {
  activeFilterCount,
  applyFilters,
  EMPTY_FILTERS,
  type Filters,
  matchesQuery,
  SORT_OPTIONS,
  type SortValue,
  sortFoods,
} from '@/lib/explore'
import { FoodCard, FoodCardSkeleton } from '@/components/food/food-card'
import { EmptyState, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { FilterPanel } from './filter-panel'
import { GradeExplainer } from './grade-explainer'
import { distanceKm, type Coordinates } from '@/lib/geo'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const NearbyMap = dynamic(() => import('./nearby-map'), {
  ssr: false,
  loading: () => <div className="h-96 animate-pulse rounded-2xl bg-muted" />,
})

const URGENCY_ORDER: Record<DonationUrgency, number> = { high: 0, medium: 1, low: 2 }
const URGENCY_LABEL: Record<DonationUrgency, string> = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah' }
const URGENCY_STYLE: Record<DonationUrgency, string> = {
  high: 'bg-destructive/10 text-destructive',
  medium: 'bg-warning/15 text-foreground',
  low: 'bg-muted text-muted-foreground',
}
type NeedFilter = 'all' | DonationUrgency

export interface ExploreInitial {
  q?: string
  category?: string
  sort?: string
  donation?: string
}

export function ExploreView({ initial }: { initial: ExploreInitial }) {
  const db = useDb()
  const user = useCurrentUser()
  const hydrated = useHydrated()
  const [query, setQuery] = useState(initial.q ?? '')
  const [focused, setFocused] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [needFilter, setNeedFilter] = useState<NeedFilter>('all')
  const [userLocation, setUserLocation] = useState<Coordinates>()
  const [locationMessage, setLocationMessage] = useState('')
  const [sort, setSort] = useState<SortValue>(
    SORT_OPTIONS.some((o) => o.value === initial.sort) ? (initial.sort as SortValue) : 'recommended',
  )
  const [filters, setFilters] = useState<Filters>({
    ...EMPTY_FILTERS,
    categories: initial.category ? [initial.category as FoodCategory] : [],
    donation: initial.donation === '1',
  })

  const restaurants = useMemo(() => new Map(db.restaurants.map((r) => [r.id, r])), [db.restaurants])
  const foods = useMemo(() => marketplaceFoods(db), [db])
  const institutionsWithNeeds = useMemo(
    () => db.institutions
      .filter((institution) => institution.verification === 'approved' && institution.acceptingDonations)
      .sort((a, b) => {
        return URGENCY_ORDER[a.donationUrgency] - URGENCY_ORDER[b.donationUrgency]
          || Number(hasEmergency(b)) - Number(hasEmergency(a))
          || b.mealsNeeded - a.mealsNeeded
      }),
    [db.institutions],
  )
  const visibleInstitutions = useMemo(
    () => needFilter === 'all'
      ? institutionsWithNeeds
      : institutionsWithNeeds.filter((institution) => institution.donationUrgency === needFilter),
    [institutionsWithNeeds, needFilter],
  )
  const institutionCounts = useMemo(
    () => ({
      all: institutionsWithNeeds.length,
      high: institutionsWithNeeds.filter((institution) => institution.donationUrgency === 'high').length,
      medium: institutionsWithNeeds.filter((institution) => institution.donationUrgency === 'medium').length,
      low: institutionsWithNeeds.filter((institution) => institution.donationUrgency === 'low').length,
    }),
    [institutionsWithNeeds],
  )
  const urgentInstitutionCount = institutionCounts.high
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string>()
  const selectedInstitution = institutionsWithNeeds.find((institution) => institution.id === selectedInstitutionId)
  const cartCount = user ? cartLines(db, user.id).length : 0
  const chooseInstitution = (id: string) => {
    if (selectedInstitutionId === id) return setSelectedInstitutionId(undefined)
    setSelectedInstitutionId(id)
    setFilters((current) => ({ ...current, donation: true }))
  }
  const locatedRestaurantCount = useMemo(
    () => db.restaurants.filter((restaurant) => restaurant.verification === 'approved' && Number.isFinite(restaurant.latitude) && Number.isFinite(restaurant.longitude)).length,
    [db.restaurants],
  )
  const distanceByRestaurant = useMemo(() => {
    if (!userLocation) return undefined
    const located = db.restaurants
      .filter((restaurant) => Number.isFinite(restaurant.latitude) && Number.isFinite(restaurant.longitude))
      .map((restaurant) => [restaurant.id, distanceKm(userLocation, { latitude: restaurant.latitude!, longitude: restaurant.longitude! })] as const)
    return located.length ? new Map(located) : undefined
  }, [db.restaurants, userLocation])

  const recommendedOrder = useMemo(() => {
    if (!user) return []
    return getRecommendations(
      {
        foods,
        restaurants: db.restaurants,
        orders: db.orders.filter((o) => o.customerId === user.id),
        preferences: db.preferences.find((p) => p.userId === user.id),
      },
      foods.length,
    ).map((r) => r.food.id)
  }, [foods, db, user])

  const results = useMemo(() => {
    const searched = foods.filter((f) => matchesQuery(f, restaurants.get(f.restaurantId), query))
    return sortFoods(applyFilters(searched, restaurants, filters, Date.now(), distanceByRestaurant), restaurants, sort, recommendedOrder, distanceByRestaurant)
  }, [foods, restaurants, query, filters, sort, recommendedOrder, distanceByRestaurant])

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const pool = new Set<string>()
    for (const f of foods) {
      if (f.name.toLowerCase().includes(q)) pool.add(f.name)
      if (f.category.toLowerCase().includes(q)) pool.add(f.category)
      const r = restaurants.get(f.restaurantId)
      if (r?.name.toLowerCase().includes(q)) pool.add(r.name)
    }
    return [...pool].filter((s) => s.toLowerCase() !== q).slice(0, 6)
  }, [foods, restaurants, query])

  const filterCount = activeFilterCount(filters)
  const requestLocation = () => {
    if (!navigator.geolocation) return setLocationMessage('Location is not available in this browser.')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserLocation({ latitude: coords.latitude, longitude: coords.longitude })
        if (locatedRestaurantCount === 0) {
          setLocationMessage('Your location is ready, but no restaurants have shared map coordinates yet. Nearby filtering will work as restaurants add their locations.')
          return
        }
        const preferredDistance = user && db.preferences.find((preference) => preference.userId === user.id)?.maxDistance
        const radius = preferredDistance && preferredDistance > 0 ? preferredDistance : 5
        setFilters((current) => ({ ...current, maxDistance: radius }))
        setSort('distance')
        setLocationMessage(`Showing food from pinned restaurants within ${radius} km of your location.`)
      },
      () => setLocationMessage('Location permission was denied or unavailable. You can still browse the map pins.'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }
  const apply = (f: Filters) => {
    setFilters(f)
    setSheetOpen(false)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Explore surplus food" description="Search by food, restaurant or category. Everything here is ready for pickup soon." />

      <Card className="overflow-hidden border-primary/20 bg-accent/40 pt-0">
        <CardHeader className="relative isolate gap-3 overflow-hidden px-6 py-8 sm:py-10">
          <Image
            src="/donation-urgency.png"
            alt=""
            fill
            sizes="(min-width: 1024px) 70vw, 100vw"
            className="-z-20 object-cover object-right"
            priority
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-background via-background/90 to-background/20" aria-hidden="true" />
          <div className="flex max-w-md flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </span>
              <CardTitle className="text-xl">Urgensi Donasi</CardTitle>
              {urgentInstitutionCount > 0 && <Badge variant="destructive">{urgentInstitutionCount} urgent</Badge>}
            </div>
            <CardDescription className="text-pretty text-foreground/80">
              Pilih panti untuk langsung mengirim makanan ke sana.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 pt-2">
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Filter tingkat kebutuhan</legend>
            <div className="flex flex-wrap gap-2">
              {([
                { value: 'all', label: 'Semua', count: institutionCounts.all, dot: 'bg-primary' },
                { value: 'high', label: 'Tinggi', count: institutionCounts.high, dot: 'bg-destructive' },
                { value: 'medium', label: 'Sedang', count: institutionCounts.medium, dot: 'bg-warning' },
                { value: 'low', label: 'Rendah', count: institutionCounts.low, dot: 'bg-muted-foreground' },
              ] as const).map((option) => {
                const active = needFilter === option.value
                const empty = option.count === 0
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setNeedFilter(option.value)}
                    aria-pressed={active}
                    disabled={empty && !active}
                    className={cn(
                      'flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
                      active
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-border bg-card text-foreground hover:border-primary/50 hover:bg-accent',
                    )}
                  >
                    {option.value !== 'all' && (
                      <span className={cn('size-2 rounded-full', active ? 'bg-primary-foreground' : option.dot)} aria-hidden="true" />
                    )}
                    {option.label}
                    <span
                      className={cn(
                        'min-w-5 rounded-full px-1.5 text-xs tabular-nums',
                        active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {option.count}
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
          {visibleInstitutions.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleInstitutions.map((institution) => {
                const selected = selectedInstitutionId === institution.id
                return (
                  <li key={institution.id}>
                    <button
                      type="button"
                      onClick={() => chooseInstitution(institution.id)}
                      aria-pressed={selected}
                      className={cn(
                        'group flex h-full w-full flex-col gap-3 rounded-xl border bg-card p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                        selected && 'border-primary bg-accent/50',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="min-w-0 font-semibold leading-snug text-pretty">{institution.name}</h3>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                            URGENCY_STYLE[institution.donationUrgency],
                          )}
                        >
                          {URGENCY_LABEL[institution.donationUrgency]}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1.5 text-sm">
                        <p className="flex items-center gap-1.5 text-muted-foreground">
                          <MapPin className="size-4 shrink-0" aria-hidden="true" />
                          {institution.city}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span><span className="font-semibold tabular-nums">{institution.mealsNeeded.toLocaleString('id-ID')}</span> porsi dibutuhkan</span>
                        </p>
                      </div>
                      {hasEmergency(institution) && institution.emergencyType && (
                        <div className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                          <Siren className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                          <p className="leading-snug">
                            <span className="font-semibold">{EMERGENCY_LABEL[institution.emergencyType]}</span>
                            {institution.emergencyNote && <span className="text-foreground/80">{' · '}{institution.emergencyNote}</span>}
                          </p>
                        </div>
                      )}
                      <span className="mt-auto flex items-center gap-1.5 text-sm font-medium text-primary">
                        {selected ? <Check className="size-4" aria-hidden="true" /> : <HandHeart className="size-4" aria-hidden="true" />}
                        {selected ? 'Tujuan donasi dipilih' : 'Kirim makanan ke sini'}
                        {!selected && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="rounded-xl border p-4 text-sm text-muted-foreground">Tidak ada panti dengan tingkat kebutuhan ini.</p>
          )}
          {selectedInstitution && (
            <div role="status" className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-accent/40 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm">
                Donasi untuk <span className="font-semibold">{selectedInstitution.name}</span>.{' '}
                {cartCount > 0
                  ? `${cartCount} item di keranjang siap dikirim.`
                  : 'Tambahkan makanan dari daftar di bawah ke keranjang.'}
              </p>
              <div className="flex shrink-0 gap-2">
                <Button variant="ghost" onClick={() => setSelectedInstitutionId(undefined)}>Batal</Button>
                {cartCount > 0 ? (
                  <ButtonLink href={`/checkout?type=donation&institution=${encodeURIComponent(selectedInstitution.id)}`}>
                    Lanjut kirim donasi
                  </ButtonLink>
                ) : (
                  <Button disabled>Lanjut kirim donasi</Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <label htmlFor="explore-search" className="sr-only">Search food, restaurants or categories</label>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            id="explore-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            placeholder="Search nasi goreng, bakery, Warung…"
            autoComplete="off"
            role="combobox"
            aria-expanded={focused && suggestions.length > 0}
            aria-controls="explore-suggestions"
            className="h-11 w-full rounded-xl border bg-card pr-10 pl-10 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
          {focused && suggestions.length > 0 && (
            <ul id="explore-suggestions" role="listbox" className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border bg-popover p-1 shadow-lg">
              {suggestions.map((s) => (
                <li key={s} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQuery(s)
                      setFocused(false)
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <Search className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="h-11" onClick={requestLocation}>
            <LocateFixed data-icon="inline-start" />{userLocation ? 'Update my location' : 'Use my location'}
          </Button>
          <Button variant={showMap ? 'default' : 'outline'} className="h-11" aria-pressed={showMap} onClick={() => setShowMap((value) => !value)}>
            <MapPin data-icon="inline-start" />{showMap ? 'Hide map' : 'Map view'}
          </Button>
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger render={<Button variant="outline" className="h-11 lg:hidden" />}>
              <SlidersHorizontal data-icon="inline-start" />
              Filters{filterCount > 0 && ` (${filterCount})`}
            </SheetTrigger>
            <SheetContent side="left" className="w-full overflow-y-auto sm:max-w-sm">
              <SheetHeader>
                <SheetTitle>Filters</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6">
                <FilterPanel key={JSON.stringify(filters)} initial={filters} onApply={apply} />
              </div>
            </SheetContent>
          </Sheet>

          <Select
            value={sort}
            onValueChange={(v) => v && setSort(v as SortValue)}
            items={SORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          >
            <SelectTrigger className="h-11! min-w-48" aria-label="Sort results">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {locationMessage && <p role="status" className="text-sm text-muted-foreground">{locationMessage}</p>}
      {showMap && <NearbyMap foods={results} restaurants={db.restaurants} center={userLocation} />}

      <GradeExplainer />

      <div className="flex gap-8">
        <aside className="hidden w-72 shrink-0 lg:block" aria-label="Filters">
          <div className="sticky top-24 flex flex-col gap-4 rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">Filters</h2>
              {filterCount > 0 && <span className="text-xs text-muted-foreground">{filterCount} active</span>}
            </div>
            <FilterPanel key={JSON.stringify(filters)} initial={filters} onApply={apply} />
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col gap-4" aria-live="polite">
          <p className="text-sm text-muted-foreground">
            {hydrated ? `${results.length} ${results.length === 1 ? 'result' : 'results'}` : 'Loading…'}
            {userLocation && distanceByRestaurant && filters.maxDistance > 0 && ` within ${filters.maxDistance} km`}
            {query.trim() && hydrated && <> for &ldquo;{query.trim()}&rdquo;</>}
          </p>
          {!hydrated ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => <FoodCardSkeleton key={i} />)}
            </div>
          ) : results.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={query.trim() ? 'No matching food found' : 'No food matches these filters'}
              description="Try a different keyword, widen your price range, or clear some filters."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery('')
                    setFilters(EMPTY_FILTERS)
                  }}
                >
                  Reset search
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
              {results.map((food) => <FoodCard key={food.id} food={food} distanceKm={userLocation ? distanceByRestaurant?.get(food.restaurantId) ?? null : undefined} />)}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
