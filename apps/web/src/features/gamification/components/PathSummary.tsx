import { Flame, Star } from 'lucide-react'
import type { ReactNode } from 'react'

import { PATH_TEXT, type PathPopupId } from '../content/pathContent'
import type { PathView } from '../types'

const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const weekdayOf = (day: string): string => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]

const TILE =
  'rounded-[20px] border border-[rgba(255,255,255,0.11)] bg-[linear-gradient(145deg,rgba(255,255,255,0.075),rgba(255,255,255,0.015))] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_28px_rgba(0,0,0,0.28)]'
const BAR =
  'h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[rgba(255,255,255,0.08)] [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-[linear-gradient(90deg,rgb(var(--accent-soft-rgb)),var(--semantic-success))] [&::-moz-progress-bar]:bg-[rgb(var(--accent-soft-rgb))]'

interface PathSummaryProps {
  path: PathView
  /** When set, tiles show a «?» button that opens the matching popup (only on the full screen). */
  renderHelp?: (id: PathPopupId, label: string) => ReactNode
}

/** Level, rhythm, progress to the next level and the week: one block for the profile and the path screen. */
export default function PathSummary({ path, renderHelp }: PathSummaryProps) {
  const span = path.next ? path.next.startsAt - path.level.startsAt : 0
  const done = path.points - path.level.startsAt
  return (
    <div className="space-y-3">
      <header className="px-1">
        <p className="text-[11px] uppercase tracking-[0.22em] text-[var(--text-muted)]">{PATH_TEXT.screenTitle}</p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{PATH_TEXT.subtitle}</p>
      </header>

      <div className="grid grid-cols-2 gap-2.5">
        <section className={TILE}>
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              <Star className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              {PATH_TEXT.levelLabel}
            </p>
            {renderHelp?.('level', 'Що таке рівень')}
          </div>
          <p className="mt-2 text-xl font-semibold text-[var(--text-primary)]">{path.level.title}</p>
        </section>
        <section className={TILE}>
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              <Flame className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              {PATH_TEXT.rhythmLabel}
            </p>
            {renderHelp?.('rhythm', 'Що таке ритм')}
          </div>
          <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{path.rhythm.current} дн.</p>
        </section>
      </div>

      <section className={TILE}>
        {path.next ? <progress className={BAR} value={done} max={Math.max(1, span)} /> : null}
        <p className="mt-2.5 text-sm text-[var(--text-primary)]">
          {path.next ? PATH_TEXT.leftToNext(path.next.pointsLeft, path.next.title) : PATH_TEXT.lastLevel}
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          {path.next ? `${PATH_TEXT.approxDays(path.next.approxFullDays).replace(/\.$/, '')} · ` : ''}
          {path.points} {PATH_TEXT.pointsUnit}
        </p>
        <ol className="mt-3.5 flex items-center justify-between">
          {path.rhythm.week.map(item => (
            <li key={item.day} className="flex flex-col items-center gap-1">
              <span
                className={`h-6 w-6 rounded-full border-[1.5px] ${
                  item.active ? 'border-[var(--semantic-success)]' : 'border-[var(--border)]'
                }`}
                aria-label={item.active ? 'День у ритмі' : 'День без сесії'}
              />
              <span className="text-[10px] text-[var(--text-muted)]">{weekdayOf(item.day)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          {path.rhythm.current > 0 ? PATH_TEXT.rhythmRecord(path.rhythm.record) : PATH_TEXT.rhythmEmpty}
        </p>
      </section>
    </div>
  )
}
