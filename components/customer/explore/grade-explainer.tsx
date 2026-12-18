import { ChevronDown, Clock, Info, Target } from 'lucide-react'
import type { FoodGrade } from '@/types'
import { FOOD_REFERENCE_HOURS, GRADE_DISCLAIMER, GRADE_INFO } from '@/lib/quality'
import { GradeBadge } from '@/components/shared/grade-badge'

const GRADES: FoodGrade[] = ['A', 'B', 'C', 'D', 'E', 'Expired']

const REFERENCE_EXAMPLES = ['Fruits', 'Seafood', 'Rice & Rice Dishes', 'Bread & Bakery', 'Cakes & Desserts'] as const

export function GradeExplainer() {
  return (
    <details className="group rounded-2xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
          <Info className="size-5" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">Apa itu Food Grade?</span>
          <span className="text-sm text-muted-foreground text-pretty">
            Dari mana nilai A–E berasal dan untuk apa kamu bisa memakainya.
          </span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="flex flex-col gap-5 border-t px-4 pt-4 pb-5">
        <div className="grid gap-4 md:grid-cols-2">
          <section className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Clock className="size-4 text-primary" aria-hidden="true" />
              Dari mana grade didapat
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
              Grade dihitung otomatis oleh FoodCycle, bukan dinilai manual. Sistem membandingkan berapa lama
              makanan sudah disiapkan (jam masak yang diisi restoran) dengan durasi acuan untuk kategori makanannya.
              Kalau satu menu punya beberapa kategori, yang dipakai durasi paling pendek.
            </p>
            <ul className="flex flex-wrap gap-1.5" aria-label="Contoh durasi acuan per kategori">
              {REFERENCE_EXAMPLES.map((category) => (
                <li key={category} className="rounded-full bg-muted px-2.5 py-1 text-xs">
                  {category} <span className="font-semibold tabular-nums">{FOOD_REFERENCE_HOURS[category]} jam</span>
                </li>
              ))}
            </ul>
            <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
              Contoh: nasi campur yang disiapkan 2 jam lalu sudah memakai 2 dari 8 jam acuan (25%), jadi grade-nya B.
            </p>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Target className="size-4 text-primary" aria-hidden="true" />
              Untuk apa grade dipakai
            </h3>
            <ul className="flex flex-col gap-1.5 text-sm leading-relaxed text-muted-foreground">
              <li>Membantu kamu memilih makanan yang paling baru disiapkan.</li>
              <li>Bisa dipakai sebagai filter agar hanya grade tertentu yang tampil.</li>
              <li>Ikut menentukan urutan Rekomendasi: grade yang lebih baik diprioritaskan.</li>
              <li>Membantu merencanakan waktu ambil: grade D–E sebaiknya segera diambil dan dimakan.</li>
            </ul>
          </section>
        </div>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Skala grade</h3>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {GRADES.map((grade) => (
              <li key={grade} className="flex items-start gap-3 rounded-xl bg-muted/50 p-3">
                <GradeBadge grade={grade} className="mt-0.5 shrink-0" />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{GRADE_INFO[grade].label}</span>
                  <span className="text-xs leading-relaxed text-muted-foreground">{GRADE_INFO[grade].description}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <p className="rounded-xl bg-warning/15 px-3 py-2 text-xs leading-relaxed text-pretty">{GRADE_DISCLAIMER}</p>
      </div>
    </details>
  )
}
