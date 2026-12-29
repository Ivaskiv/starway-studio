import { ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useGetUserJourneyQuery } from '@/features/progress/services/progress.api'

import { PATH_CARD, PATH_EYEBROW } from './pathTheme'

const TITLE = 'Мій стан'

/** Current state result and the next step — the part of the former «Мій стан» page that is not in the road. */
export default function PathStateCard() {
  const navigate = useNavigate()
  const { data } = useGetUserJourneyQuery()
  const result = data?.current.result
  const next = data?.nextAction
  if (!result && !next) return null

  return (
    <section className={`${PATH_CARD} space-y-3 p-4`}>
      <h3 className={PATH_EYEBROW}>{TITLE}</h3>
      {result ? (
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)]">{result.title}</p>
          {result.explanation ? <p className="mt-1 text-sm leading-5 text-[var(--text-secondary)]">{result.explanation}</p> : null}
        </div>
      ) : null}
      {next ? (
        <button
          type="button"
          onClick={() => navigate(next.href)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[16px] border border-[rgba(var(--accent-soft-rgb),0.45)] px-4 py-2 text-left text-sm font-semibold text-[var(--text-primary)]"
        >
          <span className="min-w-0">{next.label}</span>
          <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[rgb(var(--accent-soft-rgb))]" />
        </button>
      ) : null}
    </section>
  )
}
