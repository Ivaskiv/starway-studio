import { useMemo } from 'react'

import { buildWheelAnalysis } from '@/features/wheel/content/wheelAnalysis'
import type { WheelScore } from '@/features/wheel/types/wheel.types'

export function WheelAnalysisCard({ scores, onOpenMap }: { scores: WheelScore[]; onOpenMap: () => void }) {
  const parts = useMemo(() => buildWheelAnalysis(scores), [scores])
  if (!parts.length) return null

  return (
    <section aria-labelledby="wheel-analysis-title" className="mt-5 min-w-0">
      <h2 id="wheel-analysis-title" className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">АНАЛІЗ КОЛЕСА</h2>
      <dl className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
        {parts.map(part => (
          <div key={part.title} className="min-w-0">
            <dt className="text-sm font-semibold text-[var(--text-primary)]">{part.title}</dt>
            <dd className="mt-1 break-words text-sm leading-relaxed text-[var(--text-secondary)]">{part.text}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={onOpenMap} className="hero-cta-primary mt-4 min-h-11 w-full rounded-xl px-4 text-sm font-semibold">ПЕРЕЙТИ ДО КАРТИ ЦІЛЕЙ</button>
    </section>
  )
}
