import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

const ROW_GRID = 'grid grid-cols-[3.75rem_minmax(0,1fr)] items-center gap-2'
const CARD_BASE = 'flex min-h-[4.25rem] min-w-0 items-center justify-between gap-3 rounded-2xl border px-4 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--accent-soft-rgb),0.6)]'

interface UserDayRowProps {
  /** Time label in the left column. */
  time: ReactNode
  title: string
  subtitle?: string
  /** Status icon, always rendered on the right edge of the card. */
  status?: ReactNode
  /** Tailwind border, background and text colour classes of the card. */
  surfaceClassName: string
  to?: string
  onClick?: () => void
  dataAttrs?: Record<`data-${string}`, string>
}

/** One event of a calendar day: time on the left, title in the middle, coloured status icon on the right. */
export function UserDayRow({ time, title, subtitle, status, surfaceClassName, to, onClick, dataAttrs }: UserDayRowProps) {
  const body = (
    <>
      <span className="min-w-0">
        <span className="block break-words text-base font-semibold leading-snug">{title}</span>
        {subtitle ? <span className="mt-0.5 block break-words text-sm leading-snug text-white/60">{subtitle}</span> : null}
      </span>
      {status}
    </>
  )
  const className = `${CARD_BASE} ${surfaceClassName}`

  return (
    <article className={ROW_GRID} {...dataAttrs}>
      <span className="text-right text-sm font-semibold leading-tight text-white/80">{time}</span>
      {to
        ? <Link to={to} className={className}>{body}</Link>
        : <button type="button" onClick={onClick} className={`${className} w-full`}>{body}</button>}
    </article>
  )
}

/** Link to the day summary under the sessions of a day. */
export function UserDaySummaryLink({ to }: { to: string }) {
  return (
    <div className={ROW_GRID}>
      <span aria-hidden="true" />
      <Link
        to={to}
        className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-dashed border-violet-300/40 px-4 text-sm font-semibold text-violet-200 transition-colors hover:bg-violet-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--accent-soft-rgb),0.6)]"
      >
        Підсумок дня
        <ChevronRight aria-hidden="true" className="h-5 w-5 text-violet-200" />
      </Link>
    </div>
  )
}
