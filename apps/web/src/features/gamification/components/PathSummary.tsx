import { Flame, Star } from 'lucide-react'

import { PATH_POPUPS, PATH_TEXT } from '../content/pathContent'
import InfoDot from './InfoDot'
import { PATH_CARD, PATH_EYEBROW } from './pathTheme'
import type { PathView } from '../types'

const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const weekdayOf = (day: string): string => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]

const BAR =
  'h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[rgba(255,255,255,0.08)] [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-[linear-gradient(90deg,rgb(var(--accent-soft-rgb)),var(--semantic-success))] [&::-moz-progress-bar]:bg-[rgb(var(--accent-soft-rgb))]'

interface PathSummaryProps {
  path: PathView
}

/** Level, rhythm, progress to the next level and the week: one block for the profile and the path screen. */
export default function PathSummary({ path }: PathSummaryProps) {
  const TILE = `${PATH_CARD} p-3.5`
  const span = path.next ? path.next.startsAt - path.level.startsAt : 0
  const done = path.points - path.level.startsAt
  return (
    <div className="space-y-3">
      <header className="flex items-center justify-between px-1">
        <p className={PATH_EYEBROW}>{PATH_TEXT.screenTitle}</p>
        <InfoDot title={PATH_POPUPS.intro.title} lines={[PATH_TEXT.subtitle, ...PATH_POPUPS.intro.paragraphs]} />
      </header>

      <div className="grid grid-cols-2 gap-2.5">
        <section className={TILE}>
          <div className="flex items-center justify-between">
            <p className={`flex items-center gap-1.5 ${PATH_EYEBROW}`}>
              <Star className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              {PATH_TEXT.levelLabel}
            </p>
            <InfoDot title={PATH_POPUPS.level.title} lines={PATH_POPUPS.level.paragraphs} />
          </div>
          <p className="mt-2 text-xl font-semibold text-[var(--text-primary)]">{path.level.title}</p>
        </section>
        <section className={TILE}>
          <div className="flex items-center justify-between">
            <p className={`flex items-center gap-1.5 ${PATH_EYEBROW}`}>
              <Flame className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              {PATH_TEXT.rhythmLabel}
            </p>
            <InfoDot title={PATH_POPUPS.rhythm.title} lines={[...PATH_POPUPS.rhythm.paragraphs, ...(path.rhythm.current > 0 ? [`${PATH_TEXT.rhythmCurrent(path.rhythm.current)} ${PATH_TEXT.rhythmRecord(path.rhythm.record)}`] : [PATH_TEXT.rhythmEmpty])]} />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{path.rhythm.current} дн.</p>
        </section>
      </div>

      <section className={TILE}>
        {path.next ? <progress className={BAR} value={done} max={Math.max(1, span)} /> : null}
        <div className="mt-2.5 flex items-start justify-between gap-2">
          <p className="text-sm text-[var(--text-primary)]">
            {path.next ? PATH_TEXT.leftToNext(path.next.pointsLeft, path.next.title) : PATH_TEXT.lastLevel}
          </p>
          <InfoDot
            title="До наступного рівня"
            lines={[
              ...(path.next ? [PATH_TEXT.approxDays(path.next.approxFullDays)] : []),
              `Зараховано: ${path.points} ${PATH_TEXT.pointsUnit}.`,
            ]}
          />
        </div>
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
      </section>
    </div>
  )
}
