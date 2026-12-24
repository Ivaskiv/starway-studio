import { MoonStar, SunMedium } from 'lucide-react'

interface SessionHeaderProps {
  session: 'morning' | 'evening'
  dayNumber: number
  displayDate?: string
  current: number
  total: number
  progress: number
  recoveryLabel?: string | null
}

export function SessionHeader({ session, dayNumber, displayDate, recoveryLabel }: SessionHeaderProps) {

  return (
    <div className="min-w-0 break-words">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[rgb(var(--accent-soft-rgb))]">
            {session === 'morning' ? 'Ранок' : 'Вечір'} · День {dayNumber}
            {recoveryLabel ? ` · ${recoveryLabel}` : ''}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-[var(--text-primary)]">
            {session === 'morning' ? 'Почни день з ясного фокусу' : 'Підсумуй день спокійно'}
          </h2>
          {displayDate ? (
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {displayDate}
            </p>
          ) : null}
        </div>

        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-lg text-white/85">
          {session === 'morning' ? <SunMedium className="h-5 w-5" /> : <MoonStar className="h-5 w-5" />}
        </span>
      </div>

    </div>
  )
}

export default SessionHeader
