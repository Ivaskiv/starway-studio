import { ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useGetPathQuery } from '../services/gamification.api'
import { PATH_TEXT } from '../content/pathContent'

/** Compact «Мій шлях» block: level and stage, what is left to the next level, rhythm. */
export default function GamificationWidget() {
  const navigate = useNavigate()
  const { data: path } = useGetPathQuery()
  return (
    <button
      type="button"
      onClick={() => navigate('/miniapp/profile?panel=path')}
      className="dashboard-liquid-card flex w-full items-center justify-between gap-3 p-4 text-left"
    >
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-[0.2em] text-[var(--text-muted)]">{PATH_TEXT.screenTitle}</span>
        {path ? (
          <>
            <span className="mt-1 block text-lg font-medium text-[var(--text-primary)]">{path.level.title}</span>
            <span className="mt-1 block text-xs text-[var(--text-secondary)]">
              {path.next ? PATH_TEXT.leftToNext(path.next.pointsLeft, path.next.title) : PATH_TEXT.lastLevel}
            </span>
            {path.rhythm.current > 0 ? (
              <span className="mt-1 block text-xs text-[var(--text-muted)]">{PATH_TEXT.rhythmCurrent(path.rhythm.current)}</span>
            ) : null}
          </>
        ) : (
          <span className="mt-1 block text-sm text-[var(--text-secondary)]">{PATH_TEXT.subtitle}</span>
        )}
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
    </button>
  )
}
